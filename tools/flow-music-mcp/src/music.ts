import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import type { Page } from "playwright-core";
import { FLOW_MUSIC_HOST_RE, FLOW_MUSIC_URL, HOME_DIR } from "./chrome.js";
import type { DownloadedTrack, DownloadFormat, MusicJobParams, MusicJobResult, TrackInfo } from "./queue.js";

const DOWNLOAD_DIR = join(HOME_DIR, "downloads");
const SYSTEM_DOWNLOADS = join(homedir(), "Downloads");

const SONG_ID_RE = /\/song\/([0-9a-fA-F-]{8,})/;
const SESSION_ID_RE = /\/session\/([0-9a-fA-F-]{8,})/;
const DURATION_RE = /^(\d{1,2}:\d{2}(?::\d{2})?)(?:\s*[•·|-]\s*(.*))?$/;

export function extractSongId(href: string | null | undefined): string | null {
  if (!href) return null;
  const m = href.match(SONG_ID_RE);
  return m ? m[1] : null;
}

export function extractSessionId(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(SESSION_ID_RE);
  return m ? m[1] : null;
}

export function parseClipRowText(text: string): {
  title: string;
  duration: string | null;
  style_summary: string | null;
} {
  const lines = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const title = lines[0] ?? "";
  let duration: string | null = null;
  let style_summary: string | null = null;
  for (let i = 1; i < lines.length; i++) {
    const m = lines[i].match(DURATION_RE);
    if (m) {
      duration = m[1];
      style_summary = m[2]?.trim() || null;
      break;
    }
  }
  return { title, duration, style_summary };
}

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/?%*:|"<>]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[._]+|[._]+$/g, "");
  return (cleaned || "track").slice(0, 80);
}

export function matchTrack<T extends { song_id: string | null; title: string }>(
  tracks: T[],
  query: string,
): T | null {
  const q = query.trim();
  if (!q) return null;
  const byId = tracks.find((t) => t.song_id && t.song_id.toLowerCase() === q.toLowerCase());
  if (byId) return byId;
  const ql = q.toLowerCase();
  const exactTitle = tracks.find((t) => t.title.trim().toLowerCase() === ql);
  if (exactTitle) return exactTitle;
  return tracks.find((t) => t.title.trim().toLowerCase().startsWith(ql)) ?? null;
}

export function composePrompt(opts: {
  prompt?: string;
  style?: string;
  lyrics?: string;
  usedStylePanel: boolean;
  usedLyricsPanel: boolean;
}): string {
  const parts: string[] = [];
  if (opts.prompt?.trim()) parts.push(opts.prompt.trim());
  if (opts.style?.trim() && !opts.usedStylePanel) {
    parts.push(`Style: ${opts.style.trim()}`);
  }
  if (opts.lyrics?.trim() && !opts.usedLyricsPanel) {
    parts.push(`Lyrics:\n${opts.lyrics.trim()}`);
  }
  return parts.join("\n\n").trim();
}

export function pickDownloadLabel(format: DownloadFormat, availableLabels: string[]): string | null {
  const find = (re: RegExp) => availableLabels.find((l) => re.test(l.trim())) ?? null;
  switch (format) {
    case "m4a":
      return find(/^m4a$/i);
    case "mp3":
      return find(/^mp3$/i);
    case "wav":
      return find(/^wav$/i);
    case "stems":
      return find(/^(as stems|stems|分轨)$/i) ?? find(/stem|分轨/i);
    case "best":
      return find(/^wav$/i) ?? find(/^mp3$/i) ?? find(/^m4a$/i);
  }
}

export interface MusicState {
  url: string;
  session_id: string | null;
  signed_in: boolean;
  account: string | null;
  model: string | null;
  track_count: number;
  note?: string;
}

