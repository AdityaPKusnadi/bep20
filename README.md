# Token Distributor — BEP-20 on BSC

A secure, immutable smart contract that distributes your BEP-20 tokens through two mechanisms:

| | Option 1 — Buy | Option 2 — Claim |
|---|---|---|
| **How** | Send BNB, receive tokens | Call `claimTokens()` from website |
| **Amount** | Variable (rate × BNB) | Fixed per claim |
| **Cost** | BNB amount chosen by user | Small fee (goes to admin) |
| **Cooldown** | None | Configurable |

## Security Design

- **All parameters are immutable** — set once in the constructor, can never be changed.
- **No owner role** — the deployer has zero special privileges after deployment.
- **No withdraw function** — BNB is forwarded to `adminWallet` in the same transaction (the contract never holds BNB).
- **No pause, no blacklist, no upgrade proxy** — fully autonomous.
- **ReentrancyGuard** on all external payable functions.
- **SafeERC20** for token transfers.
- **Checks-Effects-Interactions** pattern throughout.

---

## Quick Start

### 1. Install Dependencies

```bash
cd c:\laragon\www\bep20
npm install
```

### 2. Configure

Copy `.env.example` to `.env` and fill in your values:

```bash
copy .env.example .env
```

Edit `.env`:

| Variable | Description | Example |
|---|---|---|
| `DEPLOYER_PRIVATE_KEY` | Private key of the wallet deploying the contract | `0xabc123…` |
| `BSCSCAN_API_KEY` | API key from bscscan.com (for verification) | `ABCDEF…` |
| `TOKEN_ADDRESS` | Your existing BEP-20 token address | `0x…` |
| `ADMIN_WALLET` | Wallet to receive BNB from sales and claim fees | `0x…` |
| `TOKENS_PER_BNB` | Tokens per 1 BNB (in smallest unit, e.g. wei) | `1000000000000000000000` (= 1000 tokens) |
| `CLAIM_AMOUNT` | Fixed tokens per claim (smallest unit) | `100000000000000000000` (= 100 tokens) |
| `CLAIM_FEE` | Fee per claim in wei | `1000000000000000` (= 0.001 BNB) |
| `CLAIM_COOLDOWN` | Seconds between claims per address | `3600` (= 1 hour) |

### 3. Compile

```bash
npm run compile
```

### 4. Deploy

**Testnet first** (recommended):

```bash
npm run deploy:testnet
```

**Mainnet:**

```bash
npm run deploy:mainnet
```

### 5. Fund the Contract

Transfer your BEP-20 tokens to the deployed contract address. Users can only buy/claim while the contract holds tokens.

### 6. Verify on BscScan

The deploy script prints the exact verify command. Run it to make your contract source public.

### 7. Set Up the Frontend

Edit `frontend/config.js`:

```js
CONTRACT_ADDRESS: "0xYourDeployedAddress",
TOKEN_ADDRESS: "0xYourTokenAddress",
TOKEN_SYMBOL: "YOUR",
CHAIN_ID: "0x38",  // "0x61" for testnet
```

Serve the `frontend/` folder from your web server. Since you're using Laragon, the files at `http://localhost/bep20/frontend/` are already accessible.

---

## Running Tests

```bash
npm test
```

Tests cover:
- Deployment validation
- Option 1: buying, BNB forwarding, events, edge cases
- Option 2: claiming, fee forwarding, cooldown, refund excess
- View functions

---

## Project Structure

```
bep20/
├── contracts/
│   ├── TokenDistributor.sol    ← Main contract
│   └── mocks/
│       └── MockBEP20.sol       ← Test helper
├── scripts/
│   └── deploy.js               ← Deployment script
├── test/
│   └── TokenDistributor.test.js
├── frontend/
│   ├── index.html              ← User-facing page
│   ├── app.js                  ← MetaMask + contract interaction
│   ├── abi.js                  ← Contract ABI
│   ├── config.js               ← Addresses & settings
│   └── style.css
├── hardhat.config.js
├── package.json
├── .env.example
└── README.md
```

---

## How It Works

### Option 1 — Buy with BNB

1. User sends BNB (via `buyTokens()` or directly to contract address).
2. Contract calculates tokens: `(BNB × tokensPerBNB) / 10^18`.
3. BNB is forwarded to `adminWallet`.
4. Tokens are sent to the user.

### Option 2 — Claim with Fee

1. User calls `claimTokens()` from the website, sending the `claimFee` in BNB.
2. MetaMask shows a single confirmation (fee + gas).
3. `claimFee` is forwarded to `adminWallet`.
4. Any excess BNB is refunded to the user.
5. Fixed `claimAmount` of tokens is sent to the user.
6. Cooldown timer starts for that user.

### What the Owner **Cannot** Do

- Change rates, fees, or amounts (immutable)
- Withdraw tokens or BNB (no such function exists)
- Pause, blacklist, or freeze (no such function exists)
- Upgrade the contract (no proxy)
- Self-destruct the contract
