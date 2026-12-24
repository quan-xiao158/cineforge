import "react";

declare module "react" {
  interface DialogHTMLAttributes<T> {
    closedby?: "any" | "closerequest" | "none";
  }
}

export type WorkspaceTab = "canvas" | "storyboard" | "assets" | "monitor" | "deliverables";

export type DecisionStatus = "" | "keep" | "fix_in_post" | "reroll" | "rewrite";

export interface StoryListItem {
  key: string;
  story_id: string;
  dir_name: string;
  storyboard_file: string;
  storyboard_path: string;
  title: string;
  aspect: string;
  fps: number;
  backend: string;
  shot_count: number;
  rendered_count: number;
  previs_count: number;
  final_count: number;
  render_status?: string | null;
  cover_media_rel?: string | null;
  updated_at?: string | null;
}

export interface StoriesResponse {
  default_key: string | null;
  stories_root: string | null;
  db_connected: boolean;
  stories: StoryListItem[];
}

export interface RuntimeStatus {
  colab: {
    authenticated: boolean;
    reason?: string | null;
    sessions_raw?: string | null;
    active_sessions?: Array<Record<string, unknown>> | number | string[];
  };
  volcengine: {
    configured: boolean;
    endpoint_hint?: string | null;
  };
  blender: {
    installed: boolean;
    version?: string | null;
    path?: string | null;
  };
  database: {
    configured: boolean;
    connected: boolean;
    dialect?: string | null;
    error?: string | null;
  };
  checked_at?: string | null;
}

export interface MediaProbe {
  duration?: number;
  width?: number;
  height?: number;
  fps?: number;
  has_audio?: boolean;
  codec?: string;
  size_bytes?: number;
  [key: string]: unknown;
}

export interface TakeRecord {
  take_id: string;
  rel_path?: string;
  duration_sec?: number;
  created_at?: string;
  seed?: number | null;
  backend?: string | null;
  sha256?: string | null;
  [key: string]: unknown;
}

export interface LintFinding {
  rule_id: string;
  severity: "error" | "warning" | "info" | string;
  shot_id?: string | null;
  message: string;
  suggestion?: string | null;
}

export interface GuideAnchor {
  image: string;
  frame_idx: number;
}

export interface CharacterSpec {
  id: string;
  name: string;
  identity_anchor: string;
  wardrobe_lock?: string | null;
  ref_images?: string[];
  must_match_phrases?: string[];
}

export interface LocationSpec {
  id: string;
  name: string;
  spatial_layout: string;
  lighting_lock?: string | null;
  ref_images?: string[];
  must_match_phrases?: string[];
}

export interface MediaAssetEntry {
  rel_path?: string;
  path?: string;
  name?: string;
  size_bytes?: number;
  mtime?: number | string;
  kind?: string;
  probe?: MediaProbe | null;
  [key: string]: unknown;
}

export type AssetEntry = string | MediaAssetEntry;

export interface ShotState {
  id: string;
  mode: string;
  duration_sec: number;
  aligned_frames?: number;
  effective_duration_sec?: number;
  effective_backend?: string;
  prompt: string;
  effective_prompt?: string;
  has_built_prompt?: boolean;
  continuity_note?: string | null;
  comfy_prompt_rel?: string | null;
  volc_request_rel?: string | null;
  rendered: boolean;
  render_rel: string;
  probe?: MediaProbe | null;
  active_take?: string | null;
  takes?: TakeRecord[];
  lint?: LintFinding[];
  first_frame?: string | null;
  last_frame?: string | null;
  chain_from_previous?: boolean;
  ref_images?: string[];
  ref_image_size?: string;
  ref_videos?: string[];
  use_ref_video_audio?: boolean;
  dialogue_audio?: string | null;
  dialogue_audio_mode?: string | null;
  guides?: GuideAnchor[];
  blender_script?: string | null;
  blender_depth_near?: number | null;
  blender_depth_far?: number | null;
  control_video?: string | null;
  control_strength?: number | null;
  control_start_percent?: number | null;
  control_end_percent?: number | null;
  previs_shaded_rel?: string | null;
  previs_depth_rel?: string | null;
  previs_contact_rel?: string | null;
  review_contact_rel?: string | null;
  review_metrics?: Record<string, unknown> | null;
  seed?: number | null;
  steps?: number | null;
  turbo?: boolean | null;
  characters?: string[];
  location?: string | null;
}

