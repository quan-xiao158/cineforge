import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { z } from "zod";
import { getMusicPage } from "./chrome.js";
import { downloadTrack, getMusicState, listSessions, listTracks, openSession, runGenerate, runRemix } from "./music.js";
import { MusicJobQueue, type MusicJob } from "./queue.js";

export const OUTPUT_ROOT = process.env.FLOW_MUSIC_MCP_OUTPUT ?? join(homedir(), "flow-music-mcp-out");

export const projectDir = (project: string): string =>
  resolve(OUTPUT_ROOT, project.replace(/[^\w.-]+/g, "_"));

const formatEnum = z.enum(["m4a", "mp3", "wav", "stems", "best"]);

export const shapes = {
  status: {
    detailed: z
      .boolean()
      .default(true)
      .describe("When true and signed in, briefly opens Producer settings to read the active music model (e.g. Lyria 4)."),
  },
  sessions: {},
  open_session: {
    session_url: z.string().url().optional().describe("Full https://www.flowmusic.app/session/<id> URL to open."),
    session_id: z.string().min(1).optional().describe("Session UUID to open."),
    new_session: z.boolean().optional().describe("Click the new side-chat button to start a fresh session."),
  },
  tracks: {},
  generate: {
    project: z.string().min(1).default("default").describe("Subfolder name under the music output root."),
    prompt: z.string().optional().describe("Producer chat instruction describing energy, mood, arrangement, and vocal direction."),
    style: z.string().optional().describe("Dedicated Style dialog content (genre, BPM, instruments, mix, vocal timbre)."),
    lyrics: z.string().optional().describe("Dedicated Lyrics dialog content with [Intro]/[Verse]/[Chorus] section tags."),
    seed: z.string().optional().describe("Optional Seed value inside the Style dialog."),
    instrumental: z.boolean().optional().describe("Set instrumental mode switch inside the Lyrics dialog."),
    audio_file: z.string().optional().describe("Absolute path to a local reference audio file to upload."),
    image_file: z.string().optional().describe("Absolute path to a local reference image file to upload."),
    session_url: z.string().url().optional().describe("Optional Flow Music session URL to switch into before generating."),
    session_id: z.string().min(1).optional().describe("Optional session UUID to switch into before generating."),
    new_session: z.boolean().optional().describe("Start a fresh session before generating."),
    auto_download: z.boolean().default(true).describe("Automatically download newly created track(s) once ready."),
    download_format: formatEnum.default("best").describe("Audio format for auto-download: wav, mp3, m4a, stems, or best (WAV->MP3->M4A)."),
    timeout_seconds: z.number().int().min(30).max(900).default(300).describe("Maximum seconds to wait for generation."),
  },
  wait: {
    job_ids: z.array(z.string()).optional().describe("Queued job ids or task_ids to wait for. Default: every queued/running job."),
    timeout_seconds: z.number().int().min(5).max(900).default(40).describe("Returns within ~40 s; call again until finished is true."),
  },
  remix: {
    project: z.string().min(1).default("default").describe("Subfolder name under the music output root."),
    track: z.string().min(1).describe("Existing track song_id, exact title, or title prefix to remix."),
    prompt: z.string().optional().describe("Remix direction sent to Producer."),
    style: z.string().optional().describe("Updated Style dialog text."),
    lyrics: z.string().optional().describe("Updated Lyrics dialog text."),
    seed: z.string().optional().describe("Optional Seed value."),
    instrumental: z.boolean().optional().describe("Optional instrumental toggle."),
    audio_file: z.string().optional().describe("Optional local reference audio file path."),
    image_file: z.string().optional().describe("Optional local reference image file path."),
    session_url: z.string().url().optional().describe("Optional session URL to open first."),
    session_id: z.string().min(1).optional().describe("Optional session UUID to open first."),
    auto_download: z.boolean().default(true).describe("Automatically download remixed track(s)."),
    download_format: formatEnum.default("best").describe("Format for auto-download."),
    timeout_seconds: z.number().int().min(30).max(900).default(300).describe("Maximum seconds to wait for remix."),
  },
  download: {
    project: z.string().min(1).default("default").describe("Subfolder name under the music output root."),
    track: z.string().min(1).describe("Track song_id, exact title, or title prefix from flow_music_tracks."),
    format: formatEnum.default("best").describe("Download format: m4a, mp3, wav, stems (ZIP), or best (WAV->MP3->M4A)."),
  },
  cancel: {
    job_id: z.string().min(1).describe("Queued job id to cancel (running jobs cannot be cancelled)."),
  },
};