export async function getMusicState(page: Page, detailed = true): Promise<MusicState> {
  const url = page.url();
  const session_id = extractSessionId(url);
  if (!FLOW_MUSIC_HOST_RE.test(url)) {
    return {
      url,
      session_id: null,
      signed_in: false,
      account: null,
      model: null,
      track_count: 0,
      note: "Browser is not on www.flowmusic.app. Run run_flow_music_mcp.sh login first.",
    };
  }

  const settingsBtn = page.locator('button[aria-label="Settings menu"]').first();
  const signed_in = (await settingsBtn.count()) > 0 && (await settingsBtn.isVisible().catch(() => false));
  const account = signed_in
    ? ((await settingsBtn.innerText().catch(() => "")).replace(/\s+/g, " ").trim() || null)
    : null;

  const track_count = await page.locator('[data-clip-row="true"]').count();
  let model: string | null = null;

  if (detailed && signed_in) {
    const producerBtn = page.locator('button[aria-label="Producer settings"]').first();
    if ((await producerBtn.count()) > 0 && (await producerBtn.isVisible().catch(() => false))) {
      try {
        await producerBtn.click();
        const dialog = page.locator('[role="dialog"]').first();
        await dialog.waitFor({ state: "visible", timeout: 4000 });
        const combo = dialog.locator('[role="combobox"]').first();
        if ((await combo.count()) > 0) {
          model = ((await combo.inputValue().catch(() => "")) || (await combo.innerText().catch(() => ""))).trim() || null;
        }
      } finally {
        const closeBtn = page.locator('[role="dialog"] button[aria-label="Close"]').first();
        if ((await closeBtn.count()) > 0 && (await closeBtn.isVisible().catch(() => false))) {
          await closeBtn.click().catch(() => undefined);
        } else {
          await page.keyboard.press("Escape").catch(() => undefined);
        }
      }
    }
  }

  return {
    url,
    session_id,
    signed_in,
    account,
    model,
    track_count,
    ...(signed_in
      ? {}
      : {
          note: "Not signed in to Google Flow Music. Run ./.agents/run_flow_music_mcp.sh login and sign in manually in the opened Chrome window.",
        }),
  };
}

export interface SessionEntry {
  session_id: string | null;
  href: string;
  label: string;
  current: boolean;
}

export async function listSessions(page: Page): Promise<{ current_url: string; sessions: SessionEntry[] }> {
  const current_url = page.url();
  const currentId = extractSessionId(current_url);
  const raw = await page.evaluate(() => {
    return [...document.querySelectorAll('a[href*="/session/"]')].map((a) => ({
      href: a.getAttribute("href") ?? "",
      label: (a.textContent ?? "").replace(/\s+/g, " ").trim(),
    }));
  });
  const seen = new Set<string>();
  const sessions: SessionEntry[] = [];
  for (const item of raw) {
    if (!item.href || seen.has(item.href)) continue;
    seen.add(item.href);
    const sid = extractSessionId(item.href);
    sessions.push({
      session_id: sid,
      href: item.href.startsWith("http") ? item.href : new URL(item.href, FLOW_MUSIC_URL).toString(),
      label: item.label || sid || item.href,
      current: Boolean(sid && currentId && sid === currentId),
    });
  }
  return { current_url, sessions };
}

export async function openSession(
  page: Page,
  opts: { session_url?: string; session_id?: string; new_session?: boolean },
): Promise<{ url: string; session_id: string | null }> {
  if (opts.new_session) {
    const newBtn = page.locator('button[data-sidechats-new-button="true"]').first();
    await newBtn.waitFor({ state: "visible", timeout: 10_000 });
    await newBtn.click();
    await page.locator('textarea[aria-label="Chat message"]').waitFor({ state: "visible", timeout: 15_000 });
    return { url: page.url(), session_id: extractSessionId(page.url()) };
  }

  let target: string | null = null;
  if (opts.session_url) {
    if (!FLOW_MUSIC_HOST_RE.test(opts.session_url)) {
      throw new Error(`Refusing to navigate outside www.flowmusic.app: ${opts.session_url}`);
    }
    target = opts.session_url;
  } else if (opts.session_id) {
    target = new URL(`/session/${encodeURIComponent(opts.session_id)}`, FLOW_MUSIC_URL).toString();
  }

  if (target && page.url() !== target) {
    await page.goto(target, { waitUntil: "domcontentloaded" });
    await page.locator('textarea[aria-label="Chat message"]').waitFor({ state: "visible", timeout: 15_000 });
  }
  return { url: page.url(), session_id: extractSessionId(page.url()) };
}

