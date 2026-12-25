import { build } from "esbuild";
import { cpSync, mkdirSync } from "node:fs";
mkdirSync("web/runtime", { recursive: true });
await build({
  entryPoints: ["app/mobile-wallet.js"],
  outfile: "web/runtime/mobile-wallet.js",
  platform: "browser",
  format: "esm",
  target: "es2022",
  bundle: true,
  minify: true,
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.WALLETCONNECT_PROJECT_ID": JSON.stringify(
      process.env.WALLETCONNECT_PROJECT_ID || "900335795d82f63ed944860dd69301db",
    ),
  },
});
cpSync("node_modules/@aztec/bb.js/dest/browser", "web/runtime/bb", {
  recursive: true,
});
await build({
  entryPoints: ["app/main.js"],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  external: ["@aztec/bb.js", "/runtime/*"],
  inject: ["app/polyfill.js"],
  define: { "process.env.NODE_ENV": '"production"', global: "globalThis" },
  minify: true,
  outfile: "web/runtime/app.js",
  loader: { ".bin": "binary" },
});
for (const [pkg, file] of [
  ["acvm_js", "acvm_js_bg.wasm"],
  ["noirc_abi", "noirc_abi_wasm_bg.wasm"],
])
  cpSync(
    "node_modules/@noir-lang/" + pkg + "/web/" + file,
    "web/runtime/" + file,
  );
