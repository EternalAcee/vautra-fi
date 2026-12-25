# Vautra Fi

[Open the app](https://vautra-fi.vercel.app/app/) · [Landing page](https://vautra-fi.vercel.app/) · [Testnet contract](https://stellar.expert/explorer/testnet/contract/CDNVOOABDY7ELTLQ2UOWEEOYSBJ22LFXIASNVO6J22SBA3TBMFNLP455) · [MIT license](LICENSE)

Vautra wraps Stellar testnet USDC in an OpenZeppelin Confidential Token. You can verify your confidential balance locally and withdraw to the same wallet. The borrowing calculator illustrates the planned loan product. Lending is still a simulation under `/preview/`.

## Try it on a phone or computer

Use a current browser with WebAssembly and cross-origin isolation. Open the site directly, outside an embedded viewer. Use test assets only.

1. Create a test wallet with a unique password. Save an encrypted backup. Each visitor has a separate Stellar keypair generated in their browser. No extension, developer account or server-side signing is required.
2. Choose **Activate wallet**. Friendbot supplies free test XLM and your wallet opens a trustline for test USDC.
3. Choose **Get 1 test USDC**. This exchanges up to 10 test XLM for exactly 1 test USDC on the Stellar testnet order book. Availability varies. Alternatively, copy the public address and send test USDC from another wallet or the [Circle faucet](https://faucet.circle.com/).
4. Enter **0.25** and choose **Deposit & wrap**. The first deposit generates a registration proof. The wrapper takes public USDC and credits a confidential receiving balance. A separate merge makes it spendable. If interrupted, check activity and use **Finish wrap** for a pending deposit.
5. **Check balance** syncs ledger events, verifies the local openings against the contract and displays the result. Expect 0.75 public and 0.25 confidential USDC. Lock and unlock to check persistence.
6. Select **Withdraw**, **Max**, then **Withdraw to wallet**. A locally generated proof authorizes the withdrawal. Check for 1 public and 0 confidential USDC. Activity links open the individual transactions on Stellar Expert.

Save a fresh backup after changes. Restore it in a fresh browser with the same password. There is no password reset. Losing both local data and a usable backup loses wallet access. Use one device at a time. Sync at least weekly because the RPC event history is limited. Old backups may miss events permanently. Stellar testnet resets can also remove assets and contracts.

## What is private

The wrapper stores commitments instead of plaintext internal balances. **Deposit and withdrawal amounts and account addresses remain public**. In this deposit-only demo an observer can often infer the full balance from those movements. This does not provide anonymity. The suite has a designated auditor, administrative roles and updatable verification keys. The demo does not implement SPP or private lending.

The browser signs on Stellar testnet, derives confidential keys with the SDK, generates proofs using Noir and bb.js, and checks registered verification keys against pinned artifacts before proving. It stores the wallet, cached openings and receipts encrypted locally with AES-GCM and a PBKDF2-derived key. Vercel hosts static files. GitHub stores source and documentation. Neither service processes the transactions. The browser contacts Stellar services directly and the proof library downloads public proving parameters.

## Verified round trip

A desktop test wallet exchanged test XLM for 1 USDC, deposited 0.25 USDC, recovered the 0.25 spendable balance after unlocking and withdrew it in full.

[Register](https://stellar.expert/explorer/testnet/tx/070e5d91d32b75544140063c9f0329788f222497e328af21f485c493fb305a61) · [Deposit](https://stellar.expert/explorer/testnet/tx/fc5e6c6142ba3e07f891e0e82c283f58bd233ee7452f49d205136dd1f4087b29) · [Merge](https://stellar.expert/explorer/testnet/tx/19209b0ec13aa5a0b1eb64df760b23ad4dbf8b889317ad43008f4af1e4ba9626) · [Withdrawal](https://stellar.expert/explorer/testnet/tx/66bdf07034effb3e5cb7829a0ef652cb221eef87ca3b7ea7820898ef0aa7325b)

## Run locally

Use Node.js 22.12 or newer. From a clean clone run

```sh
npm ci --ignore-scripts
npm run build
npm run dev
```

Open [localhost](http://127.0.0.1:4173/app/). The server exposes only `web/` and sets the COOP and COEP headers needed for local proof generation. Rebuild after changing `app/`. Vercel uses the same install and build commands. Never upload the local tools, test keys or work directory.

- `npm run check` checks landing page syntax. `npm run test:ui` uses installed Chrome to check the landing interactions, Launch links and the separate loan simulation.
- `node scripts/browser.mjs http://127.0.0.1:4173 390` exercises the live testnet cycle with a disposable wallet in Chrome. Use 1440 for desktop. The test spends free test XLM and writes screenshots under ignored `work/`.
- `npm run test:design` is an optional visual comparison requiring the original walkthrough and ridge artwork in the parent directory.

## Contracts and developer tests

The [deployment record](testnet/deployment.json) lists the USDC Stellar Asset Contract, token, verifier, auditor and six key registrations. The [OpenZeppelin walkthrough](https://docs.openzeppelin.com/stellar-contracts/tokens/confidential/build-with-the-sdk) describes the pinned 0.8.0 suite. This project directly deploys the compliant token with SAC authorization enabled and no additional allowlist, so anyone with a valid trustline can participate. This is a holder-controlled wrapper. The separate Rust lending vault in `contracts/` only exports a version query.

For development only, `npm run testnet:setup` creates local borrower and liquidity test accounts, requests test XLM and opens trustlines. `npm run testnet:check` verifies both. `node testnet/smoke.mjs` uses the local borrower on testnet for a 0.25 USDC round trip. Keep `.local/` private.

To create a separate deployment in a fresh clone, install Stellar CLI 30.1 and Rust with wasm32v1-none. Extract OpenZeppelin stellar-contracts v0.8.0 into `work/stellar-contracts-0.8.0`. In that directory run `stellar contract build --package` separately for confidential-verifier-example, confidential-auditor-example and confidential-compliant-token-example. Run testnet setup, then `node testnet/deploy.mjs` from the project root. This uses the local liquidity test account for deployment administration, generates a private auditor key, writes new public IDs and changes the wallet namespace. Rebuild afterward. Existing deployments need no setup for visitors.

The pinned confidential client is experimental. npm audit flags the transitive TOML parser in the compatible Stellar SDK. The app does not parse user TOML. Do not use real funds.

## Roadmap

1. Landing page and testnet environment.
2. Confidential USDC registration, deposit, merge, balance recovery and withdrawal.
3. Smart account policy and per-user collateral locking. Verify that outstanding debt prevents all exit paths.
4. Prefunded testnet pool, 50% total debt ceiling, zero demo interest and fees, full repayment and release.
5. Re-test the core flow from a clean clone and publish the lending walkthrough.
6. Only after the core passes, evaluate Stellar Private Payments for stronger counterparty privacy.
