import { spawnSync } from "node:child_process";
import { delimiter, resolve } from "node:path";
import { existsSync } from "node:fs";

const tools = resolve(".tools");
const env = { ...process.env };
if (existsSync(tools)) {
  env.PATH = [resolve(tools, "bin"), env.PATH].join(delimiter);
  env.CARGO_HOME = resolve(tools, "cargo");
}
const result = spawnSync("stellar", ["contract", "build"], {
  cwd: resolve("contracts"),
  stdio: "inherit",
  env,
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