export interface CostEstimate {
  gpu?: string;
  quant?: string;
  colab_shots?: number;
  colab_est_minutes?: number;
  colab_est_cu?: number;
  volc_shots?: number;
  volc_billable_sec?: number;
  volc_est_cny?: number;
  total_effective_sec?: number;
  shots?: Array<Record<string, unknown>>;
}

export interface ReviewDecision {
  status: DecisionStatus;
  note: string;
}

export interface RenderShotProgress {
  status: string;
  backend?: string | null;
  phase?: string | null;
  elapsed_sec?: number | null;
  take_id?: string | null;
  prompt_id?: string | null;
  message?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
}

export interface RenderEvent {
  ts?: string;
  created_at?: string;
  level?: string;
  shot_id?: string | null;
  message: string;
}

export interface RenderProgress {
  run_id?: string | null;
  story_key?: string | null;
  story_id?: string | null;
  storyboard_path?: string | null;
  status: string;
  phase?: string | null;
  backend?: string | null;
  gpu_requested?: string | null;
  gpu_name?: string | null;
  vram_gb?: number | null;
  effective_quant?: string | null;
  started_at?: string | null;
  updated_at?: string | null;
  finished_at?: string | null;
  current_shot_id?: string | null;
  completed_shots?: number;
  total_shots?: number;
  percent?: number | null;
  message?: string | null;
  error?: string | null;
  shots?: Record<string, RenderShotProgress>;
  recent_events?: RenderEvent[];
}

export interface ActiveLocalJob {
  action?: string;
  status?: string;
  started_at?: string;
  finished_at?: string;
  message?: string;
  error?: string | null;
  [key: string]: unknown;
}

export interface LogFileMeta {
  name: string;
  rel_path?: string;
  size_bytes?: number;
  mtime?: string | number;
}

export interface SelectedLogData {
  name: string;
  lines: string[];
  size_bytes?: number;
  mtime?: string | number;
}

export interface ProgressSnapshot {
  story_key: string;
  render_progress: RenderProgress | null;
  recent_runs: Array<Record<string, unknown>>;
  active_local_job: ActiveLocalJob | null;
  log_files: Array<string | LogFileMeta>;
  selected_log: SelectedLogData | null;
}

export interface StoryState {
  key?: string;
  story_id: string;
  dir_name?: string;
  storyboard_file?: string;
  storyboard_path: string;
  title: string;
  aspect?: string;
  dimensions?: [number, number];
  fps?: number;
  quant?: string;
  turbo?: boolean;
  backend?: string;
  volc_model?: string;
  volc_resolution?: string;
  cast?: CharacterSpec[];
  locations?: LocationSpec[];
  assets?: {
    characters?: AssetEntry[];
    scenes?: AssetEntry[];
    props?: AssetEntry[];
    audio?: AssetEntry[];
    models3d?: AssetEntry[];
    other?: AssetEntry[];
  };
  keyframes?: AssetEntry[];
  previs?: AssetEntry[];
  blender_scripts?: AssetEntry[];
  finals?: AssetEntry[];
  documents?: AssetEntry[];
  logs?: Array<string | LogFileMeta>;
  shots: ShotState[];
  seams: string[];
  lint: {
    error_count: number;
    warning_count: number;
    info_count: number;
  };
  lint_findings?: LintFinding[];
  validation?: {
    errors: string[];
    warnings: string[];
  };
  estimate?: CostEstimate;
  decisions: Record<string, ReviewDecision>;
  reshoot_command: string;
  edit_plan_text: string | null;
  review_report?: Record<string, unknown> | null;
  render_manifest?: Record<string, unknown> | null;
  render_progress?: RenderProgress | null;
}

export interface TextFileResponse {
  path: string;
  content: string;
  size_bytes: number;
  truncated: boolean;
  kind?: string;
}

export interface LightboxPayload {
  kind: "image" | "video" | "audio" | "text";
  title: string;
  subtitle?: string;
  url?: string;
  textContent?: string;
  truncated?: boolean;
}
