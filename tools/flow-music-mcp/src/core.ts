import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { z } from "zod";
import { getMusicPage } from "./chrome.js";
import {
  configureProducer,
  downloadTrack,
  getMusicState,
  listIngredients,
  listSessions,
  listTracks,
  openSession,
  runEdit,
  runExtend,
  runGenerate,
  runRemix,
  saveIngredient,
  splitTrackStems,
  trimAudioItem,
} from "./music.js";
import { MusicJobQueue, type IngredientKind, type LyricSection, type MusicJob, type MusicModel } from "./queue.js";

export const OUTPUT_ROOT = process.env.FLOW_MUSIC_MCP_OUTPUT ?? join(homedir(), "flow-music-mcp-out");

export const projectDir = (project: string): string =>
  resolve(OUTPUT_ROOT, project.replace(/[^\w.-]+/g, "_"));

const formatEnum = z.enum(["m4a", "mp3", "wav", "stems", "best"]);
const modelEnum = z.enum(["Lyria 4", "Lyria 3.5"]);
const ingredientKindEnum = z.enum(["sound", "vocal", "lyrics"]);
const lyricSectionSchema = z.object({
  section: z.string().min(1).describe('Section header name, e.g. "Verse 1", "Chorus", "Drop".'),
  sound_cue: z.string().optional().describe("Per-section vocal timbre or instrumentation cue (never sung aloud)."),
  duration_seconds: z.number().int().min(4).max(300).optional().describe("Optional target section length in seconds."),
  lyrics: z.string().optional().describe("Sung or rapped lines for this section."),
});
const bpmSchema = z.union([z.number().int().min(50).max(200), z.literal("auto")]);
const durationSchema = z.union([z.number().int().min(15).max(300), z.literal("auto")]);