const summarizeJob = (j: MusicJob) => ({
  id: j.id,
  kind: j.kind,
  status: j.status,
  progress: j.progress,
  tracks: j.tracks,
  files: j.files,
  reply_text: j.reply_text,
  error: j.error,
  createdAt: j.createdAt,
  finishedAt: j.finishedAt,
});

export class MusicCore {
  private queue: MusicJobQueue;

  constructor() {
    this.queue = new MusicJobQueue(async (job) => {
      const page = await getMusicPage();
      const onProgress = (msg: string) => {
        job.progress = msg;
      };
      if (job.kind === "remix") {
        return runRemix(page, job.params, onProgress);
      }
      return runGenerate(page, job.params, onProgress);
    });
  }

  async status(args: { detailed?: boolean }) {
    const page = await getMusicPage();
    const state = await getMusicState(page, args.detailed ?? true);
    return {
      ...state,
      output_root: OUTPUT_ROOT,
      queue: {
        busy: this.queue.busy,
        paused_reason: this.queue.pausedReason,
        jobs: this.queue.list().map(summarizeJob),
      },
    };
  }

  async sessions() {
    const page = await getMusicPage();
    return listSessions(page);
  }

  async open_session(args: { session_url?: string; session_id?: string; new_session?: boolean }) {
    const page = await getMusicPage();
    return openSession(page, args);
  }

  async tracks() {
    const page = await getMusicPage();
    const tracks = await listTracks(page);
    return { url: page.url(), count: tracks.length, tracks };
  }

  async generate(args: {
    project: string;
    prompt?: string;
    style?: string;
    lyrics?: string;
    seed?: string;
    instrumental?: boolean;
    audio_file?: string;
    image_file?: string;
    session_url?: string;
    session_id?: string;
    new_session?: boolean;
    auto_download?: boolean;
    download_format?: "m4a" | "mp3" | "wav" | "stems" | "best";
    timeout_seconds?: number;
  }) {
    if (!args.prompt?.trim() && !args.style?.trim() && !args.lyrics?.trim() && !args.audio_file) {
      throw new Error("Provide at least one of prompt, style, lyrics, or audio_file.");
    }
    const job = this.queue.add("generate", {
      ...args,
      output_dir: projectDir(args.project),
    });
    return {
      queued: true,
      job_id: job.id,
      status: job.status,
      output_dir: job.params.output_dir,
      note: "Call flow_music_wait with job_ids to poll progress and collect generated tracks/files.",
    };
  }

  async remix(args: {
    project: string;
    track: string;
    prompt?: string;
    style?: string;
    lyrics?: string;
    seed?: string;
    instrumental?: boolean;
    audio_file?: string;
    image_file?: string;
    session_url?: string;
    session_id?: string;
    auto_download?: boolean;
    download_format?: "m4a" | "mp3" | "wav" | "stems" | "best";
    timeout_seconds?: number;
  }) {
    const job = this.queue.add("remix", {
      ...args,
      output_dir: projectDir(args.project),
    });
    return {
      queued: true,
      job_id: job.id,
      status: job.status,
      output_dir: job.params.output_dir,
      note: "Call flow_music_wait with job_ids to poll progress and collect remixed tracks/files.",
    };
  }

  async wait(args: { job_ids?: string[]; timeout_seconds: number }) {
    const deadline = Date.now() + args.timeout_seconds * 1000;
    const select = () =>
      args.job_ids?.length
        ? args.job_ids.map((id) => this.queue.get(id)).filter((j): j is MusicJob => Boolean(j))
        : this.queue.list();

    for (;;) {
      const jobs = select();
      const finished = jobs.every((j) => j.status !== "queued" && j.status !== "running");
      if (finished || Date.now() >= deadline) {
        return {
          finished,
          paused_reason: this.queue.pausedReason,
          jobs: jobs.map(summarizeJob),
        };
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  async download(args: {
    project: string;
    track: string;
    format: "m4a" | "mp3" | "wav" | "stems" | "best";
  }) {
    const page = await getMusicPage();
    return downloadTrack(page, {
      track_query: args.track,
      output_dir: projectDir(args.project),
      format: args.format,
    });
  }

  async cancel(args: { job_id: string }) {
    const job = this.queue.cancel(args.job_id);
    if (!job) throw new Error(`Job not found: ${args.job_id}`);
    return summarizeJob(job);
  }
}