export function dedupeTracks(tracks: TrackInfo[]): TrackInfo[] {
  const seen = new Set<string>();
  const unique: TrackInfo[] = [];
  for (const track of tracks) {
    const key = track.song_id ?? track.title;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(track);
  }
  return unique;
}

export async function listTracks(page: Page): Promise<TrackInfo[]> {
  const rows = await page.evaluate(() => {
    return [...document.querySelectorAll('[data-clip-row="true"]')].map((row) => {
      const link = row.querySelector('a[href*="/song/"]');
      return {
        href: link?.getAttribute("href") ?? null,
        text: (row as HTMLElement).innerText ?? "",
      };
    });
  });
  return dedupeTracks(
    rows.map((r) => {
      const parsed = parseClipRowText(r.text);
      const fullHref = r.href ? (r.href.startsWith("http") ? r.href : new URL(r.href, FLOW_MUSIC_URL).toString()) : null;
      return {
        song_id: extractSongId(r.href),
        title: parsed.title,
        duration: parsed.duration,
        style_summary: parsed.style_summary,
        href: fullHref,
      };
    }),
  );
}

async function openComposerMenuItem(page: Page, itemPattern: RegExp): Promise<boolean> {
  const addBtn = page.locator('button[aria-label="Add audio or image"]').first();
  if ((await addBtn.count()) === 0) return false;
  await addBtn.click();
  const menuItem = page.getByRole("menuitem", { name: itemPattern }).first();
  if ((await menuItem.count()) === 0) {
    await page.keyboard.press("Escape").catch(() => undefined);
    return false;
  }
  await menuItem.click();
  return true;
}

async function dismissStaleDialogs(page: Page): Promise<void> {
  for (let i = 0; i < 3; i++) {
    const dialog = page.locator('[role="dialog"]').first();
    if ((await dialog.count()) === 0 || !(await dialog.isVisible().catch(() => false))) return;
    const btn = dialog.locator('button:has-text("OK"), button[aria-label="Close"], button[aria-label="Done"]').first();
    if ((await btn.count()) > 0 && (await btn.isVisible().catch(() => false))) {
      await btn.click().catch(() => undefined);
    } else {
      await page.keyboard.press("Escape").catch(() => undefined);
    }
    await page.waitForTimeout(300);
  }
}

async function checkUploadErrorDialog(page: Page, filePath: string): Promise<void> {
  const dialog = page.locator('[role="dialog"]').first();
  if ((await dialog.count()) === 0 || !(await dialog.isVisible().catch(() => false))) return;
  const text = (await dialog.innerText().catch(() => "")).replace(/\s+/g, " ").trim();
  const okBtn = dialog.locator('button:has-text("OK"), button[aria-label="Close"]').first();
  if ((await okBtn.count()) > 0 && (await okBtn.isVisible().catch(() => false))) {
    await okBtn.click().catch(() => undefined);
  } else {
    await page.keyboard.press("Escape").catch(() => undefined);
  }
  throw new Error(`Flow Music rejected uploaded file (${filePath}): ${text || "dialog appeared"}`);
}

