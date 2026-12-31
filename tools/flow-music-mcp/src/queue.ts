import { randomUUID } from "node:crypto";

export type JobStatus = "queued" | "running" | "done" | "failed" | "cancelled";
export type DownloadFormat = "m4a" | "mp3" | "wav" | "stems" | "best";
export type MusicModel = "Lyria 4" | "Lyria 3.5";
export type IngredientKind = "sound" | "vocal" | "lyrics";

export interface LyricSection {
  section: string;
  sound_cue?: string;
  duration_seconds?: number;
  lyrics?: string;
}

export interface IngredientInfo {
  kind: IngredientKind;
  name: string;
}

export interface TrackInfo {
  song_id: string | null;
  title: string;
  duration: string | null;
  style_summary: string | null;
  href: string | null;
}

export interface DownloadedTrack {
  song_id: string | null;
  title: string;
  format: DownloadFormat;
  label: string;
  path: string;
  size_bytes: number;
}

export interface MusicJobParams {
  prompt?: string;
  style?: string;
  lyrics?: string;
  sections?: LyricSection[];
  seed?: string;
  bpm?: number | "auto";
  duration_seconds?: number | "auto";
  model?: MusicModel;
  instrumental?: boolean;
  ingredients?: string[];
  audio_file?: string;
  image_file?: string;
  session_url?: string;
  session_id?: string;
  new_session?: boolean;
  track?: string;
  extend_seconds?: number;
  start_seconds?: number;
  end_seconds?: number;
  add_waveform_comment?: boolean;
  auto_download?: boolean;
  download_format?: DownloadFormat;
  timeout_seconds?: number;
  output_dir: string;
}

export interface MusicJobResult {
  tracks: TrackInfo[];
  files: DownloadedTrack[];
  reply_text: string | null;
}

export type MusicJobKind = "generate" | "remix" | "extend" | "edit";

export interface MusicJob {
  id: string;
  kind: MusicJobKind;
  status: JobStatus;
  params: MusicJobParams;
  tracks: TrackInfo[];
  files: DownloadedTrack[];
  reply_text: string | null;
  progress?: string;
  error?: string;
  createdAt: string;
  finishedAt?: string;
}

export type MusicJobRunner = (job: MusicJob) => Promise<MusicJobResult>;

const PAUSE_MIN_MS = Number(process.env.FLOW_MUSIC_MCP_PAUSE_MIN_S ?? 5) * 1000;
const PAUSE_MAX_MS = Number(process.env.FLOW_MUSIC_MCP_PAUSE_MAX_S ?? 12) * 1000;

export class MusicJobQueue {
  private jobs = new Map<string, MusicJob>();
  private working = false;
  private lastFinished = 0;
  pausedReason: string | null = null;

  constructor(private runner: MusicJobRunner) {}

  add(kind: MusicJobKind, params: MusicJobParams): MusicJob {
    const job: MusicJob = {
      id: randomUUID().slice(0, 8),
      kind,
      status: "queued",
      params,
      tracks: [],
      files: [],
      reply_text: null,
      createdAt: new Date().toISOString(),
    };
    this.jobs.set(job.id, job);
    void this.work();
    return job;
  }

  get busy(): boolean {
    return this.list().some((j) => j.status === "running");
  }

  get(id: string): MusicJob | undefined {
    return this.jobs.get(id);
  }

  list(): MusicJob[] {
    return [...this.jobs.values()];
  }

  cancel(id: string): MusicJob | undefined {
    const job = this.jobs.get(id);
    if (job && job.status === "queued") {
      job.status = "cancelled";
      job.finishedAt = new Date().toISOString();
    }
    return job;
  }

  private async work(): Promise<void> {
    if (this.working) return;
    this.working = true;
    try {
      for (;;) {
        const job = this.list().find((j) => j.status === "queued");
        if (!job) return;
        if (this.lastFinished && PAUSE_MAX_MS > 0) {
          const span = Math.max(0, PAUSE_MAX_MS - PAUSE_MIN_MS);
          const pause = PAUSE_MIN_MS + Math.random() * span;
          const remaining = this.lastFinished + pause - Date.now();
          if (remaining > 0) {
            this.pausedReason = `pacing: next music job in ${Math.ceil(remaining / 1000)}s`;
            await new Promise((r) => setTimeout(r, remaining));
            this.pausedReason = null;
          }
        }
        if (job.status !== "queued") continue;
        job.status = "running";
        try {
          const result = await this.runner(job);
          job.tracks = result.tracks;
          job.files = result.files;
          job.reply_text = result.reply_text;
          job.status = "done";
          job.error = undefined;
        } catch (err) {
          job.error = err instanceof Error ? err.message : String(err);
          job.status = "failed";
        }
        job.finishedAt = new Date().toISOString();
        this.lastFinished = Date.now();
      }
    } finally {
      this.working = false;
    }
  }
}
