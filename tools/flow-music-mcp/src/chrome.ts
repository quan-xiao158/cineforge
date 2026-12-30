import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";

export const FLOW_MUSIC_URL = "https://www.flowmusic.app/";
export const FLOW_MUSIC_HOST_RE = /^https:\/\/(www\.)?flowmusic\.app(\/|$)/;

export const HOME_DIR = process.env.FLOW_MUSIC_MCP_HOME ?? join(homedir(), ".flow-music-mcp");
export const PROFILE_DIR = join(HOME_DIR, "chrome-profile");
export const CDP_PORT = Number(process.env.FLOW_MUSIC_MCP_CDP_PORT ?? 9334);
const CUSTOM_CDP_URL = process.env.FLOW_MUSIC_MCP_CDP_URL;
export const CDP_URL = CUSTOM_CDP_URL ?? `http://127.0.0.1:${CDP_PORT}`;

const CHROME_PATHS = [
  process.env.FLOW_MUSIC_MCP_CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  process.env.LOCALAPPDATA ? `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe` : undefined,
].filter((p): p is string => Boolean(p));

let browser: Browser | null = null;

async function cdpUp(): Promise<boolean> {
  try {
    const res = await fetch(`${CDP_URL}/json/version`, { signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch {
    return false;
  }
}

export function chromeExecutable(): string {
  const chromePath = CHROME_PATHS.find((p) => existsSync(p));
  if (!chromePath) {
    throw new Error("Google Chrome not found. Set FLOW_MUSIC_MCP_CHROME to the Chrome executable path.");
  }
  return chromePath;
}

async function launchChrome(startUrl = FLOW_MUSIC_URL): Promise<void> {
  const chromePath = chromeExecutable();
  mkdirSync(PROFILE_DIR, { recursive: true });
  const child = spawn(
    chromePath,
    [
      `--user-data-dir=${PROFILE_DIR}`,
      `--remote-debugging-port=${CDP_PORT}`,
      "--no-first-run",
      "--no-default-browser-check",
      startUrl,
    ],
    { detached: true, stdio: "ignore" },
  );
  child.unref();
  for (let i = 0; i < 40; i++) {
    if (await cdpUp()) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Chrome started but CDP port ${CDP_PORT} never came up.`);
}

export async function getBrowser(startUrl = FLOW_MUSIC_URL): Promise<Browser> {
  if (browser?.isConnected()) return browser;
  if (!(await cdpUp())) {
    if (CUSTOM_CDP_URL) {
      throw new Error(`Custom CDP endpoint ${CDP_URL} is unreachable.`);
    }
    await launchChrome(startUrl);
  }
  try {
    browser = await chromium.connectOverCDP(CDP_URL);
  } catch (err) {
    if (!/context management is not supported/i.test(String(err))) throw err;
    await fetch(`${CDP_URL}/json/new?${encodeURIComponent(startUrl)}`, { method: "PUT" }).catch(() => undefined);
    await new Promise((r) => setTimeout(r, 2500));
    browser = await chromium.connectOverCDP(CDP_URL);
  }
  return browser;
}

export async function getMusicPage(targetUrl?: string): Promise<Page> {
  const url = targetUrl ?? FLOW_MUSIC_URL;
  const b = await getBrowser(url);
  const context = b.contexts()[0];
  if (!context) {
    throw new Error("Chrome has no browser context; restart the Flow Music Chrome window.");
  }
  const existing = context.pages().find((p) => FLOW_MUSIC_HOST_RE.test(p.url()));
  if (existing) {
    if (targetUrl && existing.url() !== targetUrl) {
      await existing.goto(targetUrl, { waitUntil: "domcontentloaded" });
    }
    return existing;
  }
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  return page;
}
