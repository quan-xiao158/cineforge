#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { MusicCore, shapes } from "./core.js";

const core = new MusicCore();
const server = new McpServer({ name: "flow-music-mcp", version: "0.2.0" });

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };
const reply = async (work: Promise<unknown>): Promise<ToolResult> => {
  try {
    const data = await work;
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  } catch (err) {
    return {
      content: [{ type: "text", text: JSON.stringify({ error: err instanceof Error ? err.message : String(err) }, null, 2) }],
      isError: true,
    };
  }
};

const PATIENCE_MS = Number(process.env.FLOW_MUSIC_MCP_PATIENCE_MS ?? 45_000);
const WAIT_MS = Math.max(5_000, PATIENCE_MS - 5_000);

type Task = { task_id: string; tool: string; started: string; status: "running" | "done" | "failed"; result?: unknown; error?: string };
const tasks = new Map<string, Task>();

const patient = async (tool: string, work: Promise<unknown>): Promise<unknown> => {
  const task: Task = {
    task_id: `task-${randomUUID().slice(0, 8)}`,
    tool,
    started: new Date().toISOString(),
    status: "running",
  };
  const settled = work.then(
    (result) => {
      task.status = "done";
      task.result = result;
    },
    (err) => {
      task.status = "failed";
      task.error = err instanceof Error ? err.message : String(err);
    },
  );
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<"late">((r) => (timer = setTimeout(() => r("late"), PATIENCE_MS)));
  const first = await Promise.race([settled.then(() => "settled" as const), late]);
  clearTimeout(timer);
  if (first === "settled") return work;
  tasks.set(task.task_id, task);
  return {
    still_working: true,
    task_id: task.task_id,
    note: `Flow Music is still working on ${tool}. Call flow_music_wait with job_ids ["${task.task_id}"] to collect the result.`,
  };
};

async function waitFor({ job_ids, timeout_seconds }: { job_ids?: string[]; timeout_seconds: number }): Promise<unknown> {
  const deadline = Date.now() + Math.min(timeout_seconds * 1000, WAIT_MS);
  const isTask = (id: string) => tasks.has(id) || id.startsWith("task-");
  const mine = (job_ids ?? []).filter(isTask);
  const jobs = job_ids?.filter((id) => !isTask(id));
  while (Date.now() < deadline && mine.some((id) => tasks.get(id)?.status === "running")) {
    await new Promise((r) => setTimeout(r, 1000));
  }
  const done = mine.map(
    (id) =>
      tasks.get(id) ?? {
        task_id: id,
        status: "unknown",
        note: "This MCP process restarted since that call; check flow_music_tracks before retrying.",
      },
  );
  const tasksFinished = done.every((t) => t.status !== "running");
  if (mine.length && !jobs?.length) return { finished: tasksFinished, tasks: done };
  const left = Math.max(5, Math.floor((deadline - Date.now()) / 1000));
  const queued = (await core.wait({ job_ids: jobs, timeout_seconds: left })) as { finished: boolean };
  return mine.length ? { ...queued, finished: queued.finished && tasksFinished, tasks: done } : queued;
}

