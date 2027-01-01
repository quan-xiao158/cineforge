import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import type { Page } from "playwright-core";
import { FLOW_MUSIC_HOST_RE, FLOW_MUSIC_URL, HOME_DIR } from "./chrome.js";
import type {
  DownloadedTrack,
  DownloadFormat,
  IngredientInfo,
  IngredientKind,
  LyricSection,
  MusicJobParams,
  MusicJobResult,
  MusicModel,
  TrackInfo,
} from "./queue.js";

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

export function formatLyricsSections(sections: LyricSection[], trailingLyrics?: string): string {
  const blocks: string[] = [];
  for (const s of sections) {
    const secName = s.section.trim().replace(/^\[|\]$/g, "").trim() || "Verse";
    const cue = s.sound_cue?.replace(/[\r\n\]]+/g, " ").trim() ?? "";
    const dur = s.duration_seconds !== undefined ? Math.max(4, Math.round(s.duration_seconds)) : undefined;
    let header = secName;
    if (cue && dur !== undefined) header = `${secName} · ${cue} (${dur}s)`;
    else if (cue) header = `${secName} · ${cue}`;
    else if (dur !== undefined) header = `${secName} (${dur}s)`;
    const body = s.lyrics?.trim();
    blocks.push(body ? `[${header}]\n${body}` : `[${header}]`);
  }
  if (trailingLyrics?.trim()) blocks.push(trailingLyrics.trim());
  return blocks.join("\n\n").trim();
}

export function formatTimecode(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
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
    const isInert = await newBtn.evaluate((el) => Boolean(el.closest("[inert]"))).catch(() => true);
    if (isInert) {
      const chatToggle = page.locator("main button", { hasText: /^(对话|Chats?)$/i }).first();
      if (await chatToggle.isVisible().catch(() => false)) {
        await chatToggle.click();
        await page.waitForTimeout(400);
      }
    }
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

const INGREDIENT_TAB_PATTERNS: Record<IngredientKind, RegExp> = {
  sound: /^(声音|Sounds?)$/i,
  vocal: /^(人声|Vocals?)$/i,
  lyrics: /^(歌词|Lyrics)$/i,
};

async function ensureLibraryDrawerOpen(page: Page, tabPattern: RegExp = /^(歌曲|Songs)$/i): Promise<void> {
  const anyDrawerTab = page.locator('[role="tab"]', { hasText: /^(歌曲|Songs|素材|Ingredients)$/i }).first();
  if (!(await anyDrawerTab.isVisible().catch(() => false))) {
    const toggleBtn = page.locator("main button", { hasText: /^(库|Library)$/i }).first();
    if (await toggleBtn.isVisible().catch(() => false)) {
      await toggleBtn.click();
      await anyDrawerTab.waitFor({ state: "visible", timeout: 3000 }).catch(() => undefined);
    }
  }
  const targetTab = page.locator('[role="tab"]', { hasText: tabPattern }).first();
  if (await targetTab.isVisible().catch(() => false)) {
    const selected = (await targetTab.getAttribute("aria-selected").catch(() => null)) === "true";
    if (!selected) {
      await targetTab.click();
      await page.waitForTimeout(250);
    }
  }
}

async function selectIngredientSubTab(page: Page, kind: IngredientKind): Promise<void> {
  const btn = page.locator("button", { hasText: INGREDIENT_TAB_PATTERNS[kind] }).first();
  await btn.waitFor({ state: "visible", timeout: 5000 });
  await btn.click();
  await page.waitForTimeout(250);
}

export async function resetComposerMode(page: Page): Promise<number> {
  await dismissStaleDialogs(page);
  let cleared = 0;
  for (const sel of ['button[aria-label="Cancel remix"]', 'button[aria-label="Remove extension"]']) {
    const btn = page.locator(sel).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => undefined);
      cleared += 1;
      await page.waitForTimeout(200);
    }
  }
  const textarea = page.locator('textarea[aria-label="Chat message"]').first();
  if ((await textarea.count()) > 0) {
    const composer = textarea.locator("xpath=ancestor::div[contains(@class,'rounded-prompt')][1]");
    const chipRemoveBtns = composer.locator('button[aria-label^="Remove "], button[aria-label^="Cancel "]');
    for (let i = 0; i < 20; i++) {
      if ((await chipRemoveBtns.count()) === 0) break;
      await chipRemoveBtns.first().evaluate((el) => (el as HTMLElement).click()).catch(() => undefined);
      cleared += 1;
      await page.waitForTimeout(150);
    }
    const val = await textarea.inputValue().catch(() => "");
    if (val) {
      await textarea.fill("").catch(() => undefined);
    }
  }
  return cleared;
}

