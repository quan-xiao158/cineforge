import type {
  AssetEntry,
  DecisionStatus,
  ProgressSnapshot,
  RuntimeStatus,
  StoriesResponse,
  StoryState,
  TextFileResponse,
} from "../types/studio";

export function mediaUrl(storyKey: string, relPath: string, cacheBust?: string | number | null): string {
  const cleanRel = relPath.replace(/^\/+/, "");
  const encodedPath = cleanRel
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  const base = `/api/stories/${encodeURIComponent(storyKey)}/media/${encodedPath}`;
  if (cacheBust !== undefined && cacheBust !== null && cacheBust !== "") {
    return `${base}?v=${encodeURIComponent(String(cacheBust))}`;
  }
  return base;
}

export function assetRelPath(entry: AssetEntry): string {
  if (typeof entry === "string") return entry;
  return entry.rel_path || entry.path || entry.name || "";
}

export function assetDisplayName(entry: AssetEntry): string {
  if (typeof entry === "string") {
    const parts = entry.split("/");
    return parts[parts.length - 1] || entry;
  }
  if (entry.name) return entry.name;
  const rel = assetRelPath(entry);
  const parts = rel.split("/");
  return parts[parts.length - 1] || rel;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }
  if (!res.ok) {
    const errMsg =
      data && typeof data === "object" && "error" in data && typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : `HTTP ${res.status} ${res.statusText}`;
    throw new Error(errMsg);
  }
  return data as T;
}

export function fetchStories(): Promise<StoriesResponse> {
  return fetchJson<StoriesResponse>("/api/stories");
}

export function fetchRuntimeStatus(refresh = false): Promise<RuntimeStatus> {
  return fetchJson<RuntimeStatus>(`/api/runtime/status${refresh ? "?refresh=1" : ""}`);
}

export function fetchStoryState(storyKey: string): Promise<StoryState> {
  return fetchJson<StoryState>(`/api/stories/${encodeURIComponent(storyKey)}/state`);
}

export function fetchStoryFile(storyKey: string, relPath: string): Promise<TextFileResponse> {
  return fetchJson<TextFileResponse>(
    `/api/stories/${encodeURIComponent(storyKey)}/file?path=${encodeURIComponent(relPath)}`
  );
}

export function fetchStoryProgress(storyKey: string, logName?: string): Promise<ProgressSnapshot> {
  const qs = logName ? `?log=${encodeURIComponent(logName)}` : "";
  return fetchJson<ProgressSnapshot>(`/api/stories/${encodeURIComponent(storyKey)}/progress${qs}`);
}

export function postPickTake(storyKey: string, shotId: string, takeId: string): Promise<StoryState> {
  return fetchJson<StoryState>("/api/pick", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ story: storyKey, shot_id: shotId, take_id: takeId }),
  });
}

export function postDecision(
  storyKey: string,
  shotId: string,
  status: DecisionStatus,
  note: string
): Promise<{
  decisions: Record<string, { status: DecisionStatus; note: string }>;
  reshoot_command: string;
}> {
  return fetchJson("/api/decision", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ story: storyKey, shot_id: shotId, status, note }),
  });
}

export function postEditPlan(storyKey: string, content: string): Promise<{ ok?: boolean; path?: string; error?: string }> {
  return fetchJson("/api/edit-plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ story: storyKey, content }),
  });
}

export function postRunPost(
  storyKey: string
): Promise<{ master_mp4?: string; duration_sec?: number; error?: string; [key: string]: unknown }> {
  return fetchJson("/api/run-post", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ story: storyKey }),
  });
}

export function postStoryAction(
  storyKey: string,
  action: "dry-run" | "previs" | "inspect" | "init-edit-plan",
  body?: Record<string, unknown>
): Promise<Record<string, unknown>> {
  return fetchJson(`/api/stories/${encodeURIComponent(storyKey)}/actions/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : "{}",
  });
}

export function formatBytes(bytes?: number | null): string {
  if (bytes === undefined || bytes === null || Number.isNaN(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatDuration(sec?: number | null): string {
  if (sec === undefined || sec === null || Number.isNaN(sec)) return "—";
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}m ${s.toFixed(1)}s`;
}

export function formatTimestamp(ts?: string | number | null): string {
  if (!ts) return "—";
  const d = typeof ts === "number" ? new Date(ts * 1000) : new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }
}
