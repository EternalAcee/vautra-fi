# Vautra Fi

The responsive landing page implements the approved December 24 walkthrough. **Launch app** opens an interactive simulation. The preview uses example balances and keeps a transaction history in memory. It never requests wallet access or submits a payment.

## Run the site

With Node.js 22 or newer, run `npm run dev` from this folder. Open [Vautra](http://127.0.0.1:4173). The local server exposes only `web/`. The static site has no runtime package dependencies.

The original mountain imagery, logo mask and color treatments are local assets. The page uses the walkthrough’s system fonts. Font rendering varies by operating system. The page honors reduced motion preferences. Desktop and mobile use a single responsive layout.

Try **Explore Vautra**, switch between the private and public examples, move the borrowing slider, and expand the FAQ. In **Launch app**, choose a preview wallet, deposit 400 USDC, borrow 150, repay in full, and withdraw 400.

## Verification

Run `npm ci` with development dependencies to install the locked tools and compile the confidential client. With the server running on its default port and Chrome installed, run these commands in a second terminal.

- `npm run test:ui` exercises the animated landing page, calculator, privacy comparison, FAQ and simulated loan cycle at desktop and phone sizes.
- `npm run test:design` compares the rendered page with the approved walkthrough after animations finish. This local comparison requires the original `vautra-complete.html` and `stellar-ridge.png` in the parent folder. It compares pixels while scrolling at 1440 × 900 and 390 × 844 and checks geometry at four additional widths. Captures go in `work/`.
- `npm run check` checks JavaScript syntax.

## Phase 01 environment

The project-local Windows tools in `.tools/` are excluded from Git. This machine uses Rust 1.101.0 with the wasm32v1-none target, Cargo and Stellar CLI 30.1.0. On another machine, follow [Stellar’s installation guide](https://developers.stellar.org/docs/build/smart-contracts/getting-started/setup) and put those tools on PATH.

- `npm run contracts:build` builds the read-only contract scaffold in `contracts/`. The only exported operation is `version`. The compiler reports the pinned confidential library as unused until the vault integration begins.
- `npm run testnet:setup` checks the Stellar testnet passphrase, creates or reuses borrower and liquidity-provider keys under `.local/`, requests test XLM via Friendbot for new accounts and creates testnet USDC trustlines. Private test keys stay outside the web folder. Never publish that directory.
- `npm run testnet:check` checks the confidential client and circuit artifacts, confirms network identity and checks the two accounts for authorized USDC trustlines. It prints public addresses and test USDC balances. A trustline only enables receipt of the asset. The [Circle faucet](https://faucet.circle.com/) supplies test USDC separately.

The TypeScript client is pinned to the commit in the [OpenZeppelin testnet walkthrough](https://docs.openzeppelin.com/stellar-contracts/tokens/confidential/build-with-the-sdk). The Rust dependencies use stellar-confidential 0.8.0 and Soroban SDK 28. The client is for testnet development only.

## Remaining work

First prove registration, USDC deposit, confidential movement, balance recovery and withdrawal on testnet under vault control. The landing page currently illustrates the intended behavior. No lending contracts have been deployed.

In the planned vault, underlying USDC deposit and withdrawal amounts remain public. A public deposit may also let observers infer collateral. Internal confidential amounts have to be demonstrated with actual confidential operations. Addresses, public loan payouts and debt are outside the privacy promise.

The following stage adds the smart account allowlist, per-position ownership, a prefunded pool, a 50% total debt ceiling and full repayment before release. The demo charges zero interest and fees. Stellar Private Payments stays outside the core build.
