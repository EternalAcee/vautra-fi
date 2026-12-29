import { build } from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
mkdirSync("web/runtime", { recursive: true });
const proofs = "contracts/proof-vault/proof";
for (const file of ["threshold.wasm", "threshold.zkey"])
  cpSync(proofs + "/" + file, "web/runtime/" + file);
await build({
  entryPoints: [proofs + "/threshold-worker.js"],
  outfile: "web/runtime/threshold-worker.js",
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  inject: ["app/polyfill.js"],
  define: { "process.env.NODE_ENV": '"production"', global: "globalThis" },
  minify: true,
});
rmSync("web/runtime/mobile-wallet.js", { force: true });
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

// On Vercel, render a returning wallet from the initial HTML response.
// Keep the heavy signing runtime asynchronous and the local source HTML intact.
if (process.env.VERCEL === "1") {
  const entry = "web/preview/index.html";
  const { outputFiles } = await build({
    entryPoints: ["web/preview/preview.js"],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    write: false,
  });
  const home = readFileSync("web/preview/home.css", "utf8");
  const vault = readFileSync("web/preview/vault.css", "utf8");
  const page = readFileSync(entry, "utf8")
    .replace('<link rel="preload" as="style" href="/preview/vault.css" />', "")
    .replace('<link rel="stylesheet" id="vaultStyle" href="/preview/vault.css" media="not all" />',
      () => `<style id="vaultStyle" media="not all">${vault}</style>`)
    .replace(/    <link rel="modulepreload" [^>]+>/g, "")
    .replace('<link rel="stylesheet" id="homeStyle" href="/preview/home.css" />',
      () => `<style id="homeStyle">${home}</style>`)
    .replace('<script type="module" src="/preview/preview.js"></script>',
      () => `<script type="module">${outputFiles[0].text}</script>`);
  writeFileSync(entry, page);
}