server.registerTool(
  "flow_music_status",
  {
    title: "Flow Music status",
    description:
      "Check the dedicated Flow Music Chrome session (signed in, current session, active music model such as Lyria 4, track count, and job queue).",
    inputSchema: shapes.status,
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  (args) => reply(patient("flow_music_status", core.status(args))),
);

server.registerTool(
  "flow_music_sessions",
  {
    title: "List Flow Music sessions",
    description: "List session links visible in the open Google Flow Music browser tab.",
    inputSchema: shapes.sessions,
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  () => reply(patient("flow_music_sessions", core.sessions())),
);

server.registerTool(
  "flow_music_open_session",
  {
    title: "Open or start a Flow Music session",
    description: "Navigate the Flow Music tab to a specific session URL/ID, or click New chat to start a fresh session.",
    inputSchema: shapes.open_session,
    annotations: { readOnlyHint: false, openWorldHint: true },
  },
  (args) => reply(patient("flow_music_open_session", core.open_session(args))),
);

server.registerTool(
  "flow_music_tracks",
  {
    title: "List tracks in the current session",
    description: "List all generated tracks (song_id, title, duration, style summary, URL) shown in the open Flow Music session.",
    inputSchema: shapes.tracks,
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  () => reply(patient("flow_music_tracks", core.tracks())),
);

server.registerTool(
  "flow_music_generate",
  {
    title: "Queue a Flow Music generation",
    description:
      "Queue a music generation in Google Flow Music using Style dialog (genre, BPM 50-200, Song length 15-300s, Lyria 4/3.5, Seed), Lyrics dialog (freeform or structured sections with isolated Sound cues), saved Ingredients, reference Audio/Image upload, and Producer chat prompt. Returns a job_id immediately; use flow_music_wait to collect tracks/files.",
    inputSchema: shapes.generate,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  (args) => reply(core.generate(args)),
);

server.registerTool(
  "flow_music_wait",
  {
    title: "Wait for Flow Music jobs",
    description:
      "Wait for queued music jobs or a still_working task_id and return status, tracks, downloaded file paths, and Producer reply text. Returns within ~40 s; call again until finished is true.",
    inputSchema: shapes.wait,
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  (args) => reply(waitFor(args)),
);

server.registerTool(
  "flow_music_remix",
  {
    title: "Remix an existing Flow Music track",
    description:
      "Queue a remix of an existing track in the current Flow Music session with updated style, BPM, duration, sections, ingredients, references, or prompt. Returns a job_id immediately; use flow_music_wait for results.",
    inputSchema: shapes.remix,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  (args) => reply(core.remix(args)),
);

server.registerTool(
  "flow_music_extend",
  {
    title: "Extend an existing track in Editor BETA",
    description:
      "Open an existing track in Flow Music Editor BETA and queue a seamless Extend continuation (+15s to +120s in 15s steps) with optional Vocal/Sound ingredients, structured sections, BPM, duration, and prompt. Returns a job_id immediately.",
    inputSchema: shapes.extend,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  (args) => reply(core.extend(args)),
);

server.registerTool(
  "flow_music_edit",
  {
    title: "Edit a section of a track in Editor BETA",
    description:
      "Open an existing track in Flow Music Editor BETA and queue a targeted time-window edit (optional waveform comment pin) to rewrite lyrics, swap vocals, or fix a moment without regenerating the full song. Returns a job_id immediately.",
    inputSchema: shapes.edit,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  (args) => reply(core.edit(args)),
);

server.registerTool(
  "flow_music_ingredients",
  {
    title: "List saved Flow Music ingredients",
    description: "List reusable Sound, Vocal, and Lyrics ingredients in the Library drawer.",
    inputSchema: shapes.ingredients,
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  (args) => reply(patient("flow_music_ingredients", core.ingredients(args))),
);

server.registerTool(
  "flow_music_save_ingredient",
  {
    title: "Save a Sound, Vocal, or Lyrics ingredient",
    description:
      "Save an existing track (or upload a local audio sample for sound/vocal) into Flow Music Library Ingredients, optionally trimming the saved sound/vocal clip.",
    inputSchema: shapes.save_ingredient,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  (args) => reply(patient("flow_music_save_ingredient", core.save_ingredient(args))),
);

server.registerTool(
  "flow_music_trim",
  {
    title: "Trim a track or ingredient",
    description:
      "Use Flow Music's native Trim waveform dialog to cut start/end seconds on a library track (saves a new trimmed version) or a saved sound/vocal ingredient.",
    inputSchema: shapes.trim,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  (args) => reply(patient("flow_music_trim", core.trim(args))),
);

server.registerTool(
  "flow_music_split_stems",
  {
    title: "Split a track into stems in the cloud",
    description:
      "Trigger Flow Music's native Split stems cloud action on a track, and optionally download the stems ZIP immediately afterward.",
    inputSchema: shapes.split_stems,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  (args) => reply(patient("flow_music_split_stems", core.split_stems(args))),
);

server.registerTool(
  "flow_music_producer_settings",
  {
    title: "Read or update Producer settings",
    description:
      "Read or update the active music model (Lyria 4 / Lyria 3.5) and global Producer custom Instructions (up to 10,000 chars, auto-enabled in new sessions).",
    inputSchema: shapes.producer_settings,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  (args) => reply(patient("flow_music_producer_settings", core.producer_settings(args))),
);

server.registerTool(
  "flow_music_download",
  {
    title: "Download an existing Flow Music track",
    description:
      "Download a track already present in the open Flow Music session in m4a, mp3, wav, stems (ZIP), or best (WAV -> MP3 -> M4A) format.",
    inputSchema: shapes.download,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  (args) => reply(patient("flow_music_download", core.download(args))),
);

server.registerTool(
  "flow_music_cancel",
  {
    title: "Cancel a queued Flow Music job",
    description: "Cancel a queued music job before it starts. Running jobs cannot be cancelled.",
    inputSchema: shapes.cancel,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
  (args) => reply(core.cancel(args)),
);

await server.connect(new StdioServerTransport());