async function setReactRangeValue(page: Page, ariaLabel: string, value: number): Promise<boolean> {
  return page.evaluate(
    ({ label, val }) => {
      const slider = document.querySelector(`input[type="range"][aria-label="${label}"]`) as HTMLInputElement | null;
      if (!slider) return false;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
      if (!setter) return false;
      setter.call(slider, String(val));
      slider.dispatchEvent(new Event("input", { bubbles: true }));
      slider.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    },
    { label: ariaLabel, val: value },
  );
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
    return true;
  }
  await page.keyboard.press("Escape").catch(() => undefined);
  return false;
}

async function fillStyleDialog(
  page: Page,
  opts: {
    style?: string;
    seed?: string;
    bpm?: number | "auto";
    duration_seconds?: number | "auto";
    model?: MusicModel;
  },
): Promise<boolean> {
  const hasAny =
    Boolean(opts.style?.trim()) ||
    Boolean(opts.seed?.trim()) ||
    opts.bpm !== undefined ||
    opts.duration_seconds !== undefined ||
    opts.model !== undefined;
  if (!hasAny) return false;
  const opened = await openComposerMenuItem(page, /^style$/i);
  if (!opened) return false;
  const dialog = page.locator('[role="dialog"]').first();
  await dialog.waitFor({ state: "visible", timeout: 5000 });
  if (opts.style?.trim()) {
    const box = dialog.locator('textarea[placeholder*="Describe the instruments"], textarea').first();
    await box.fill(opts.style.trim());
  }
  if (opts.model) {
    const modelBtn = dialog.locator("button", { hasText: /^(Model|Lyria)/i }).first();
    if (await modelBtn.isVisible().catch(() => false)) {
      await modelBtn.click();
      await page.waitForTimeout(200);
      const modelRe = new RegExp(`^${opts.model.replace(".", "\\.")}$`, "i");
      const choice = page.locator('[role="dialog"] button', { hasText: modelRe }).last();
      if (await choice.isVisible().catch(() => false)) {
        await choice.click();
        await page.waitForTimeout(150);
      }
      if ((await page.locator('[role="dialog"]').count()) > 1) {
        await page.keyboard.press("Escape").catch(() => undefined);
        await page.waitForTimeout(150);
      }
    }
  }
  if (opts.bpm !== undefined) {
    const bpmBtn = dialog.locator("button", { hasText: /BPM/i }).first();
    if (await bpmBtn.isVisible().catch(() => false)) {
      await bpmBtn.click();
      await page.waitForTimeout(200);
      if (opts.bpm === "auto") {
        const autoBtn = page.locator('[role="dialog"] button', { hasText: /^Auto$/i }).last();
        if (await autoBtn.isVisible().catch(() => false)) await autoBtn.click();
      } else {
        const clamped = Math.min(200, Math.max(50, Math.round(opts.bpm)));
        await setReactRangeValue(page, "BPM", clamped);
      }
      await page.waitForTimeout(150);
      if ((await page.locator('[role="dialog"]').count()) > 1) {
        await page.keyboard.press("Escape").catch(() => undefined);
        await page.waitForTimeout(150);
      }
    }
  }
  if (opts.duration_seconds !== undefined) {
    const durBtn = dialog.locator("button", { hasText: /Duration|时长/i }).first();
    if (await durBtn.isVisible().catch(() => false)) {
      await durBtn.click();
      await page.waitForTimeout(200);
      if (opts.duration_seconds === "auto") {
        const autoBtn = page.locator('[role="dialog"] button', { hasText: /^Auto$/i }).last();
        if (await autoBtn.isVisible().catch(() => false)) await autoBtn.click();
      } else {
        const clamped = Math.min(300, Math.max(15, Math.round(opts.duration_seconds)));
        await setReactRangeValue(page, "Song length", clamped);
      }
      await page.waitForTimeout(150);
      if ((await page.locator('[role="dialog"]').count()) > 1) {
        await page.keyboard.press("Escape").catch(() => undefined);
        await page.waitForTimeout(150);
      }
    }
  }
  if (opts.seed?.trim()) {
    const seedInput = dialog.locator('input[aria-label="Seed"]').first();
    if ((await seedInput.count()) > 0) await seedInput.fill(opts.seed.trim());
  }
  await page.waitForTimeout(200);
  return closeEditorDialog(page, dialog);
}