async function closeEditorDialog(page: Page, dialog: ReturnType<Page["locator"]>): Promise<boolean> {
  const doneBtn = dialog.locator('button[aria-label="Done"]').first();
  if ((await doneBtn.count()) > 0 && (await doneBtn.isVisible().catch(() => false))) {
    await doneBtn.click();
    await dialog.waitFor({ state: "hidden", timeout: 4000 }).catch(() => undefined);
    return true;
  }
  const closeBtn = dialog.locator('button[aria-label="Close"]').first();
  if ((await closeBtn.count()) > 0 && (await closeBtn.isVisible().catch(() => false))) {
    await closeBtn.click();
    await dialog.waitFor({ state: "hidden", timeout: 4000 }).catch(() => undefined);
    return false;
  }
  await page.keyboard.press("Escape").catch(() => undefined);
  return false;
}

async function fillStyleDialog(page: Page, style?: string, seed?: string): Promise<boolean> {
  if (!style?.trim() && !seed?.trim()) return false;
  const opened = await openComposerMenuItem(page, /^style$/i);
  if (!opened) return false;
  const dialog = page.locator('[role="dialog"]').first();
  await dialog.waitFor({ state: "visible", timeout: 5000 });
  if (style?.trim()) {
    const box = dialog.locator('textarea[placeholder*="Describe the instruments"], textarea').first();
    await box.fill(style.trim());
  }
  if (seed?.trim()) {
    const seedInput = dialog.locator('input[aria-label="Seed"]').first();
    if ((await seedInput.count()) > 0) await seedInput.fill(seed.trim());
  }
  await page.waitForTimeout(200);
  return closeEditorDialog(page, dialog);
}

async function fillLyricsDialog(page: Page, lyrics?: string, instrumental?: boolean): Promise<boolean> {
  if (!lyrics?.trim() && instrumental === undefined) return false;
  const opened = await openComposerMenuItem(page, /^lyrics$/i);
  if (!opened) return false;
  const dialog = page.locator('[role="dialog"]').first();
  await dialog.waitFor({ state: "visible", timeout: 5000 });
  if (instrumental !== undefined) {
    const sw = dialog.locator('button[role="switch"][aria-label="Toggle instrumental mode"]').first();
    if ((await sw.count()) > 0) {
      const checked = (await sw.getAttribute("aria-checked")) === "true";
      if (checked !== instrumental) await sw.click();
    }
  }
  if (lyrics?.trim()) {
    const box = dialog.locator('textarea[placeholder*="Write your lyrics here"], textarea').first();
    await box.fill(lyrics.trim());
  }
  await page.waitForTimeout(200);
  return closeEditorDialog(page, dialog);
}

async function attachFiles(page: Page, opts: { audio_file?: string; image_file?: string }): Promise<void> {
  const waitForUpload = async (filePath: string, ms: number) => {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      await checkUploadErrorDialog(page, filePath);
      await page.waitForTimeout(500);
    }
  };
  if (opts.audio_file) {
    if (!existsSync(opts.audio_file)) {
      throw new Error(`Reference audio file not found: ${opts.audio_file}`);
    }
    const audioInput = page.locator('input[type="file"][aria-label="Upload audio file"]').first();
    await audioInput.setInputFiles(opts.audio_file);
    await waitForUpload(opts.audio_file, 15_000);
  }
  if (opts.image_file) {
    if (!existsSync(opts.image_file)) {
      throw new Error(`Reference image file not found: ${opts.image_file}`);
    }
    const imageInput = page.locator('input[type="file"][aria-label="Upload image file"]').first();
    await imageInput.setInputFiles(opts.image_file);
    await waitForUpload(opts.image_file, 5_000);
  }
}

async function latestAssistantReply(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const main = document.querySelector("main");
    if (!main) return null;
    const text = (main as HTMLElement).innerText ?? "";
    const idx = text.lastIndexOf("Producer is AI and can make mistakes.");
    const sliced = (idx >= 0 ? text.slice(0, idx) : text).trim();
    const lines = sliced
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return lines.length ? lines[lines.length - 1].slice(0, 600) : null;
  });
}

