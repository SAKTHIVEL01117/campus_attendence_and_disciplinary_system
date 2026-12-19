import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../../..");
const pnpmDir = resolve(root, "node_modules/.pnpm");
const esbuildPkg = readdirSync(pnpmDir).find((d) => d.startsWith("esbuild@"));
if (!esbuildPkg) {
  console.error("esbuild not found in node_modules/.pnpm");
  process.exit(1);
}
const esbuildBin = resolve(
  pnpmDir,
  esbuildPkg,
  "node_modules/@esbuild",
  process.platform === "win32" ? "win32-x64/esbuild.exe" : "linux-x64/bin/esbuild"
);

const bundled = execFileSync(
  esbuildBin,
  [
    resolve(root, "apps/api/src/scripts/create-super-admin.ts"),
    "--bundle",
    "--platform=node",
    "--format=esm",
    "--external:node:*",
  ],
  { encoding: "utf8" }
);

execFileSync(process.execPath, ["--input-type=module", "-e", bundled], {
  stdio: "inherit",
  env: process.env,
});
