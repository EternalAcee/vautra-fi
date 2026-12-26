import {
  Address,
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

// Blend V2 testnet factory CDV6RX4CGPCOKGTBFS52V3LMWQGZN3LCQTXF5RVPOOCG4XVMHXQ4NTF6.
// This pool lists the vault's Circle USDC. The default TestnetV2 pool uses a different issuer.
const POOL = "CAPBMXIQTICKWFPWFDJWMAKBXBPJZUKLNONQH3MLPLLBKQ643CYN5PRW";
const WASM = "a41fc53d6753b6c04eb15b021c55052366a4c8e0e21bc72700f461264ec1350e";
const RATE_SCALE = 1_000_000_000_000n;
const address = (id) => new Address(id).toScVal();
const symbol = (s) => nativeToScVal(s, { type: "symbol" });

// The pool returns bTokens, not the principal paid for them. Walk the wallet's
// supply/withdraw events back to a flat position, then account for partial burns
// proportionally. Never infer earnings from an incomplete history.
async function principal(server, asset, owner, shares, ledger) {
  const key = ["vautra:blend", POOL, asset, owner].join(":");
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
      filters: [{ type: "contract", contractIds: [POOL], topics }],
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

export async function blendPosition(client, asset, owner) {
  const [positions, reserve] = await Promise.all([
    client.simulateAt(POOL, "get_positions", [address(owner)]),
    client.simulate(POOL, "get_reserve", [address(asset)]),
  ]);
  const { config, data, asset: underlying } = scValToNative(reserve);
  if (underlying !== asset || config.decimals !== 7 || data.b_rate <= 0n)
    throw Error("Unexpected Blend USDC reserve.");
  const shares = scValToNative(positions.retval).supply[config.index] ?? 0n;
  const total = (shares * data.b_rate) / RATE_SCALE;
  const deposited = await principal(
    client.server,
    asset,
    owner,
    shares,
    positions.latestLedger,
  ).catch(() => null);
  // Minting bTokens rounds down. A new supply can be one stroop below principal.
  const earned =
    deposited === null ? null : total > deposited ? total - deposited : 0n;
  return { total, deposited, earned, shares, enabled: config.enabled };
}

export async function submitBlend({
  client,
  asset,
  owner,
  wallet,
  current,
  amount,
  withdraw,
  all,
  status,
}) {
  const server = client.server;
  const [network, instance] = await Promise.all([
    server.getNetwork(),
    server.getLedgerEntries(new Contract(POOL).getFootprint()),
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
  try {
    const result = await client.invoke(
      POOL,
      "submit",
      [user, user, user, xdr.ScVal.scvVec([request])],
      signer,
    );
    return result.hash;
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
    if (error.message?.startsWith("simulate submit"))
      throw Error(
        "Blend could not process that amount. Check your balance and pool liquidity.",
      );
    throw error;
  }
}
