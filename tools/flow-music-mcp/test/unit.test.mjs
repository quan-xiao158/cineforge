import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

process.env.FLOW_MUSIC_MCP_PAUSE_MIN_S = "0";
process.env.FLOW_MUSIC_MCP_PAUSE_MAX_S = "0";

const {
  composePrompt,
  dedupeTracks,
  extractSessionId,
  extractSongId,
  formatLyricsSections,
  formatTimecode,
  matchTrack,
  parseClipRowText,
  pickDownloadLabel,
  sanitizeFileName,
} = await import("../dist/music.js");
const { MusicJobQueue } = await import("../dist/queue.js");

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST_INDEX = join(__dirname, "..", "dist", "index.js");

test("extractSongId and extractSessionId parse UUID paths", () => {
  assert.equal(
    extractSongId("/song/f5edb02d-af9a-4693-ba1c-2cbe488e94cf"),
    "f5edb02d-af9a-4693-ba1c-2cbe488e94cf",
  );
  assert.equal(
    extractSongId("https://www.flowmusic.app/song/7f8e61fd-453c-4dc1-ac5d-ea30fabddc6e"),
    "7f8e61fd-453c-4dc1-ac5d-ea30fabddc6e",
  );
  assert.equal(extractSongId("/explore"), null);
  assert.equal(
    extractSessionId("https://www.flowmusic.app/session/e110e401-7d88-423d-a7c1-f1361a5154f8"),
    "e110e401-7d88-423d-a7c1-f1361a5154f8",
  );
  assert.equal(extractSessionId("https://www.flowmusic.app/"), null);
});

test("parseClipRowText extracts title, duration, and style summary", () => {
  const parsed = parseClipRowText("Guochao Cypher\n\n3:35 • Explosive Guochao trap");
  assert.deepEqual(parsed, {
    title: "Guochao Cypher",
    duration: "3:35",
    style_summary: "Explosive Guochao trap",
  });
  const pending = parseClipRowText("Xi You Cypher\n\nGenerating...");
  assert.deepEqual(pending, {
    title: "Xi You Cypher",
    duration: null,
    style_summary: null,
  });
});

test("sanitizeFileName removes unsafe characters and collapses spaces", () => {
  assert.equal(sanitizeFileName("  Xi You: Cypher / V2*?  "), "Xi_You_Cypher_V2");
  assert.equal(sanitizeFileName("西游记 吐槽 Rap!"), "西游记_吐槽_Rap!");
  assert.equal(sanitizeFileName("..."), "track");
});

test("dedupeTracks preserves first occurrence order by song_id or title", () => {
  const input = [
    { song_id: "id-1", title: "A", duration: "1:00", style_summary: "x", href: null },
    { song_id: "id-2", title: "B", duration: "2:00", style_summary: "y", href: null },
    { song_id: "id-1", title: "A", duration: "1:00", style_summary: "x", href: null },
    { song_id: null, title: "C", duration: null, style_summary: null, href: null },
    { song_id: null, title: "C", duration: null, style_summary: null, href: null },
  ];
  assert.deepEqual(
    dedupeTracks(input).map((t) => t.title),
    ["A", "B", "C"],
  );
});

test("matchTrack prioritizes song_id, then exact title, then prefix", () => {
  const tracks = [
    { song_id: "f5edb02d-af9a-4693-ba1c-2cbe488e94cf", title: "Guochao Cypher" },
    { song_id: "7f8e61fd-453c-4dc1-ac5d-ea30fabddc6e", title: "Guochao Cypher Remix" },
  ];
  assert.equal(matchTrack(tracks, "7f8e61fd-453c-4dc1-ac5d-ea30fabddc6e"), tracks[1]);
  assert.equal(matchTrack(tracks, "guochao cypher"), tracks[0]);
  assert.equal(matchTrack(tracks, "guochao cypher r"), tracks[1]);
  assert.equal(matchTrack(tracks, "missing"), null);
});

test("composePrompt omits fields already placed in dedicated dialogs", () => {
  assert.equal(
    composePrompt({
      prompt: "Go wild",
      style: "150 BPM Trap",
      lyrics: "[Verse]\nYo",
      usedStylePanel: true,
      usedLyricsPanel: true,
    }),
    "Go wild",
  );
  assert.equal(
    composePrompt({
      prompt: "Go wild",
      style: "150 BPM Trap",
      lyrics: "[Verse]\nYo",
      usedStylePanel: false,
      usedLyricsPanel: false,
    }),
    "Go wild\n\nStyle: 150 BPM Trap\n\nLyrics:\n[Verse]\nYo",
  );
});

test("pickDownloadLabel resolves exact formats and best preference", () => {
  const opts = ["M4A", "MP3", "WAV", "As stems"];
  assert.equal(pickDownloadLabel("best", opts), "WAV");
  assert.equal(pickDownloadLabel("best", ["M4A", "MP3"]), "MP3");
  assert.equal(pickDownloadLabel("best", ["M4A"]), "M4A");
  assert.equal(pickDownloadLabel("stems", opts), "As stems");
  assert.equal(pickDownloadLabel("stems", ["M4A", "分轨"]), "分轨");
  assert.equal(pickDownloadLabel("wav", ["M4A", "MP3"]), null);
});