async function trackReady(page: Page, track: TrackInfo): Promise<boolean> {
  if (!track.duration || !track.title) return false;
  const moreBtn = page.getByRole("button", { name: `More options for ${track.title}`, exact: true }).first();
  if ((await moreBtn.count()) === 0) return false;
  return moreBtn.isEnabled().catch(() => false);
}

async function waitForNewTracks(
  page: Page,
  priorIds: Set<string>,
  timeoutSeconds: number,
  onProgress?: (msg: string) => void,
): Promise<TrackInfo[]> {
  const deadline = Date.now() + Math.max(30, timeoutSeconds) * 1000;
  let firstReadyAt: number | null = null;
  let readyTracks: TrackInfo[] = [];

  while (Date.now() < deadline) {
    const current = await listTracks(page);
    const fresh = current.filter((t) => {
      const key = t.song_id ?? t.title;
      return key && !priorIds.has(key);
    });
    const completed: TrackInfo[] = [];
    for (const t of fresh) {
      if (await trackReady(page, t)) completed.push(t);
    }

    if (completed.length > readyTracks.length) {
      readyTracks = completed;
      if (!firstReadyAt) firstReadyAt = Date.now();
      onProgress?.(`${readyTracks.length} track(s) ready (${readyTracks.map((t) => t.title).join(", ")})`);
    } else if (fresh.length > 0 && completed.length === 0) {
      onProgress?.(`generating ${fresh.length} track(s)...`);
    } else if (readyTracks.length === 0) {
      onProgress?.("waiting for Producer to start generation...");
    }

    // Wait briefly after the first track completes so a second contrasting take finishes too.
    if (readyTracks.length >= 2 && fresh.length === readyTracks.length) {
      break;
    }
    if (firstReadyAt && fresh.length === readyTracks.length && Date.now() - firstReadyAt >= 10_000) {
      break;
    }
    await page.waitForTimeout(2000);
  }

  if (readyTracks.length === 0) {
    throw new Error(`Timed out after ${timeoutSeconds}s waiting for new Flow Music tracks.`);
  }
  return readyTracks;
}

function snapshotDownloads(): Set<string> {
  const seen = new Set<string>();
  for (const dir of [DOWNLOAD_DIR, SYSTEM_DOWNLOADS]) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) seen.add(join(dir, f));
  }
  return seen;
}

