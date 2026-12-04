import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const UI_PAGES = ["profiles", "ai-setup", "claude-app", "demos", "site", "demo", "axl", "partner", "pricing", "monitoring", "data"] as const;
export type UiPage = (typeof UI_PAGES)[number];

/** Cursor's internal build is called Grok Build; it shares Cursor's bundle id and its CLI. */
const MAC_APPS: Array<[app: string, cli: string]> = [["Grok Build", "grok-build"], ["Cursor", "cursor"]];

/**
 * Opens a folder in the Cursor editor. On macOS through the app's own CLI (`<cli> editor <dir>`):
 * `open -a` hands the folder to the app's Agents window instead of an editor window.
 */
export async function openInCursor(dir: string): Promise<boolean> {
  if ((process.env.GCTK_BROWSER ?? "").toLowerCase() === "none") return false;
  const tries: Array<[string, string[]]> = [];
  if (process.platform === "darwin") {
    for (const [app, cli] of MAC_APPS)
      for (const root of ["/Applications", path.join(os.homedir(), "Applications")]) {
        const bin = path.join(root, `${app}.app`, "Contents", "Resources", "app", "bin", cli);
        if (fs.existsSync(bin)) tries.push([bin, ["editor", dir]]);
      }
    for (const [app] of MAC_APPS) tries.push(["open", ["-a", app, dir]]);
  } else tries.push(["cursor", [dir]], ["grok-build", [dir]]);
  for (const [cmd, args] of tries) if (await run(cmd, args)) return true;
  return false;
}

function run(cmd: string, args: string[]): Promise<boolean> {
  // Without VSCODE_IPC_HOOK_CLI: a UI started from an editor terminal would otherwise use that window's remote CLI.
  const { VSCODE_IPC_HOOK_CLI: _, ...env } = process.env;
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: "ignore", detached: true, env, shell: process.platform === "win32" });
    child.on("error", () => resolve(false));
    child.on("exit", (code) => resolve(code === 0));
  });
}

/**
 * Opens the URL in the user's default browser. Returns false when no browser can be
 * opened (headless machine, or GCTK_BROWSER=none for tests).
 */
export function openBrowser(url: string): Promise<boolean> {
  if ((process.env.GCTK_BROWSER ?? "").toLowerCase() === "none") return Promise.resolve(false);
  const [cmd, args] =
    process.platform === "darwin"
      ? ["open", [url]]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", url]]
        : ["xdg-open", [url]];
  return new Promise((resolve) => {
    const child = spawn(cmd as string, args as string[], { stdio: "ignore", detached: true });
    child.on("error", () => resolve(false));
    child.on("spawn", () => {
      child.unref();
      resolve(true);
    });
  });
}