async function fillLyricsDialog(
  page: Page,
  opts: { lyrics?: string; sections?: LyricSection[]; instrumental?: boolean },
): Promise<boolean> {
  const combinedLyrics = opts.sections?.length
    ? formatLyricsSections(opts.sections, opts.lyrics)
    : opts.lyrics?.trim();
  if (!combinedLyrics && opts.instrumental === undefined) return false;
  const opened = await openComposerMenuItem(page, /^lyrics$/i);
  if (!opened) return false;
  const dialog = page.locator('[role="dialog"]').first();
  await dialog.waitFor({ state: "visible", timeout: 5000 });
  if (opts.instrumental !== undefined) {
    const sw = dialog.locator('button[role="switch"][aria-label="Toggle instrumental mode"]').first();
    if ((await sw.count()) > 0) {
      const checked = (await sw.getAttribute("aria-checked")) === "true";
      if (checked !== opts.instrumental) await sw.click();
    }
  }
  if (combinedLyrics && opts.instrumental !== true) {
    const freeformBtn = dialog.locator("button", { hasText: /^Freeform$/i }).first();
    if (await freeformBtn.isVisible().catch(() => false)) {
      const pressed = (await freeformBtn.getAttribute("aria-pressed").catch(() => null)) === "true";
      if (!pressed) {
        await freeformBtn.click();
        await page.waitForTimeout(150);
      }
    }
    const box = dialog.locator('textarea[placeholder*="Write your lyrics here"], textarea').first();
    await box.fill(combinedLyrics);
  }
  await page.waitForTimeout(200);
  return closeEditorDialog(page, dialog);
}

export async function listIngredients(
  page: Page,
  kind: IngredientKind | "all" = "all",
): Promise<IngredientInfo[]> {
  const kinds: IngredientKind[] = kind === "all" ? ["sound", "vocal", "lyrics"] : [kind];
  const results: IngredientInfo[] = [];
  await ensureLibraryDrawerOpen(page, /^(素材|Ingredients)$/i);
  try {
    for (const k of kinds) {
      await selectIngredientSubTab(page, k);
      const labels = await page.evaluate(() => {
        return [...document.querySelectorAll('button[aria-label^="Add "][aria-label$=" to prompt"]')].map(
          (b) => b.getAttribute("aria-label") ?? "",
        );
      });
      for (const lbl of labels) {
        const m = lbl.match(/^Add (.+) to prompt$/i);
        if (m) results.push({ kind: k, name: m[1].trim() });
      }
    }
  } finally {
    await ensureLibraryDrawerOpen(page, /^(歌曲|Songs)$/i).catch(() => undefined);
  }
  return results;
}

async function clickSidepanelAction(btn: ReturnType<Page["locator"]>): Promise<void> {
  await btn.waitFor({ state: "attached", timeout: 5000 });
  await btn.scrollIntoViewIfNeeded().catch(() => undefined);
  try {
    await btn.click({ timeout: 3000 });
  } catch {
    await btn.evaluate((el) => {
      const h = el as HTMLElement;
      h.focus();
      h.click();
    });
    const expanded = await btn.getAttribute("aria-expanded").catch(() => null);
    if (expanded === "false") {
      await btn.press("Enter").catch(() => undefined);
    }
  }
}