test("formatLyricsSections builds native Flow Music section syntax", () => {
  const out = formatLyricsSections(
    [
      {
        section: "[Verse 1]",
        sound_cue: "sharp high-pitched male battle rap,\nsuona horn",
        duration_seconds: 48,
        lyrics: "第一句\n第二句",
      },
      {
        section: "Chorus",
        sound_cue: "crowd chant",
        lyrics: "第三句",
      },
      {
        section: "Drop",
        duration_seconds: 12,
      },
      {
        section: "Bridge",
      },
    ],
    "收尾一句",
  );
  assert.equal(
    out,
    [
      "[Verse 1 · sharp high-pitched male battle rap, suona horn (48s)]\n第一句\n第二句",
      "[Chorus · crowd chant]\n第三句",
      "[Drop (12s)]",
      "[Bridge]",
      "收尾一句",
    ].join("\n\n"),
  );
});

test("formatTimecode converts seconds to M:SS", () => {
  assert.equal(formatTimecode(0), "0:00");
  assert.equal(formatTimecode(50), "0:50");
  assert.equal(formatTimecode(114.6), "1:55");
  assert.equal(formatTimecode(-3), "0:00");
});

test("MusicJobQueue runs generate, remix, extend, and edit serially and cancels queued jobs", async () => {
  const order = [];
  let releaseFirst;
  const gate = new Promise((resolve) => {
    releaseFirst = resolve;
  });

  const queue = new MusicJobQueue(async (job) => {
    order.push(`start:${job.kind}:${job.id}`);
    if (job.params.prompt === "first") await gate;
    if (job.params.prompt === "fail") throw new Error("boom");
    order.push(`end:${job.kind}:${job.id}`);
    return { tracks: [], files: [], reply_text: "ok" };
  });

  const j1 = queue.add("generate", { prompt: "first", output_dir: "/tmp/a" });
  const j2 = queue.add("generate", { prompt: "cancel-me", output_dir: "/tmp/b" });
  const j3 = queue.add("remix", { prompt: "fail", track: "t1", output_dir: "/tmp/c" });
  const j4 = queue.add("extend", { prompt: "ext", track: "t1", extend_seconds: 45, output_dir: "/tmp/d" });
  const j5 = queue.add("edit", { prompt: "fix", track: "t1", start_seconds: 10, end_seconds: 20, output_dir: "/tmp/e" });

  assert.equal(queue.cancel(j2.id)?.status, "cancelled");
  releaseFirst();

  for (let i = 0; i < 60; i++) {
    if (
      ["done", "failed", "cancelled"].includes(queue.get(j1.id).status) &&
      queue.get(j3.id).status === "failed" &&
      queue.get(j4.id).status === "done" &&
      queue.get(j5.id).status === "done"
    ) {
      break;
    }
    await new Promise((r) => setTimeout(r, 25));
  }

  assert.equal(queue.get(j1.id)?.status, "done");
  assert.equal(queue.get(j2.id)?.status, "cancelled");
  assert.equal(queue.get(j3.id)?.status, "failed");
  assert.equal(queue.get(j3.id)?.error, "boom");
  assert.equal(queue.get(j4.id)?.status, "done");
  assert.equal(queue.get(j5.id)?.status, "done");
  assert.deepEqual(order, [
    `start:generate:${j1.id}`,
    `end:generate:${j1.id}`,
    `start:remix:${j3.id}`,
    `start:extend:${j4.id}`,
    `end:extend:${j4.id}`,
    `start:edit:${j5.id}`,
    `end:edit:${j5.id}`,
  ]);
});

test("stdio MCP server initializes and exposes all 16 flow_music_* tools and studio params", async () => {
  const child = spawn(process.execPath, [DIST_INDEX], {
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  const pending = new Map();

  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString("utf8");
  });
  child.stdout.on("data", (chunk) => {
    stdout += chunk.toString("utf8");
    const lines = stdout.split(/\r?\n/);
    stdout = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const msg = JSON.parse(line);
      const waiter = pending.get(msg.id);
      if (waiter) {
        pending.delete(msg.id);
        waiter(msg);
      }
    }
  });

  const send = (obj) => {
    child.stdin.write(JSON.stringify(obj) + "\n");
  };
  const request = (id, method, params) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`MCP timeout for ${method}. stderr=${stderr}`)), 10_000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      send({ jsonrpc: "2.0", id, method, params });
    });

  try {
    const init = await request(1, "initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "unit-test", version: "0.1.0" },
    });
    assert.equal(init.result?.serverInfo?.name, "flow-music-mcp");

    send({ jsonrpc: "2.0", method: "notifications/initialized" });

    const listed = await request(2, "tools/list", {});
    const tools = listed.result?.tools ?? [];
    const names = tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      "flow_music_cancel",
      "flow_music_download",
      "flow_music_edit",
      "flow_music_extend",
      "flow_music_generate",
      "flow_music_ingredients",
      "flow_music_open_session",
      "flow_music_producer_settings",
      "flow_music_remix",
      "flow_music_save_ingredient",
      "flow_music_sessions",
      "flow_music_split_stems",
      "flow_music_status",
      "flow_music_tracks",
      "flow_music_trim",
      "flow_music_wait",
    ]);
    const genTool = tools.find((t) => t.name === "flow_music_generate");
    const genProps = Object.keys(genTool?.inputSchema?.properties ?? {});
    for (const field of ["bpm", "duration_seconds", "model", "sections", "ingredients"]) {
      assert.ok(genProps.includes(field), `flow_music_generate missing property: ${field}`);
    }
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.once("exit", resolve));
  }
});
