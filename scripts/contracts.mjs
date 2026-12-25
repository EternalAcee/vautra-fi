import { spawnSync } from "node:child_process";
import { delimiter, resolve } from "node:path";
import { existsSync } from "node:fs";

const tools = resolve(".tools");
const env = { ...process.env };
if (existsSync(tools)) {
  env.PATH = [resolve(tools, "bin"), env.PATH].join(delimiter);
  env.CARGO_HOME = resolve(tools, "cargo");
}
for (const pkg of ["vautra-pool", "vautra"]) {
  const result = spawnSync("stellar", ["contract", "build", "--package", pkg], {
    cwd: resolve("contracts"),
    stdio: "inherit",
    env,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