async function attachIngredients(page: Page, names?: string[]): Promise<string[]> {
  if (!names?.length) return [];
  const attached: string[] = [];
  await ensureLibraryDrawerOpen(page, /^(素材|Ingredients)$/i);
  try {
    const catalog: { kind: IngredientKind; name: string }[] = [];
    for (const k of ["vocal", "sound", "lyrics"] as IngredientKind[]) {
      await selectIngredientSubTab(page, k);
      const labels = await page.evaluate(() => {
        return [...document.querySelectorAll('button[aria-label^="Add "][aria-label$=" to prompt"]')].map(
          (b) => b.getAttribute("aria-label") ?? "",
        );
      });
      for (const lbl of labels) {
        const m = lbl.match(/^Add (.+) to prompt$/i);
        if (m) catalog.push({ kind: k, name: m[1].trim() });
      }
    }

    for (const query of names) {
      const ql = query.trim().toLowerCase();
      if (!ql) continue;
      const hit =
        catalog.find((c) => c.name.toLowerCase() === ql) ??
        catalog.find((c) => c.name.toLowerCase().startsWith(ql));
      if (!hit) {
        const avail = catalog.map((c) => `${c.kind}:${c.name}`).join(", ") || "(none)";
        throw new Error(`Ingredient not found: "${query}". Available: ${avail}`);
      }
      await selectIngredientSubTab(page, hit.kind);
      const btn = page.getByRole("button", { name: `Add ${hit.name} to prompt`, exact: true }).first();
      await clickSidepanelAction(btn);
      await page.waitForTimeout(200);
      attached.push(hit.name);
    }
  } finally {
    await ensureLibraryDrawerOpen(page, /^(歌曲|Songs)$/i).catch(() => undefined);
  }
  return attached;
}

