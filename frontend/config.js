/**
 * ─── Frontend Configuration ───
 * Update these values after deploying the contract.
 */
const CONFIG = {
  // Deployed TokenDistributor contract address
  CONTRACT_ADDRESS: "0xYOUR_DEPLOYED_CONTRACT_ADDRESS",

  // Your BEP-20 token address
  TOKEN_ADDRESS: "0xYOUR_TOKEN_ADDRESS",

  // Token display info
  TOKEN_SYMBOL: "TOKEN",
  TOKEN_DECIMALS: 18,

  // BSC Chain IDs
  BSC_MAINNET_CHAIN_ID: "0x38",  // 56
  BSC_TESTNET_CHAIN_ID: "0x61",  // 97

  // Which network to use ("0x38" for mainnet, "0x61" for testnet)
  CHAIN_ID: "0x38",
  CHAIN_NAME: "BNB Smart Chain",
  RPC_URL: "https://bsc-dataseed1.binance.org",
  BLOCK_EXPLORER: "https://bscscan.com",
};
