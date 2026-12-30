# Vautra Fi

Private-collateral USDC lending and yield on Stellar Testnet.

- **Live App:** https://vautra-fi.vercel.app
- **Direct dApp:** https://vautra-fi.vercel.app/app
- **Contract IDs:** [testnet/proof.json](testnet/proof.json) · [testnet/deployment.json](testnet/deployment.json)
- **License:** [MIT](LICENSE)

---

## What It Does

Normally in DeFi lending, anyone can look up your wallet on a block explorer and see the exact amount of collateral you have locked.

**Vautra Fi** fixes that on Stellar:
- You deposit **USDC** into a private vault.
- You can borrow up to **50% of your collateral** without the vault storing or showing your running collateral total on-chain.
- You can put your borrowed USDC (or wallet XLM) straight into **Blend yield pools** to earn yield from the same app.

---

## Who It's For

- **Stellar borrowers** who want to borrow USDC against their collateral without exposing their full collateral balance publicly.
- **Yield users** who want a simple way to move borrowed USDC or wallet XLM into Blend pools.

---

## How It Works (Plain + Technical)

1. **Private Collateral (`Wrap` + Confidential Tokens):**
   - Wallet connection and signing are powered by **Stellar Wallets Kit** (`@creit.tech/stellar-wallets-kit`) initialized with `defaultModules()` on Stellar Testnet, supporting **xBull**, **Varial**, and other Stellar wallets.
   - When you connect, your browser asks for one signature to create your private viewing/spending key locally on your device (never sent to a server).
   - Your deposited USDC is wrapped into a **Confidential Token** using a cryptographic commitment (`C = value·G + blind·H`), so the balance is hidden from public view.
   - The [Vault contract](contracts/proof-vault/src/lib.rs) only stores `{ locked: true/false, nonce, debt }` — it **never** stores your total collateral amount.

2. **Zero-Knowledge 50% Borrow Check (`Threshold` Proof):**
   - When you borrow, the Vault calculates the minimum collateral needed (`2 × (current debt + new borrow)`).
   - Your browser generates a **Groth16 zero-knowledge proof** ([threshold.circom](contracts/proof-vault/proof/threshold.circom)) proving *"my hidden collateral is at least that minimum"* without revealing the actual number.
   - Soroban verifies that 256-byte proof on-chain (`bn254().pairing_check`) and sends your borrowed USDC.

3. **Repay, Withdraw & Blend Yield:**
   - **Repay:** Pay back your full loan in USDC.
   - **Withdraw:** Once your loan is `0`, unlock and withdraw your USDC back to your wallet.
   - **Yield:** Supply borrowed USDC to `USDC RegionalStarterPack` or `USDC Orbit7 Cash`, or supply wallet XLM to `XLM TestnetV2` on Blend Testnet.

---

## What Is Private, What Is Public & What Is Mocked

- **Testnet only (unaudited):** Runs on Stellar Testnet only. Not for mainnet funds.
- **Hidden:** Your running collateral balance inside the vault.
- **Still public:** Individual deposit/withdrawal transactions at the vault edge, borrow/repay amounts, wallet addresses, and Blend pool positions. Internal confidential token-to-token transfers are not part of the UI.
- **Interactive Demo (`Try interactive demo`):** Judges can test the entire app without a wallet. It uses simulated balances, simulated confirmations, and simulated APY earnings in the browser — it does not send real transactions to Stellar.

---

## How to Run

### Option 1: Try It Live

1. Open **https://vautra-fi.vercel.app** (or **https://vautra-fi.vercel.app/app**).
2. **No wallet? Use the Demo:** Click **Try demo** on the homepage (or **Launch app** → **Connect wallet** → **Try interactive demo**). You start with `1,000.00` demo USDC and `500.00` demo XLM to test Deposit, Borrow, Yield, Repay, and Withdraw.
3. **With a Stellar Wallet (via Stellar Wallets Kit on Stellar Testnet):**
   - **Recommended for mobile & desktop:** **xBull** (browser extension on desktop, or `https://wallet.xbull.app` on mobile) — its connection and signing experience was seamless across both mobile and desktop.
   - **Recommended for desktop:** **Varial** browser extension is also supported directly from the Connect Wallet screen (alongside additional wallets via Stellar Wallets Kit).
   - Switch your wallet network to **Stellar Testnet** (`https://soroban-testnet.stellar.org`), connect, and approve the one-time message signature to unlock your private balance.
   - Need test tokens? Click your wallet address in the top-right and select **Get Testnet XLM & USDC**.

