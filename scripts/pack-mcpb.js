import { cpSync, mkdtempSync, rmSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const stagingDirectory = mkdtempSync(join(tmpdir(), "flowpilot-mcpb-"));
const bundlePath = join(projectRoot, "flowpilot-mcp-server.mcpb");
const stagedBundlePath = join(stagingDirectory, "flowpilot-mcp-server.mcpb");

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
  const npxCommand = process.platform === "win32" ? "npx.cmd" : "npx";
  run(npmCommand, ["ci", "--omit=dev"], stagingDirectory);
  run(
    npxCommand,
    ["--yes", "@anthropic-ai/mcpb", "pack", ".", "flowpilot-mcp-server.mcpb"],
    stagingDirectory
  );
  copyFileSync(stagedBundlePath, bundlePath);
} finally {
  rmSync(stagingDirectory, { recursive: true, force: true });
}
