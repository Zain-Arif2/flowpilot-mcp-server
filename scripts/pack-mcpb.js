import {
  cpSync,
  mkdtempSync,
  rmSync,
  copyFileSync,
  readFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const stagingDirectory = mkdtempSync(join(tmpdir(), "flowpilot-mcpb-"));
const bundlePath = join(projectRoot, "flowpilot-mcp-server.mcpb");
const stagedBundlePath = join(stagingDirectory, "flowpilot-mcp-server.mcpb");
const verificationDirectory = join(stagingDirectory, "verified");
const packageMetadata = JSON.parse(
  readFileSync(join(projectRoot, "package.json"), "utf8")
);
const manifest = JSON.parse(readFileSync(join(projectRoot, "manifest.json"), "utf8"));

if (manifest.version !== packageMetadata.version) {
  throw new Error("manifest.json version must match package.json version.");
}

function run(command, args, cwd) {
  const isWindows = process.platform === "win32";
  const result = isWindows
    ? spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/c", [command, ...args].join(" ")], {
        cwd,
        stdio: "inherit"
      })
    : spawnSync(command, args, { cwd, stdio: "inherit" });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`${command} exited with status ${result.status}`);
  }
}

try {
  cpSync(join(projectRoot, "dist"), join(stagingDirectory, "dist"), { recursive: true });
  cpSync(join(projectRoot, "data"), join(stagingDirectory, "data"), { recursive: true });
  for (const file of [".mcpbignore", "manifest.json", "package.json", "package-lock.json"]) {
    copyFileSync(join(projectRoot, file), join(stagingDirectory, file));
  }

  const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
  run(npmCommand, ["ci", "--omit=dev"], stagingDirectory);
  run(
    npmCommand,
    ["exec", "--", "mcpb", "pack", stagingDirectory, stagedBundlePath],
    projectRoot
  );
  run(
    npmCommand,
    ["exec", "--", "mcpb", "unpack", stagedBundlePath, verificationDirectory],
    projectRoot
  );
  const bundledManifest = JSON.parse(
    readFileSync(join(verificationDirectory, "manifest.json"), "utf8")
  );
  const bundledPackage = JSON.parse(
    readFileSync(join(verificationDirectory, "package.json"), "utf8")
  );
  if (
    bundledManifest.version !== packageMetadata.version ||
    bundledPackage.version !== packageMetadata.version
  ) {
    throw new Error("MCPB bundle versions must match package.json version.");
  }
  copyFileSync(stagedBundlePath, bundlePath);
} finally {
  rmSync(stagingDirectory, { recursive: true, force: true });
}