export async function downloadTrack(
  page: Page,
  opts: { track_query: string; output_dir: string; format: DownloadFormat },
): Promise<DownloadedTrack> {
  const tracks = await listTracks(page);
  const target = matchTrack(tracks, opts.track_query);
  if (!target) {
    throw new Error(`Track not found in current session: "${opts.track_query}". Available: ${tracks.map((t) => t.title).join(", ") || "(none)"}`);
  }

  mkdirSync(DOWNLOAD_DIR, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const dl: {
    suggestedFilename: string;
    state: "idle" | "inProgress" | "completed" | "canceled";
    guid: string;
  } = { suggestedFilename: "", state: "idle", guid: "" };
  cdp.on("Browser.downloadWillBegin", (ev: { guid?: string; suggestedFilename?: string }) => {
    dl.guid = ev.guid ?? "";
    dl.suggestedFilename = ev.suggestedFilename ?? "";
    dl.state = "inProgress";
  });
  cdp.on("Browser.downloadProgress", (ev: { guid?: string; state?: string }) => {
    if (dl.guid && ev.guid && ev.guid !== dl.guid) return;
    if (ev.state === "completed") dl.state = "completed";
    else if (ev.state === "canceled") dl.state = "canceled";
  });

  try {
    await cdp.send("Browser.setDownloadBehavior", {
      behavior: "allowAndName",
      downloadPath: DOWNLOAD_DIR,
      eventsEnabled: true,
    });
    const before = snapshotDownloads();

    const moreBtn = page.getByRole("button", { name: `More options for ${target.title}`, exact: true }).first();
    await moreBtn.click();

    const downloadItem = page.getByRole("menuitem", { name: /^(download|下载)$/i }).first();
    await downloadItem.waitFor({ state: "visible", timeout: 5000 });
    await downloadItem.hover();
    await page.waitForTimeout(400);

    let subMenu = page.getByRole("menu", { name: /^(download|下载)$/i }).first();
    if (!(await subMenu.isVisible().catch(() => false))) {
      await downloadItem.click();
      subMenu = page.getByRole("menu", { name: /^(download|下载)$/i }).first();
      await subMenu.waitFor({ state: "visible", timeout: 4000 });
    }

    const items = await subMenu.getByRole("menuitem").all();
    const labels: string[] = [];
    for (const item of items) {
      labels.push((await item.innerText().catch(() => "")).replace(/\s+/g, " ").trim());
    }
    const chosenLabel = pickDownloadLabel(opts.format, labels);
    if (!chosenLabel) {
      throw new Error(`Download format "${opts.format}" unavailable. Options: ${labels.join(", ")}`);
    }

    const targetItem = subMenu.getByRole("menuitem", { name: chosenLabel, exact: true }).first();
    await targetItem.click();

    const deadline = Date.now() + 90_000;
    let landedPath: string | null = null;
    let stable: { path: string; size: number } | null = null;

    while (Date.now() < deadline) {
      await page.waitForTimeout(300);
      if (dl.state === "canceled") {
        throw new Error(`Chrome canceled the download for "${target.title}" (${chosenLabel}).`);
      }

      const candidates: string[] = [];
      for (const dir of [DOWNLOAD_DIR, SYSTEM_DOWNLOADS]) {
        if (!existsSync(dir)) continue;
        for (const f of readdirSync(dir)) {
          const full = join(dir, f);
          if (before.has(full) || f.endsWith(".crdownload") || f.startsWith(".")) continue;
          candidates.push(full);
        }
      }

      if (dl.state === "completed" && dl.guid) {
        const guided = join(DOWNLOAD_DIR, dl.guid);
        if (existsSync(guided) && statSync(guided).size > 0) {
          landedPath = guided;
          break;
        }
      }

      for (const candidate of candidates) {
        const size = statSync(candidate).size;
        if (size === 0) continue;
        if (stable && stable.path === candidate && stable.size === size) {
          landedPath = candidate;
          break;
        }
        stable = { path: candidate, size };
      }
      if (landedPath) break;
    }

    if (!landedPath) {
      throw new Error(`Timed out after 90s waiting for downloaded file for "${target.title}" (${chosenLabel}).`);
    }

    mkdirSync(opts.output_dir, { recursive: true });
    const ext =
      extname(dl.suggestedFilename) ||
      extname(landedPath) ||
      (opts.format === "stems" ? ".zip" : `.${opts.format === "best" ? "wav" : opts.format}`);
    const shortId = target.song_id ? `_${target.song_id.slice(0, 8)}` : "";
    const outPath = join(opts.output_dir, `${sanitizeFileName(target.title)}${shortId}${ext}`);
    copyFileSync(landedPath, outPath);
    if (landedPath.startsWith(DOWNLOAD_DIR)) {
      unlinkSync(landedPath);
    }
    const size_bytes = statSync(outPath).size;
    return {
      song_id: target.song_id,
      title: target.title,
      format: opts.format,
      label: chosenLabel,
      path: outPath,
      size_bytes,
    };
  } catch (err) {
    await page.keyboard.press("Escape").catch(() => undefined);
    throw err;
  } finally {
    await cdp.detach().catch(() => undefined);
  }
}

async function submitAndCollect(
  page: Page,
  params: MusicJobParams,
  priorIds: Set<string>,
  fallbackText: string,
  onProgress?: (msg: string) => void,
): Promise<MusicJobResult> {
  onProgress?.("attaching references and configuring style/lyrics...");
  await dismissStaleDialogs(page);
  await attachFiles(page, { audio_file: params.audio_file, image_file: params.image_file });
  const usedStylePanel = await fillStyleDialog(page, params.style, params.seed);
  const usedLyricsPanel = await fillLyricsDialog(page, params.lyrics, params.instrumental);

  let message = composePrompt({
    prompt: params.prompt,
    style: params.style,
    lyrics: params.lyrics,
    usedStylePanel,
    usedLyricsPanel,
  });
  if (!message) {
    message = fallbackText;
  }

  const textarea = page.locator('textarea[aria-label="Chat message"]').first();
  await textarea.waitFor({ state: "visible", timeout: 10_000 });
  await textarea.fill(message);

  const sendBtn = page.locator('button[aria-label="Send message"]').first();
  const sendDeadline = Date.now() + 25_000;
  while (Date.now() < sendDeadline) {
    if (params.audio_file || params.image_file) {
      await checkUploadErrorDialog(page, params.audio_file ?? params.image_file ?? "upload");
    }
    if ((await sendBtn.isVisible().catch(() => false)) && (await sendBtn.isEnabled().catch(() => false))) {
      break;
    }
    await page.waitForTimeout(500);
  }
  await sendBtn.click();

  onProgress?.("submitted to Flow Music Producer...");
  const tracks = await waitForNewTracks(page, priorIds, params.timeout_seconds ?? 300, onProgress);
  const reply_text = await latestAssistantReply(page);

  const files: DownloadedTrack[] = [];
  if (params.auto_download !== false) {
    const format: DownloadFormat = params.download_format ?? "best";
    for (const track of tracks) {
      onProgress?.(`downloading "${track.title}" (${format})...`);
      files.push(await downloadTrack(page, { track_query: track.song_id ?? track.title, output_dir: params.output_dir, format }));
    }
  }

  return { tracks, files, reply_text };
}

function trackKeySet(tracks: TrackInfo[]): Set<string> {
  return new Set(tracks.map((t) => t.song_id ?? t.title).filter(Boolean));
}

export async function runGenerate(
  page: Page,
  params: MusicJobParams,
  onProgress?: (msg: string) => void,
): Promise<MusicJobResult> {
  const state = await getMusicState(page, false);
  if (!state.signed_in) {
    throw new Error(state.note ?? "Not signed in to Google Flow Music.");
  }
  if (params.new_session || params.session_url || params.session_id) {
    await openSession(page, {
      new_session: params.new_session,
      session_url: params.session_url,
      session_id: params.session_id,
    });
  }
  const priorIds = trackKeySet(await listTracks(page));
  return submitAndCollect(page, params, priorIds, "Generate a track using the attached style, lyrics, and references.", onProgress);
}

export async function runRemix(
  page: Page,
  params: MusicJobParams,
  onProgress?: (msg: string) => void,
): Promise<MusicJobResult> {
  const state = await getMusicState(page, false);
  if (!state.signed_in) {
    throw new Error(state.note ?? "Not signed in to Google Flow Music.");
  }
  if (!params.track) {
    throw new Error("track is required for remix.");
  }
  if (params.session_url || params.session_id) {
    await openSession(page, { session_url: params.session_url, session_id: params.session_id });
  }
  const existing = await listTracks(page);
  const target = matchTrack(existing, params.track);
  if (!target) {
    throw new Error(`Track to remix not found: "${params.track}". Available: ${existing.map((t) => t.title).join(", ") || "(none)"}`);
  }
  const priorIds = trackKeySet(existing);
  const remixBtn = page.getByRole("button", { name: `Remix ${target.title}`, exact: true }).first();
  await remixBtn.click();
  await page.waitForTimeout(500);
  return submitAndCollect(page, params, priorIds, `Remix "${target.title}" with higher energy and updated production.`, onProgress);
}
