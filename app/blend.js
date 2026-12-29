import {
  Address,
  Asset,
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { blendPools } from "../web/preview/blend-pools.js";
import { invoke, readSourceAccount } from "./transactions.js";

const usdcPools = blendPools
  .filter((p) => p.symbol === "USDC")
  .map((p) => p.id);
const xlmPool = blendPools.find((p) => p.symbol === "XLM").id;
const nativeXlm = Asset.native().contractId(Networks.TESTNET);
export function blendAsset(pool, usdc) {
  if (pool === xlmPool) return nativeXlm;
  if (usdcPools.includes(pool)) return usdc;
  throw Error("Choose a Blend pool.");
}
const WASM = "a41fc53d6753b6c04eb15b021c55052366a4c8e0e21bc72700f461264ec1350e";
const RATE_SCALE = 1_000_000_000_000n;
const address = (id) => new Address(id).toScVal();
const symbol = (s) => nativeToScVal(s, { type: "symbol" });

export async function readBlendPool(id, usdc) {
  const market = blendPools.find((p) => p.id === id);
  if (!market) throw Error("Unknown Blend pool.");
  const { PoolV2 } = await import("@blend-capital/blend-sdk");
  const pool = await PoolV2.load(
    {
      rpc: "https://soroban-testnet.stellar.org",
      passphrase: Networks.TESTNET,
    },
    id,
  );
  const asset = blendAsset(id, usdc);
  const reserve = pool.reserves.get(asset);
  if (
    pool.metadata.wasmHash !== WASM ||
    pool.metadata.name !== market.name ||
    !reserve ||
    !Number.isFinite(reserve.estSupplyApy)
  )
    throw Error("Unexpected Blend pool or reserve.");
  return { apy: reserve.estSupplyApy, supplied: reserve.totalSupplyFloat() };
}

// The pool returns bTokens, not the principal paid for them. Walk the wallet's
// supply/withdraw events back to a flat position, then account for partial burns
// proportionally. Never infer earnings from an incomplete history.
async function principal(server, pool, asset, owner, shares, ledger) {
  const key = ["vautra:blend", pool, asset, owner].join(":");
  if (!shares) {
    try {
      localStorage.removeItem(key);
    } catch {}
    return 0n;
  }
  let checkpoint;
  try {
    const cached = JSON.parse(localStorage.getItem(key));
    if (
      cached &&
      Number.isInteger(cached.ledger) &&
      cached.ledger <= ledger &&
      /^\d+$/.test(cached.shares) &&
      /^\d+$/.test(cached.principal)
    ) {
      checkpoint = cached;
      if (cached.shares === String(shares)) return BigInt(cached.principal);
    }
  } catch {}
  const topics = ["supply", "withdraw"].map((type) =>
    [symbol(type), address(asset), address(owner)].map((v) =>
      v.toXDR("base64"),
    ),
  );
  const { oldestLedger } = await server.getHealth();
  // Earlier deposits may have aged out of RPC history. Replay only events
  // since the last known position and reconcile the shares before using it.
  const floor = Math.max(oldestLedger, (checkpoint?.ledger ?? 0) + 1);
  const history = [];
  let outstanding = shares;
  for (let end = ledger + 1; end > floor && outstanding;) {
    const start = Math.max(floor, end - 9999);
    const { events } = await server.getEvents({
      filters: [{ type: "contract", contractIds: [pool], topics }],
      startLedger: start,
      endLedger: end,
      limit: 1000,
    });
    if (events.length === 1000) return null;
    for (const event of events.reverse()) {
      // Current RPC omits this flag on committed contract events.
      if (event.inSuccessfulContractCall === false) continue;
      const [amount, tokens] = scValToNative(event.value);
      const supply = scValToNative(event.topic[0]) === "supply";
      history.push({ amount, tokens, supply });
      outstanding += supply ? -tokens : tokens;
      if (outstanding < 0n) return null;
      if (!outstanding) break;
    }
    end = start;
  }
  if (outstanding && checkpoint?.shares !== String(outstanding)) return null;
  let basis = outstanding ? BigInt(checkpoint.principal) : 0n,
    held = outstanding;
  for (const { amount, tokens, supply } of history.reverse()) {
    if (supply) {
      held += tokens;
      basis += amount;
    } else {
      basis -= (basis * tokens) / held;
      held -= tokens;
    }
  }
  try {
    localStorage.setItem(
      key,
      JSON.stringify({
        shares: String(shares),
        principal: String(basis),
        ledger,
      }),
    );
  } catch {}
  return basis;
}

async function poolSupply(client, pool, asset, owner) {
  const [positions, reserve] = await Promise.all([
    client.simulateAt(pool, "get_positions", [address(owner)]),
    client.simulate(pool, "get_reserve", [address(asset)]),
  ]);
  const { config, data, asset: underlying } = scValToNative(reserve);
  if (underlying !== asset || config.decimals !== 7 || data.b_rate <= 0n)
    throw Error("Unexpected Blend reserve.");
  const shares = scValToNative(positions.retval).supply[config.index] ?? 0n;
  const total = (shares * data.b_rate) / RATE_SCALE;
  return { total, shares, enabled: config.enabled, ledger: positions.latestLedger };
}

async function poolPosition(client, pool, asset, owner) {
  const { total, shares, enabled, ledger } = await poolSupply(client, pool, asset, owner);
  const deposited = await principal(
    client.server,
    pool,
    asset,
    owner,
    shares,
    ledger,
  ).catch(() => null);
  // Minting bTokens rounds down. A new supply can be one stroop below principal.
  const earned =
    deposited === null ? null : total > deposited ? total - deposited : 0n;
  return { total, deposited, earned, shares, enabled };
}

export function walletPositions(client, usdc, owner) {
  return Promise.allSettled(
    blendPools.map(({ id }) => poolPosition(client, id, blendAsset(id, usdc), owner)),
  );
}

// Read the actual settlement transfers. A full withdrawal request uses an
// i128 sentinel and its payout can grow between preview and confirmation.
export async function walletActivity(horizon, usdc, owner, units, vault, proof) {
  const vaultId = address(vault).toXDR("base64");
  const wrapId = proof && address(proof.wrap).toXDR("base64");
  const proofId = proof && address(proof.vault).toXDR("base64");
  const holder = address(owner).toXDR("base64");
  const methods = new Map(["Deposit", "Borrow", "Repay", "Withdraw"].map(kind =>
    [symbol(kind.toLowerCase()).toXDR("base64"), kind]));
  const submit = symbol("submit").toXDR("base64");
  const pools = new Map(blendPools.map(p => [address(p.id).toXDR("base64"), p]));
  const logs = [];
  let page = await horizon.operations().forAccount(owner).order("desc").limit(200).call();
  for (;;) {
    for (const op of page.records) {
      if (!op.transaction_successful || op.type !== "invoke_host_function") continue;
      const [contract, method, user, amount] = op.parameters ?? [];
      // The deployed vault takes (holder, amount, ...) in integer stroops.
      if (contract?.value === vaultId || (proof && [wrapId, proofId].includes(contract?.value))) {
        const k = methods.get(method?.value);
        if (!k || user?.value !== holder || amount?.type !== "I128") continue;
        const v = scValToNative(xdr.ScVal.fromXDR(amount.value, "base64"));
        if (v > 0n) logs.push({ k, v, t: Date.parse(op.created_at), hash: op.transaction_hash });
        continue;
      }
      if (method?.value !== submit) continue;
      const pool = pools.get(op.parameters[0].value);
      if (!pool) continue;
      for (const change of op.asset_balance_changes ?? []) {
        if (change.type !== "transfer") continue;
        if (pool.symbol === "XLM" ? change.asset_type !== "native" :
            change.asset_code !== usdc.code || change.asset_issuer !== usdc.issuer) continue;
        const deposit = change.from === owner && change.to === pool.id;
        if (!deposit && !(change.from === pool.id && change.to === owner)) continue;
        logs.push({
          k: deposit ? "YieldDeposit" : "YieldWithdraw", pool: pool.id,
          v: units(change.amount), t: Date.parse(op.created_at), hash: op.transaction_hash,
        });
        break;
      }
    }
    if (page.records.length < 200 || logs.length >= 100) return logs.slice(0, 100);
    page = await page.next();
  }
}

export async function blendPosition(client, usdc, owner, pool, withdrawalOnly = false) {
  const asset = blendAsset(pool, usdc);
  // Withdrawal validation only needs current supply. Keep history and
  // cross-pool allocation checks for displays and new deposits.
  if (withdrawalOnly) return poolSupply(client, pool, asset, owner);
  if (pool === xlmPool) return poolPosition(client, pool, asset, owner);
  const index = usdcPools.indexOf(pool);
  // The borrowed balance is shared across pools. Missing history blocks new
  // deposits, but must never prevent withdrawal from a readable position.
  const positions = await Promise.allSettled(
    usdcPools.map((id) => poolPosition(client, id, asset, owner)),
  );
  const selected = positions[index];
  if (selected.status === "rejected") throw selected.reason;
  let allocated = 0n;
  for (const entry of positions) {
    if (entry.status === "rejected" || entry.value.deposited === null) {
      allocated = null;
      break;
    }
    allocated += entry.value.deposited;
  }
  return { ...selected.value, allocated };
}

// A second call in the same ledger can skip Blend's reward writes. When
// the call lands in the next ledger, active rewards need writable entries.
function readOnlyRewards(sim, pool) {
  if (!sim.result || !sim.transactionData) return null;
  const footprint = sim.transactionData.build().resources().footprint();
  const matches = (key, name) => {
    if (key.switch().name !== "contractData") return false;
    const data = key.contractData();
    const tag = data.key().switch().name === "scvVec" && data.key().vec()?.[0];
    return tag && scValToNative(tag) === name &&
      Address.fromScAddress(data.contract()).toString() === pool;
  };
  const rewards = footprint.readOnly().find(key => matches(key, "EmisData"));
  // Reserves without rewards look up EmisData but never access UserEmis.
  return rewards && [...footprint.readOnly(), ...footprint.readWrite()]
    .some(key => matches(key, "UserEmis")) ? rewards : null;
}

async function simulateBlend(server, tx, pool) {
  const simulate = () => server.simulateTransaction(tx, { cpuInstructions: 500_000 });
  let sim = await simulate();
  const key = readOnlyRewards(sim, pool);
  if (!key) return sim;

  const timeout = new Error("Could not verify Blend rewards in time. Nothing was submitted.");
  const budget = 3000;
  const deadline = performance.now() + budget;
  let timer;
  async function check() {
    const { entries, latestLedger } = await server.getLedgerEntries(key);
    if (performance.now() >= deadline) throw timeout;
    const entry = entries[0];
    if (entry && entry.lastModifiedLedgerSeq <= sim.latestLedger) {
      const data = scValToNative(entry.val.contractData().val());
      if (data.eps === 0n || data.last_time >= data.expiration) return sim;
    }
    let ledger = latestLedger;
    while (performance.now() < deadline) {
      if (ledger > sim.latestLedger) {
        sim = await simulate();
        if (performance.now() >= deadline) throw timeout;
        if (!readOnlyRewards(sim, pool)) return sim;
      }
      await new Promise(resolve => setTimeout(resolve, 300));
      if (performance.now() >= deadline) throw timeout;
      ledger = (await server.getLatestLedger()).sequence;
    }
    throw timeout;
  }
  try {
    return await Promise.race([
      check(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(timeout), budget); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function submitBlend({
  client,
  pool,
  usdc,
  owner,
  wallet,
  current,
  amount,
  withdraw,
  all,
  status,
}) {
  const asset = blendAsset(pool, usdc);
  const server = client.server;
  const [network, instance, source] = await Promise.all([
    server.getNetwork(),
    server.getLedgerEntries(new Contract(pool).getFootprint()),
    readSourceAccount(server, owner),
  ]);
  const code = instance.entries[0]?.val
    .contractData()
    .val()
    .instance()
    .executable();
  if (
    network.passphrase !== Networks.TESTNET ||
    code?.wasmHash().toString("hex") !== WASM
  )
    throw Error("Unexpected Blend pool or network. Transaction stopped.");

  const user = address(owner);
  // Blend clips an oversized withdrawal to the full bToken balance, including
  // interest accrued while xBull was open. Ordinary withdrawals use exact units.
  const request = nativeToScVal(
    {
      address: asset,
      amount: withdraw && all ? 9223372036854775807n : amount,
      request_type: withdraw ? 1 : 0,
    },
    {
      type: {
        address: ["symbol", "address"],
        amount: ["symbol", "i128"],
        request_type: ["symbol", "u32"],
      },
    },
  );
  let submittedHash;
  const signer = {
    publicKey: owner,
    source,
    async sign(unsigned) {
      if (!current()) throw Error("Wallet disconnected.");
      await wallet.checkWallet(owner);
      status("Approve in xBull…");
      const { signedTxXdr } = await wallet.signTransaction(unsigned, {
        networkPassphrase: Networks.TESTNET,
        address: owner,
        label: withdraw ? "Blend withdrawal" : "Blend deposit",
      });
      if (!current()) throw Error("Wallet disconnected.");
      if (!signedTxXdr) throw Error("Transaction declined in xBull.");
      const signed = TransactionBuilder.fromXDR(signedTxXdr, Networks.TESTNET);
      const expected = TransactionBuilder.fromXDR(
        unsigned,
        Networks.TESTNET,
      ).hash();
      if (
        signed.source !== owner ||
        !expected.equals(signed.hash()) ||
        !signed.signatures.some((s) =>
          Keypair.fromPublicKey(owner).verify(expected, s.signature()),
        )
      )
        throw Error("Invalid transaction signature.");
      submittedHash = expected.toString("hex");
      status("Confirming on Stellar testnet…", submittedHash);
      return signedTxXdr;
    },
  };
  // Blend can accrue interest between simulation and execution. Scope the
  // extra CPU budget to this invocation, leaving vault calls and reads alone.
  try {
    return await invoke(
      server,
      pool,
      "submit",
      [user, user, user, xdr.ScVal.scvVec([request])],
      signer,
      (tx) => simulateBlend(server, tx, pool),
    );
  } catch (error) {
    if (submittedHash) {
      const tx = await server.getTransaction(submittedHash).catch(() => null);
      if (tx?.status === "SUCCESS") return submittedHash;
      const msg =
        tx?.status === "FAILED"
          ? "Blend transaction failed."
          : "Confirmation unavailable. Check the transaction before retrying.";
      throw Object.assign(Error(msg), { hash: submittedHash });
    }
    if (error.message?.startsWith("simulate submit")) {
      if (pool === xlmPool && !withdraw && /balance|insufficient|minimum reserve/i.test(error.message))
        throw Error("Leave some XLM for fees and your account minimum.");
      throw Error(
        "Blend could not process that amount. Check your balance and pool liquidity.",
      );
    }
    throw error;
  }
}