const commonGenerationFields = {
  project: z.string().min(1).default("default").describe("Subfolder name under the music output root."),
  prompt: z.string().optional().describe("Producer chat instruction describing energy, mood, arrangement, and vocal direction."),
  style: z.string().optional().describe("Dedicated Style dialog content (genre, key, instruments, mix, vocal timbre)."),
  lyrics: z.string().optional().describe("Dedicated Lyrics dialog content (freeform or trailing lines after sections)."),
  sections: z.array(lyricSectionSchema).optional().describe("Structured sections formatted as [Section · Sound cue (XXs)]."),
  seed: z.string().optional().describe("Optional Seed value inside the Style dialog."),
  bpm: bpmSchema.optional().describe('Lock BPM (50-200) or "auto". In Flow Music, 72 is Slow and 160 is Fast.'),
  duration_seconds: durationSchema.optional().describe('Lock target Song length (15-300s) or "auto".'),
  model: modelEnum.optional().describe("Music model inside Style dialog: Lyria 4 or Lyria 3.5."),
  instrumental: z.boolean().optional().describe("Set instrumental mode switch inside the Lyrics dialog."),
  ingredients: z.array(z.string().min(1)).optional().describe("Names of saved Ingredients (Vocal/Sound/Lyrics) to attach."),
  audio_file: z.string().optional().describe("Absolute path to a local reference audio file to upload."),
  image_file: z.string().optional().describe("Absolute path to a local reference image file to upload."),
  session_url: z.string().url().optional().describe("Optional Flow Music session URL to switch into before running."),
  session_id: z.string().min(1).optional().describe("Optional session UUID to switch into before running."),
  auto_download: z.boolean().default(true).describe("Automatically download newly created track(s) once ready."),
  download_format: formatEnum.default("best").describe("Audio format for auto-download: wav, mp3, m4a, stems, or best (WAV->MP3->M4A)."),
  timeout_seconds: z.number().int().min(30).max(900).default(300).describe("Maximum seconds to wait for generation."),
};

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
    ...commonGenerationFields,
    new_session: z.boolean().optional().describe("Start a fresh session before generating."),
  },
  wait: {
    job_ids: z.array(z.string()).optional().describe("Queued job ids or task_ids to wait for. Default: every queued/running job."),
    timeout_seconds: z.number().int().min(5).max(900).default(40).describe("Returns within ~40 s; call again until finished is true."),
  },
  remix: {
    ...commonGenerationFields,
    track: z.string().min(1).describe("Existing track song_id, exact title, or title prefix to remix."),
  },
  extend: {
    ...commonGenerationFields,
    track: z.string().min(1).describe("Existing track song_id, exact title, or title prefix to extend in Editor BETA."),
    extend_seconds: z.number().int().min(15).max(120).optional().describe("Extension length in seconds (snapped to 15s steps, default 30s)."),
  },
  edit: {
    ...commonGenerationFields,
    track: z.string().min(1).describe("Existing track song_id, exact title, or title prefix to edit in Editor BETA."),
    start_seconds: z.number().min(0).optional().describe("Start of target time window in seconds."),
    end_seconds: z.number().min(0).optional().describe("End of target time window in seconds."),
    add_waveform_comment: z.boolean().default(false).describe("Also pin the edit prompt as a waveform comment in Editor BETA."),
  },
  ingredients: {
    kind: z.enum(["sound", "vocal", "lyrics", "all"]).default("all").describe("Ingredient category to list."),
  },
  save_ingredient: {
    kind: ingredientKindEnum.describe("Target ingredient category: sound, vocal, or lyrics."),
    track: z.string().min(1).optional().describe("Existing track song_id/title to save as an ingredient."),
    sample_file: z.string().min(1).optional().describe("Absolute path to a local audio sample to upload (sound/vocal only)."),
    trim_start_seconds: z.number().min(0).optional().describe("Optional trim start (seconds) after saving sound/vocal ingredient."),
    trim_end_seconds: z.number().min(0).optional().describe("Optional trim end (seconds) after saving sound/vocal ingredient."),
  },
  trim: {
    target_type: z.enum(["track", "ingredient"]).default("track").describe("Whether to trim a library track or a saved ingredient."),
    target: z.string().min(1).describe("Track song_id/title or ingredient name."),
    ingredient_kind: z.enum(["sound", "vocal"]).optional().describe("Required when trimming a specific sound/vocal ingredient."),
    start_seconds: z.number().min(0).optional().describe("New start position in seconds."),
    end_seconds: z.number().min(0).optional().describe("New end position in seconds."),
  },
  split_stems: {
    project: z.string().min(1).default("default").describe("Subfolder name under the music output root (used when download is true)."),
    track: z.string().min(1).describe("Track song_id, exact title, or title prefix to split into cloud stems."),
    download: z.boolean().default(false).describe("Also download the stems ZIP immediately after triggering split."),
  },
  producer_settings: {
    model: modelEnum.optional().describe("Switch global default music model (Lyria 4 or Lyria 3.5)."),
    instructions: z.string().max(10_000).optional().describe("Replace global Producer Instructions (auto-enabled in new sessions)."),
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
      if (job.kind === "extend") {
        return runExtend(page, job.params, onProgress);
      }
      if (job.kind === "edit") {
        return runEdit(page, job.params, onProgress);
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
    auto_download?: boolean;
    download_format?: "m4a" | "mp3" | "wav" | "stems" | "best";
    timeout_seconds?: number;
  }) {
    if (
      !args.prompt?.trim() &&
      !args.style?.trim() &&
      !args.lyrics?.trim() &&
      !args.sections?.length &&
      !args.audio_file &&
      !args.ingredients?.length
    ) {
      throw new Error("Provide at least one of prompt, style, lyrics, sections, ingredients, or audio_file.");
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

  async extend(args: {
    project: string;
    track: string;
    extend_seconds?: number;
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
    auto_download?: boolean;
    download_format?: "m4a" | "mp3" | "wav" | "stems" | "best";
    timeout_seconds?: number;
  }) {
    const job = this.queue.add("extend", {
      ...args,
      output_dir: projectDir(args.project),
    });
    return {
      queued: true,
      job_id: job.id,
      status: job.status,
      output_dir: job.params.output_dir,
      note: "Call flow_music_wait with job_ids to poll progress and collect extended tracks/files.",
    };
  }

  async edit(args: {
    project: string;
    track: string;
    start_seconds?: number;
    end_seconds?: number;
    add_waveform_comment?: boolean;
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
    auto_download?: boolean;
    download_format?: "m4a" | "mp3" | "wav" | "stems" | "best";
    timeout_seconds?: number;
  }) {
    const job = this.queue.add("edit", {
      ...args,
      output_dir: projectDir(args.project),
    });
    return {
      queued: true,
      job_id: job.id,
      status: job.status,
      output_dir: job.params.output_dir,
      note: "Call flow_music_wait with job_ids to poll progress and collect edited tracks/files.",
    };
  }

  async ingredients(args: { kind: IngredientKind | "all" }) {
    const page = await getMusicPage();
    const items = await listIngredients(page, args.kind);
    return { url: page.url(), count: items.length, ingredients: items };
  }

  async save_ingredient(args: {
    kind: IngredientKind;
    track?: string;
    sample_file?: string;
    trim_start_seconds?: number;
    trim_end_seconds?: number;
  }) {
    const page = await getMusicPage();
    return saveIngredient(page, args);
  }

  async trim(args: {
    target_type: "track" | "ingredient";
    target: string;
    ingredient_kind?: "sound" | "vocal";
    start_seconds?: number;
    end_seconds?: number;
  }) {
    const page = await getMusicPage();
    return trimAudioItem(page, args);
  }

  async split_stems(args: { project: string; track: string; download?: boolean }) {
    const page = await getMusicPage();
    return splitTrackStems(page, {
      track: args.track,
      download: args.download,
      output_dir: args.download ? projectDir(args.project) : undefined,
    });
  }

  async producer_settings(args: { model?: MusicModel; instructions?: string }) {
    const page = await getMusicPage();
    return configureProducer(page, args);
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