### Option 2: Run Locally

**Requirements:** Node.js `22.12+` (no `.env` file or secret keys needed).

```bash
git clone https://github.com/EternalAcee/vautra-fi.git
cd vautra-fi
npm ci --ignore-scripts
npm run build
npm run dev
```

Open **http://127.0.0.1:4173/** (or **http://127.0.0.1:4173/app**).

- `npm run check` — checks client JS syntax.
- `npm run test:ui` — runs Playwright UI tests locally.
- `npm run contracts:build` — builds the Soroban Rust contracts (requires Stellar CLI & Rust `wasm32v1-none`).

---

## Stellar Testnet Contracts & Verified Transactions

### Repository Layout
- **`contracts/proof-vault/`** — **Active** ZK range-proof vault (`src/lib.rs`), atomic wrapper (`wrap/src/lib.rs`), and Groth16 threshold circuit (`proof/threshold.circom`).
- **`contracts/src/lib.rs`** & **`testnet/deployment.json`** — Earlier Gate 1/2 legacy vault (kept for historical receipts and legacy-debt compatibility in Blend Yield).

### Active Contracts (Stellar Testnet)

| Component | Contract ID |
| :--- | :--- |
| **ZK Proof Vault** | `CAR2XALWADLEDYMNUHSZFW3FNW3K3XAQ3F6ANUQIKSG4W5GJ46ECQSUS` |
| **Atomic Wrapper** | `CAAHSH7XNJCYU36WHDU3DSNADXVQNEQEOUDUEA62ZTCVX44ARYCE2VOH` |
| **Confidential Token** | `CCHU25NEUS3IZAKNY3MORNQCJBSI7N4FDXGSPHPI3ELDSX2VL34QXSLK` |
| **Lending Pool** | `CAA7RGING4N4BFR5AQKRX6CAIR6TQ4S3FCHOOHVJCK66KF2JEJEIEPHT` |
| **Testnet USDC Asset** | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |
| **BN254 / Token Verifier** | `CBDSH4JZ5ADEB72QOZ3EZU4BAOOFFLH56XOZJLDCTTSQ6ESSVTGE7BHA` |

### Verified Full End-to-End Cycle (Stellar Testnet)

Account: [`GCHPMOMAMI7JI5CNRZT7LSZ7CFIHAGKE7TLGCYIDD2DKH5PRCV64WZT7`](https://stellar.expert/explorer/testnet/account/GCHPMOMAMI7JI5CNRZT7LSZ7CFIHAGKE7TLGCYIDD2DKH5PRCV64WZT7)

| Step | Ledger | Transaction |
| :--- | ---: | :--- |
| **Vault Deposit** (Wrap + ZK lock) | `6503041` | [`9170f560...47e2cd0`](https://stellar.expert/explorer/testnet/tx/9170f5604d1c60670ba35113f467c3d70471d0900f79080b77c24fd0a47e2cd0) |
| **Vault Borrow** (Groth16 ZK range proof) | `6503047` | [`e39459a8...3b37c43`](https://stellar.expert/explorer/testnet/tx/e39459a80fc420715d9900971a771ad5a66e9c9a0aa95a6c0103e90503b37c43) |
| **Blend Yield Deposit** | `6505425` | [`7d8222f2...7abbe71`](https://stellar.expert/explorer/testnet/tx/7d8222f2bd962a24fa738d993dca700af409c88a81b9b61df045213287abbe71) |
| **Blend Yield Withdraw** | `6505470` | [`2cc662e2...4c86dd`](https://stellar.expert/explorer/testnet/tx/2cc662e2ecd6c586a1ee0cf40963eaef1d880e8173a3540f8829816ae74c86dd) |
| **Vault Repay** | `6505482` | [`1f20cdfd...87acdde`](https://stellar.expert/explorer/testnet/tx/1f20cdfd2c03b0102b83c8257d73729a907e2adad103f6c309441a0c687acdde) |
| **Vault Withdraw** (ZK unlock + unwrap) | `6505488` | [`2df317fb...88d09e`](https://stellar.expert/explorer/testnet/tx/2df317fbe28a9bc2473f1054dc0085165a2595c8b0556569481bd2c37988d09e) |
