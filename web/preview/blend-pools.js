// Blend testnet V2. The two factory pools list the vault's Circle USDC.
// TestnetV2 uses another USDC issuer, so only its XLM reserve is shown.
// https://github.com/blend-capital/blend-utils/blob/main/testnet.contracts.json
export const blendPools = [
  {
    id: "CAPBMXIQTICKWFPWFDJWMAKBXBPJZUKLNONQH3MLPLLBKQ643CYN5PRW",
    name: "RegionalStarterPack",
    symbol: "USDC",
  },
  {
    id: "CDAINWY77LNZ4DKXTOM4A6P3Q62DB4ZSPJWCZGGUYILIPQYEOZDCW3DD",
    name: "Orbit7 Cash",
    symbol: "USDC",
  },
  {
    id: "CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF",
    name: "TestnetV2",
    symbol: "XLM",
  },
];
