# Vautra Fi

[Open Vautra](https://vautra-fi.vercel.app/) · [Contract IDs](testnet/deployment.json) · [MIT license](LICENSE)

## Gate 2 · Stellar testnet only

The [proof vault](contracts/proof-vault/src/lib.rs) limits cumulative debt to half the holder’s locked collateral, rounded down to Stellar’s smallest unit. Only the vault can draw from its [pool](contracts/pool/src/lib.rs). A borrower pays back the full principal in one payment. The protocol charges no interest or fees. Stellar network fees use test XLM.

### Why xBull instead of Varial

Vautra originally integrated Varial (formerly Freighter), which worked on desktop extensions. During mobile testing we confirmed from the official `stellar/freighter-mobile` source (`v1.33.30`) that Varial's mobile in-app browser injects only metadata (`{ provider: "freighter", platform: "mobile" }`) with no JavaScript signing bridge and blocks `freighterwallet://` redirects inside its own WebView. That prevented seamless mobile connecting and signing.

We switched to **xBull** (`@creit.tech/xbull-wallet-connect`) because it works cleanly across desktop extensions and mobile browsers (`https://wallet.xbull.app/connect`) with no WalletConnect/Reown relay, supports Soroban Testnet transactions, and supports the deterministic SEP-53 `signMessage` required to derive Confidential Token keys locally.

### Try the flow

1. Open **xBull** (browser extension on desktop, or `https://wallet.xbull.app` on mobile) and switch the network to **Stellar Testnet**.
   - If xBull prompts for a **Soroban RPC URL** when configuring Testnet, enter:
     `https://soroban-testnet.stellar.org`
   - Horizon Testnet URL (pre-filled by xBull):
     `https://horizon-testnet.stellar.org`
2. Open [Vautra](https://vautra-fi.vercel.app/), choose **Launch app**, follow the walkthrough and select **Connect wallet → xBull**. Approve connection and the SEP-53 message to recover your confidential keys locally. Vautra never asks for a password or seed. Only approve the recovery message on a trusted origin.
3. In the **Your Funds** popup that appears after connecting, click **Get Testnet XLM & USDC** if your wallet is unfunded. Vautra calls Friendbot for test XLM automatically, then asks for one xBull approval to add the `USDC` trustline (issuer `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`) and swap ~40% of your XLM into Testnet USDC (keeping ~60% as test XLM for fees). You can also use the [Circle faucet](https://faucet.circle.com/) directly.
4. **Deposit** 10 USDC. The first transaction registers the account, deposits, merges and locks collateral automatically. An existing confidential account skips registration. Only deposits through this vault grant borrowing power.
5. **Borrow** up to 5 USDC in total, subject to available pool liquidity. **Repay** the exact outstanding amount. **Withdraw** 10 USDC. Each action uses a separate wallet transaction and confirmation. Session receipts are available under Activity.

### Verified xBull-compatible testnet cycle

Fresh account [`GAUXGLEKFK5G3DPCNLKJTCT5SJX6QDCIFBGC3QEJDHW3MXYLN2F3O35Z`](https://stellar.expert/explorer/testnet/account/GAUXGLEKFK5G3DPCNLKJTCT5SJX6QDCIFBGC3QEJDHW3MXYLN2F3O35Z) · [USDC trustline](https://stellar.expert/explorer/testnet/tx/a8360d5d736662516454c33b69b8c823cf5e3f6aa985cac09d4360d9081a49ef) · [XLM → 10 USDC swap](https://stellar.expert/explorer/testnet/tx/98ccb8fd0b259ee5d7d4e1f5dc00c43523c85c38f3262020919b350465f9a1e8)

| Action (USDC) | Wallet | Private | Deposited | Debt | Pool |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Deposit 10](https://stellar.expert/explorer/testnet/tx/7501c7ad8e4ed570245f807858c2e7a649d72f033d5cf6e5a11878e70b47bc0d) | 0.00 | 10.00 | 10.00 | 0.00 | 1,000.00 |
| [Borrow 5](https://stellar.expert/explorer/testnet/tx/28966f14a246a0f2a52fb3b9093b5468653698c3b5b22527b47c652c0d04d6e2) | 5.00 | 10.00 | 10.00 | 5.00 | 995.00 |
| [Repay 5](https://stellar.expert/explorer/testnet/tx/d426a369f606c8de882fab9b5e434968dc1d4773e39691c19b76c21569b891f1) | 0.00 | 10.00 | 10.00 | 0.00 | 1,000.00 |
| [Withdraw 10](https://stellar.expert/explorer/testnet/tx/72adb9b075f5db6ee7af014a967b23f3ccf3cc5b2977f64b9bfcdb0a491611cc) | 10.00 | 0.00 | 0.00 | 0.00 | 1,000.00 |

### Verified Varial testnet cycle (historical)

[Second test account](https://stellar.expert/explorer/testnet/account/GBF7KVMHKKL72PJIUHJS2LORMMPTHJ6HRIAGX5AZIVHJNOLO5W55LM4T) · [Wallet funding](https://stellar.expert/explorer/testnet/tx/ee9c59a3c7308eb433f4654890f1222ddf6913ffe5f8b39c0bba914f9ef0deb6) · [Vault and pool deployment](https://stellar.expert/explorer/testnet/tx/6c97a92db2420ddf726848541f76ef82c4e58af40053d8805c3ac89f9a3f60a7) · [Pool funding](https://stellar.expert/explorer/testnet/tx/dbf4dcb0e9562c1668aa35d19cf14119535b3e571ea1f2bc3020ca15468aa751)

| Action (USDC) | Ledger | Wallet | Deposit | Debt | Pool |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Deposit 10](https://stellar.expert/explorer/testnet/tx/d38ac16fcb818cf1d5395c3e231e8cd852f8d02d9dee14b6e3ded331ad2ba720) | 6433603 | 10 | 10 | 0 | 1,000 |
| [Borrow 5](https://stellar.expert/explorer/testnet/tx/2486bbca0e43b0b217f37062ea1cf3ffd46b9dfb8f9d6c3221be0bc4e31c01d3) | 6433615 | 15 | 10 | 5 | 995 |
| [Repay 5](https://stellar.expert/explorer/testnet/tx/7727591c6966debc7bb2abdbab13abd1362b2c5d33e8d44f0fe831fe555f0dbe) | 6433624 | 10 | 10 | 0 | 1,000 |
| [Withdraw 10](https://stellar.expert/explorer/testnet/tx/8aa28ca9f5c77ec0f21026c0ac032e57eb14b0b11339f0347f2b27edabe320dc) | 6433631 | 20 | 0 | 0 | 1,000 |

Stellar RPC reported SUCCESS for all four transactions. Each had one signature and one operation. Desktop and phone-width tests used the official extension in Chromium. Physical mobile wallet support was not verified.

### Rejection checks

Use `node testnet/check-loan.mjs ADDRESS limit` after depositing, then replace `limit` with `debt` after borrowing. These read-only simulations request no signatures and produce no transaction hashes.

- Ledger 6433611 rejected 5.0000001 USDC against 10 USDC deposited (error 2). A direct pool draw requested authorization from the vault address.
- Ledger 6433618 rejected another 0.0000001 USDC of debt (2), repayment of 4.9999999 USDC (4) and withdrawal with debt (3). Calling the underlying token directly returned AccountFrozen (3601) before proof verification.
- The vault holds the wrapper’s freezer role. It locks the holder’s wrapper account while deposits back credit, including any preexisting wrapper funds. It unlocks atomically for allowed deposits and withdrawals and locks again if collateral remains. A full withdrawal clears the lock. The token administrator retains role-management powers.

### Privacy boundary

New positions use the [proof deployment](testnet/proof.json). The [wrapper](contracts/proof-vault/wrap/src/lib.rs) processes visible USDC deposits and redemptions. On a first wrap, the token’s zero-amount withdrawal refreshes the commitment without moving USDC. Registration, wrapping, proof verification and locking succeed or roll back together. The lending contract stores only debt, a lock flag and a replay counter per holder.

The [browser](app/collateral.js) proves ownership and a minimum balance using the [threshold circuit](contracts/proof-vault/proof/threshold.circom). Borrowing requires twice the resulting debt. The 256-byte Groth16 proof encodes A, B and C using big-endian BN254 coordinates. The vault derives the commitment, spending key, minimum and action digest from chain state. Repayment clears debt. Redemption requires a release proof and a fresh pledge for any remaining collateral in the app.

Direct deposits and withdrawals can reveal the balance by subtraction. Loans, repayments and addresses are visible. The token auditor can recover balances. Recovery depends on recent token events and wallet verification. This experimental setup is unaudited and for testnet only.

The [earlier vault](contracts/src/lib.rs) records exact deposits and debt. Existing positions remain there until withdrawn. No funds or records migrate automatically.

## Gate 1 · Historical receipts

[Deployment IDs and circuit registrations](testnet/deployment.json) · [OpenZeppelin SDK walkthrough](https://docs.openzeppelin.com/stellar-contracts/tokens/confidential/build-with-the-sdk)

- [Router upload](https://stellar.expert/explorer/testnet/tx/7eea286946d2a13fb175d46fca2e4fa0a6abfa796ae040ff8eb12afe1fb66520) confirmed at ledger 6429200.
- [Router deployment](https://stellar.expert/explorer/testnet/tx/a6373ffd65563978a3985df1c8318292a8fee19b4bc1b3c69f8151ece37f6b16) confirmed at ledger 6429201.
A fresh Freighter account completed the following testnet cycle. The extension displayed the name Varial, version 5.55.0. Account [GBOHXE6ERZDTU4OZWTJREATSAEQP2U6TXS7R5UA5ME3W5JHBZZTRGNJI](https://stellar.expert/explorer/testnet/account/GBOHXE6ERZDTU4OZWTJREATSAEQP2U6TXS7R5UA5ME3W5JHBZZTRGNJI) used free test assets only.

| Transaction | Ledger | Evidence |
| --- | --- | --- |
| [Trustline and test USDC funding](https://stellar.expert/explorer/testnet/tx/289b9ce1a53421a101aa7e9e77675e94d323c980b35b7d921915d06c263acf0c) | Before deposit | 1.00 test USDC |
| [Deposit and wrap](https://stellar.expert/explorer/testnet/tx/4120c77276cb7d2f62c00447c2d225a3ba3199ec9a2f036095ec32d1b8058383) | 6432926 | One operation, one Freighter signature, register → deposit → merge. 0.75 public, 0.25 confidential |
| [Withdrawal](https://stellar.expert/explorer/testnet/tx/f908b91f5cb63cb87d13801097cffd5a91379f08d61402c75dba1fc067ea8af8) | 6432944 | One operation and one signature. 1.00 public, 0.00 confidential |

Between the two vault transactions, a new page load and Freighter message signature recovered the 0.25 USDC balance. The wallet ran in Chromium, including a phone-sized viewport. A physical mobile wallet was not tested.

### Local build

Use Node.js 22.12 or newer. Run `npm ci --ignore-scripts`, `npm run build`, then `npm run dev`. Open [the homepage](http://127.0.0.1:4173/). Rebuild after changes to the app module. The local server supplies the cross-origin isolation headers needed by the prover.

With Chrome installed, `npm run test:ui` checks both landing layouts, the approved onboarding, and the missing-extension path. It does not sign transactions. `npm run contracts:build` uses the Stellar CLI and Rust wasm32v1-none target to build the vault and its pool.