async function moveTrimHandle(
  page: Page,
  slider: ReturnType<Page["locator"]>,
  targetSeconds: number,
): Promise<number> {
  const valMax = Number((await slider.getAttribute("aria-valuemax")) ?? 0);
  if (valMax <= 0) return Number((await slider.getAttribute("aria-valuenow")) ?? 0);
  const clamped = Math.min(valMax, Math.max(0, targetSeconds));
  const geom = await slider.evaluate((el) => {
    const sr = el.getBoundingClientRect();
    const pr = el.parentElement?.getBoundingClientRect() ?? sr;
    return {
      startX: sr.x + sr.width / 2,
      startY: sr.y + sr.height / 2,
      trackLeft: pr.x + 14,
      trackWidth: Math.max(1, pr.width - 28),
    };
  });
  const targetX = geom.trackLeft + (clamped / valMax) * geom.trackWidth;
  await page.mouse.move(geom.startX, geom.startY);
  await page.mouse.down();
  await page.mouse.move(targetX, geom.startY, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  return Number((await slider.getAttribute("aria-valuenow")) ?? clamped);
}

export async function trimAudioItem(
  page: Page,
  opts: {
    target_type: "track" | "ingredient";
    target: string;
    ingredient_kind?: "sound" | "vocal";
    start_seconds?: number;
    end_seconds?: number;
  },
): Promise<{ target: string; start_seconds: number; end_seconds: number }> {
  let resolvedName = opts.target;
  if (opts.target_type === "track") {
    await ensureLibraryDrawerOpen(page, /^(歌曲|Songs)$/i);
    const tracks = await listTracks(page);
    const target = matchTrack(tracks, opts.target);
    if (!target) {
      throw new Error(`Track not found for trim: "${opts.target}". Available: ${tracks.map((t) => t.title).join(", ") || "(none)"}`);
    }
    resolvedName = target.title;
    const moreBtn = page.getByRole("button", { name: `More options for ${target.title}`, exact: true }).first();
    await clickSidepanelAction(moreBtn);
    const trimItem = page.getByRole("menuitem", { name: /^(Trim|裁剪)$/i }).first();
    await trimItem.waitFor({ state: "visible", timeout: 5000 });
    await trimItem.click();
  } else {
    const kind = opts.ingredient_kind ?? "vocal";
    await ensureLibraryDrawerOpen(page, /^(素材|Ingredients)$/i);
    await selectIngredientSubTab(page, kind);
    const trimButtons = await page.evaluate(() =>
      [...document.querySelectorAll('button[aria-label^="Trim "]')].map((b) => b.getAttribute("aria-label") ?? ""),
    );
    const names = trimButtons
      .map((l) => l.match(/^Trim (.+)$/)?.[1]?.trim() ?? "")
      .filter(Boolean);
    const ql = opts.target.trim().toLowerCase();
    const hit = names.find((n) => n.toLowerCase() === ql) ?? names.find((n) => n.toLowerCase().startsWith(ql));
    if (!hit) {
      throw new Error(`Ingredient not found for trim (${kind}): "${opts.target}". Available: ${names.join(", ") || "(none)"}`);
    }
    resolvedName = hit;
    await clickSidepanelAction(page.getByRole("button", { name: `Trim ${hit}`, exact: true }).first());
  }

  const dialog = page.locator('[role="dialog"]').first();
  await dialog.waitFor({ state: "visible", timeout: 5000 });
  const startSlider = dialog.locator('[role="slider"][aria-label="Trim start"]').first();
  const endSlider = dialog.locator('[role="slider"][aria-label="Trim end"]').first();
  await startSlider.waitFor({ state: "visible", timeout: 5000 });

  let actualStart = Number((await startSlider.getAttribute("aria-valuenow")) ?? 0);
  let actualEnd = Number((await endSlider.getAttribute("aria-valuenow")) ?? 0);
  if (opts.start_seconds !== undefined) {
    actualStart = await moveTrimHandle(page, startSlider, opts.start_seconds);
  }
  if (opts.end_seconds !== undefined) {
    actualEnd = await moveTrimHandle(page, endSlider, opts.end_seconds);
  }
  await dialog.locator('button[aria-label="Save trim"]').first().click();
  await dialog.waitFor({ state: "hidden", timeout: 10_000 }).catch(() => undefined);
  if (opts.target_type === "ingredient") {
    await ensureLibraryDrawerOpen(page, /^(歌曲|Songs)$/i).catch(() => undefined);
  }
  return { target: resolvedName, start_seconds: actualStart, end_seconds: actualEnd };
}

export async function saveIngredient(
  page: Page,
  opts: {
    kind: IngredientKind;
    track?: string;
    sample_file?: string;
    trim_start_seconds?: number;
    trim_end_seconds?: number;
  },
): Promise<{ saved: string; kind: IngredientKind; ingredients: IngredientInfo[] }> {
  if (Boolean(opts.track) === Boolean(opts.sample_file)) {
    throw new Error("Provide exactly one of track or sample_file.");
  }
  let targetName = "";
  if (opts.track) {
    await ensureLibraryDrawerOpen(page, /^(歌曲|Songs)$/i);
    const tracks = await listTracks(page);
    const target = matchTrack(tracks, opts.track);
    if (!target) {
      throw new Error(`Track not found: "${opts.track}". Available: ${tracks.map((t) => t.title).join(", ") || "(none)"}`);
    }
    targetName = target.title;
    const moreBtn = page.getByRole("button", { name: `More options for ${target.title}`, exact: true }).first();
    await clickSidepanelAction(moreBtn);
    const saveItem = page.getByRole("menuitem", { name: /Save as ingredient/i }).first();
    await saveItem.waitFor({ state: "visible", timeout: 5000 });
    await saveItem.click();
    const kindRe =
      opts.kind === "sound" ? /^Sound$/i : opts.kind === "vocal" ? /^Vocal$/i : /^Lyrics$/i;
    const subItem = page.getByRole("menuitem", { name: kindRe }).first();
    await subItem.waitFor({ state: "visible", timeout: 4000 });
    await subItem.click();
    await page.waitForTimeout(500);
  } else if (opts.sample_file) {
    if (opts.kind === "lyrics") {
      throw new Error('sample_file only supports kind "sound" or "vocal".');
    }
    if (!existsSync(opts.sample_file)) {
      throw new Error(`Sample audio file not found: ${opts.sample_file}`);
    }
    await ensureLibraryDrawerOpen(page, /^(素材|Ingredients)$/i);
    await selectIngredientSubTab(page, opts.kind);
    const input = page.locator('input[type="file"][aria-label="Upload a sample"]').first();
    await input.setInputFiles(opts.sample_file);
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      await checkUploadErrorDialog(page, opts.sample_file);
      await page.waitForTimeout(500);
    }
    targetName = opts.sample_file.split("/").pop()?.replace(/\.[^.]+$/, "") ?? "sample";
    await ensureLibraryDrawerOpen(page, /^(歌曲|Songs)$/i).catch(() => undefined);
  }

  if ((opts.trim_start_seconds !== undefined || opts.trim_end_seconds !== undefined) && opts.kind !== "lyrics") {
    await trimAudioItem(page, {
      target_type: "ingredient",
      target: targetName,
      ingredient_kind: opts.kind,
      start_seconds: opts.trim_start_seconds,
      end_seconds: opts.trim_end_seconds,
    });
  }

  const ingredients = await listIngredients(page, opts.kind);
  return { saved: targetName, kind: opts.kind, ingredients };
}

