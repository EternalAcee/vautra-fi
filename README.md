# Vautra Fi

## Gate 1 · Stellar testnet only

[Open the landing page](https://vautra-fi.vercel.app/) · [MIT license](LICENSE)

The landing page opens the approved walkthrough. Follow **Launch app → Connect wallet → Freighter**. Use a browser that exposes the Freighter API. A responsive viewport alone cannot provide wallet access. The Freighter extension is now distributed as [Varial](https://stellar.org/blog/foundation-news/freighter-is-now-varial). This build uses the Freighter API. Borrow and Repay are disabled.

### Reproduce from a fresh wallet

1. Set Freighter to Stellar testnet. Fund the public address with test XLM, add the USDC trustline for issuer `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` and obtain 1 test USDC from the [Circle faucet](https://faucet.circle.com/) or a testnet transfer.
2. Approve the connection and the SDK’s confidential account message in Freighter. The message signature is used locally to recover the account keys. It is never sent to a contract. Vautra never asks for a seed, password or backup.
3. Select **Deposit**, enter 0.25 USDC and review. **Continue to wallet** requests a single transaction signature. The [router](contracts/src/lib.rs) calls registration on first use, deposit and merge within one Soroban invocation. If any call fails, the whole operation rolls back.
4. Verify a wallet balance of 0.75 USDC and collateral of 0.25 USDC. Reconnect and verify the recovered opening against the on-chain commitment.
5. **Withdraw** 0.25 USDC. Approve the separate withdrawal transaction. Verify 1 public USDC and zero collateral. Record both transaction hashes from Activity.

The balance is reconstructed from recent ledger events in memory. Public deposits, withdrawals and addresses may reveal the balance by inference. The wrapper has an auditor. This testnet build has no historical indexer and recovery can fail after RPC history expires.

### Checkpoint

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

With Chrome installed, `npm run test:ui` checks both landing layouts, the approved onboarding, and the missing-extension path. It does not sign transactions. `npm run contracts:build` uses the Stellar CLI and Rust wasm32v1-none target to build the router.