export async function splitTrackStems(
  page: Page,
  opts: { track: string; download?: boolean; output_dir?: string },
): Promise<{ song_id: string | null; title: string; triggered: boolean; file?: DownloadedTrack }> {
  await ensureLibraryDrawerOpen(page, /^(歌曲|Songs)$/i);
  const tracks = await listTracks(page);
  const target = matchTrack(tracks, opts.track);
  if (!target) {
    throw new Error(`Track not found: "${opts.track}". Available: ${tracks.map((t) => t.title).join(", ") || "(none)"}`);
  }
  const moreBtn = page.getByRole("button", { name: `More options for ${target.title}`, exact: true }).first();
  await clickSidepanelAction(moreBtn);
  const splitItem = page.getByRole("menuitem", { name: /Split stems/i }).first();
  await splitItem.waitFor({ state: "visible", timeout: 5000 });
  await splitItem.click();
  await page.waitForTimeout(2000);
  if (opts.download && opts.output_dir) {
    const file = await downloadTrack(page, {
      track_query: target.song_id ?? target.title,
      output_dir: opts.output_dir,
      format: "stems",
    });
    return { song_id: target.song_id, title: target.title, triggered: true, file };
  }
  return { song_id: target.song_id, title: target.title, triggered: true };
}

export async function configureProducer(
  page: Page,
  opts: { model?: MusicModel; instructions?: string },
): Promise<{ model: string | null; instructions: string }> {
  await dismissStaleDialogs(page);
  const producerBtn = page.locator('button[aria-label="Producer settings"]').first();
  await producerBtn.waitFor({ state: "visible", timeout: 5000 });
  await producerBtn.click();
  const dialog = page.locator('[role="dialog"]').first();
  await dialog.waitFor({ state: "visible", timeout: 5000 });

  let model: string | null = null;
  let instructions = "";
  try {
    const combo = dialog.locator('[role="combobox"]').first();
    if ((await combo.count()) > 0) {
      model = ((await combo.inputValue().catch(() => "")) || (await combo.innerText().catch(() => ""))).trim() || null;
      if (opts.model && model?.toLowerCase() !== opts.model.toLowerCase()) {
        await combo.click();
        await page.waitForTimeout(200);
        const opt = page.locator('[role="option"]', { hasText: new RegExp(`^${opts.model.replace(".", "\\.")}$`, "i") }).first();
        if (await opt.isVisible().catch(() => false)) {
          await opt.click();
          await page.waitForTimeout(250);
          model = opts.model;
        } else {
          await page.keyboard.press("Escape").catch(() => undefined);
        }
      }
    }

    const instrBtn = dialog.locator("button", { hasText: /^Instructions$/i }).first();
    if (await instrBtn.isVisible().catch(() => false)) {
      await instrBtn.click();
      await page.waitForTimeout(300);
      const area = dialog.locator("textarea").first();
      if (await area.isVisible().catch(() => false)) {
        if (opts.instructions !== undefined) {
          instructions = opts.instructions.slice(0, 10_000);
          await area.fill(instructions);
          const saveBtn = dialog.locator('button[aria-label="Save custom instructions"]').first();
          if (await saveBtn.isVisible().catch(() => false)) {
            await saveBtn.click();
            await page.waitForTimeout(400);
          }
        } else {
          instructions = await area.inputValue();
        }
      }
    }
  } finally {
    const closeBtn = page
      .locator('[role="dialog"] button[aria-label="Close dialog"], [role="dialog"] button[aria-label="Close"]')
      .first();
    if ((await closeBtn.count()) > 0 && (await closeBtn.isVisible().catch(() => false))) {
      await closeBtn.click().catch(() => undefined);
    } else {
      await page.keyboard.press("Escape").catch(() => undefined);
    }
    await dialog.waitFor({ state: "hidden", timeout: 4000 }).catch(() => undefined);
  }
  return { model, instructions };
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
  await ensureLibraryDrawerOpen(page, /^(歌曲|Songs)$/i);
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
  await ensureLibraryDrawerOpen(page, /^(歌曲|Songs)$/i);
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
    await clickSidepanelAction(moreBtn);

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
  overridePrompt?: string,
): Promise<MusicJobResult> {
  onProgress?.("attaching references and configuring style/lyrics...");
  await dismissStaleDialogs(page);
  await attachIngredients(page, params.ingredients);
  await attachFiles(page, { audio_file: params.audio_file, image_file: params.image_file });
  const usedStylePanel = await fillStyleDialog(page, {
    style: params.style,
    seed: params.seed,
    bpm: params.bpm,
    duration_seconds: params.duration_seconds,
    model: params.model,
  });
  const usedLyricsPanel = await fillLyricsDialog(page, {
    lyrics: params.lyrics,
    sections: params.sections,
    instrumental: params.instrumental,
  });

  const combinedLyricsText = params.sections?.length
    ? formatLyricsSections(params.sections, params.lyrics)
    : params.lyrics;

  let message = composePrompt({
    prompt: overridePrompt ?? params.prompt,
    style: params.style,
    lyrics: combinedLyricsText,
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

async function openTrackInEditor(page: Page, trackQuery: string): Promise<{ target: TrackInfo; returnUrl: string }> {
  const returnUrl = page.url();
  await ensureLibraryDrawerOpen(page, /^(歌曲|Songs)$/i);
  const existing = await listTracks(page);
  const target = matchTrack(existing, trackQuery);
  if (!target) {
    throw new Error(`Track not found for editor: "${trackQuery}". Available: ${existing.map((t) => t.title).join(", ") || "(none)"}`);
  }
  const moreBtn = page.getByRole("button", { name: `More options for ${target.title}`, exact: true }).first();
  await clickSidepanelAction(moreBtn);
  const editorItem = page.getByRole("menuitem", { name: /Open in editor/i }).first();
  await editorItem.waitFor({ state: "visible", timeout: 5000 });
  await editorItem.click();
  const backBtn = page.locator('button[aria-label="Back to chat"], button:has-text("Extend")').first();
  await backBtn.waitFor({ state: "visible", timeout: 8000 });
  const gotIt = page.locator('[role="dialog"] button', { hasText: /^Got it$/i }).first();
  if (await gotIt.isVisible().catch(() => false)) {
    await gotIt.click().catch(() => undefined);
    await page.waitForTimeout(250);
  }
  return { target, returnUrl };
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
  await resetComposerMode(page);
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
  await resetComposerMode(page);
  await ensureLibraryDrawerOpen(page, /^(歌曲|Songs)$/i);
  const existing = await listTracks(page);
  const target = matchTrack(existing, params.track);
  if (!target) {
    throw new Error(`Track to remix not found: "${params.track}". Available: ${existing.map((t) => t.title).join(", ") || "(none)"}`);
  }
  const priorIds = trackKeySet(existing);
  const remixBtn = page.getByRole("button", { name: `Remix ${target.title}`, exact: true }).first();
  if (await remixBtn.isVisible().catch(() => false)) {
    await clickSidepanelAction(remixBtn);
  } else {
    const moreBtn = page.getByRole("button", { name: `More options for ${target.title}`, exact: true }).first();
    await clickSidepanelAction(moreBtn);
    const remixMenu = page.getByRole("menuitem", { name: /^Remix$/i }).first();
    await remixMenu.waitFor({ state: "visible", timeout: 5000 });
    await remixMenu.click();
  }
  await page.waitForTimeout(500);
  return submitAndCollect(page, params, priorIds, `Remix "${target.title}" with higher energy and updated production.`, onProgress);
}

export async function runExtend(
  page: Page,
  params: MusicJobParams,
  onProgress?: (msg: string) => void,
): Promise<MusicJobResult> {
  const state = await getMusicState(page, false);
  if (!state.signed_in) {
    throw new Error(state.note ?? "Not signed in to Google Flow Music.");
  }
  if (!params.track) {
    throw new Error("track is required for extend.");
  }
  if (params.session_url || params.session_id) {
    await openSession(page, { session_url: params.session_url, session_id: params.session_id });
  }
  await resetComposerMode(page);
  const priorIds = trackKeySet(await listTracks(page));
  await openTrackInEditor(page, params.track);
  try {
    const extendBtn = page.locator("button", { hasText: /^Extend$/i }).first();
    await extendBtn.waitFor({ state: "visible", timeout: 5000 });
    await extendBtn.click();
    await page.waitForTimeout(300);

    if (params.extend_seconds !== undefined) {
      const desired = Math.min(120, Math.max(15, Math.round(params.extend_seconds / 15) * 15));
      const steps = Math.round((desired - 30) / 15);
      const stepBtn = page
        .locator(steps > 0 ? 'button[aria-label="Extend 15 seconds more"]' : 'button[aria-label="Extend 15 seconds less"]')
        .first();
      for (let i = 0; i < Math.abs(steps); i++) {
        if (await stepBtn.isEnabled().catch(() => false)) {
          await stepBtn.click();
          await page.waitForTimeout(100);
        }
      }
    }

    return await submitAndCollect(
      page,
      params,
      priorIds,
      "Extend seamlessly maintaining tempo, mix, and energy.",
      onProgress,
    );
  } finally {
    const backBtn = page.locator('button[aria-label="Back to chat"]').first();
    if (await backBtn.isVisible().catch(() => false)) {
      await backBtn.click().catch(() => undefined);
    }
  }
}

export async function runEdit(
  page: Page,
  params: MusicJobParams,
  onProgress?: (msg: string) => void,
): Promise<MusicJobResult> {
  const state = await getMusicState(page, false);
  if (!state.signed_in) {
    throw new Error(state.note ?? "Not signed in to Google Flow Music.");
  }
  if (!params.track) {
    throw new Error("track is required for edit.");
  }
  if (params.session_url || params.session_id) {
    await openSession(page, { session_url: params.session_url, session_id: params.session_id });
  }
  await resetComposerMode(page);
  const priorIds = trackKeySet(await listTracks(page));
  await openTrackInEditor(page, params.track);
  try {
    let promptText = params.prompt?.trim() ?? "";
    if (params.start_seconds !== undefined || params.end_seconds !== undefined) {
      const startLabel = formatTimecode(params.start_seconds ?? 0);
      const endLabel = params.end_seconds !== undefined ? formatTimecode(params.end_seconds) : "end";
      const prefix = `[Target window: ${startLabel}–${endLabel}]`;
      promptText = promptText ? `${prefix} ${promptText}` : prefix;
    }

    if (params.add_waveform_comment && params.prompt?.trim()) {
      if (params.start_seconds !== undefined) {
        const playhead = page.locator('[role="slider"][aria-label="Playhead"]').first();
        if (await playhead.isVisible().catch(() => false)) {
          await moveTrimHandle(page, playhead, params.start_seconds).catch(() => undefined);
        }
      }
      const addCommentBtn = page.locator("button", { hasText: /^Add comment$/i }).first();
      if (await addCommentBtn.isVisible().catch(() => false)) {
        await addCommentBtn.click();
        await page.waitForTimeout(300);
        const commentInput = page.locator('input[aria-label^="What should change in part"]').first();
        if (await commentInput.isVisible().catch(() => false)) {
          await commentInput.fill(params.prompt.trim().slice(0, 240));
          const addToPromptBtn = page.locator("button", { hasText: /^Add to prompt$/i }).first();
          if (await addToPromptBtn.isVisible().catch(() => false)) {
            await addToPromptBtn.click();
            await page.waitForTimeout(250);
          }
        }
      }
    }

    return await submitAndCollect(
      page,
      params,
      priorIds,
      "Edit the selected section while preserving the rest of the track.",
      onProgress,
      promptText || undefined,
    );
  } finally {
    const backBtn = page.locator('button[aria-label="Back to chat"]').first();
    if (await backBtn.isVisible().catch(() => false)) {
      await backBtn.click().catch(() => undefined);
    }
  }
}
