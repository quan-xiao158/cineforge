import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, RefreshCw } from "lucide-react";
import type {
  LightboxPayload,
  ProgressSnapshot,
  RuntimeStatus,
  StoryListItem,
  StoryState,
  WorkspaceTab,
} from "./types/studio";
import {
  fetchRuntimeStatus,
  fetchStories,
  fetchStoryProgress,
  fetchStoryState,
} from "./api/client";
import { Sidebar } from "./components/Sidebar";
import { LightboxDialog } from "./components/LightboxDialog";
import { Toast, type ToastMessage } from "./components/Toast";
import { CanvasView } from "./views/CanvasView";
import { StoryboardView } from "./views/StoryboardView";
import { AssetsPrevisView } from "./views/AssetsPrevisView";
import { MonitorView } from "./views/MonitorView";
import { DeliverablesView } from "./views/DeliverablesView";

export function App() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("canvas");

  const [stories, setStories] = useState<StoryListItem[]>([]);
  const [dbConnected, setDbConnected] = useState(false);
  const [activeStoryKey, setActiveStoryKey] = useState<string | null>(null);

  const [storyState, setStoryState] = useState<StoryState | null>(null);
  const [stateLoading, setStateLoading] = useState(true);
  const [stateError, setStateError] = useState<string | null>(null);

  const [runtime, setRuntime] = useState<RuntimeStatus | null>(null);
  const [progress, setProgress] = useState<ProgressSnapshot | null>(null);
  const [sseState, setSseState] = useState<"connected" | "connecting" | "disconnected">("connecting");

  const [lightbox, setLightbox] = useState<LightboxPayload | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const lastProgressSignatureRef = useRef<string>("");

  const notify = useCallback((text: string, isError = false) => {
    setToast({ id: Date.now(), text, isError });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  const loadRuntime = useCallback(async (force = false) => {
    try {
      const rt = await fetchRuntimeStatus(force);
      setRuntime(rt);
      if (rt.database) {
        setDbConnected(Boolean(rt.database.connected));
      }
    } catch {
      // Non-fatal; keep previous runtime snapshot if any
    }
  }, []);

  const loadStoryList = useCallback(async () => {
    const res = await fetchStories();
    setStories(res.stories || []);
    setDbConnected(Boolean(res.db_connected));
    setActiveStoryKey((prev) => {
      if (prev && res.stories.some((s) => s.key === prev)) return prev;
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get("story");
      if (fromUrl && res.stories.some((s) => s.key === fromUrl)) return fromUrl;
      return res.default_key || res.stories[0]?.key || null;
    });
  }, []);

  const loadActiveStoryState = useCallback(async (key: string) => {
    setStateLoading(true);
    setStateError(null);
    try {
      const [st, prog] = await Promise.all([
        fetchStoryState(key),
        fetchStoryProgress(key).catch(() => null),
      ]);
      setStoryState(st);
      if (prog) setProgress(prog);
    } catch (err) {
      setStateError(err instanceof Error ? err.message : String(err));
    } finally {
      setStateLoading(false);
    }
  }, []);

  // Boot: fetch story index and runtime health
  useEffect(() => {
    void loadStoryList().catch((err) => {
      setStateError(`加载故事列表失败: ${err instanceof Error ? err.message : String(err)}`);
      setStateLoading(false);
    });
    void loadRuntime(false);
  }, [loadStoryList, loadRuntime]);

  // Load state & subscribe to SSE when active story changes
  useEffect(() => {
    if (!activeStoryKey) {
      setSseState("disconnected");
      return;
    }

    lastProgressSignatureRef.current = "";
    void loadActiveStoryState(activeStoryKey);

    setSseState("connecting");
    const es = new EventSource(
      `/api/stories/${encodeURIComponent(activeStoryKey)}/progress/stream`
    );

    es.onopen = () => {
      setSseState("connected");
    };

    const handleProgressEvent = (ev: MessageEvent<string>) => {
      setSseState("connected");
      try {
        const snap = JSON.parse(ev.data) as ProgressSnapshot;
        setProgress(snap);

        const sig = [
          snap.render_progress?.completed_shots ?? "",
          snap.render_progress?.status ?? "",
          snap.active_local_job?.status ?? "",
          snap.active_local_job?.finished_at ?? "",
        ].join("|");

        if (
          lastProgressSignatureRef.current &&
          sig !== lastProgressSignatureRef.current &&
          (snap.render_progress?.status === "completed" ||
            snap.active_local_job?.status === "completed" ||
            (snap.render_progress?.completed_shots ?? 0) > 0)
        ) {
          void fetchStoryState(activeStoryKey)
            .then((st) => setStoryState(st))
            .catch(() => {});
        }
        lastProgressSignatureRef.current = sig;
      } catch {
        // Ignore malformed SSE frames
      }
    };

    es.addEventListener("progress", handleProgressEvent as EventListener);

    es.onerror = () => {
      setSseState(es.readyState === EventSource.CLOSED ? "disconnected" : "connecting");
    };

    return () => {
      es.removeEventListener("progress", handleProgressEvent as EventListener);
      es.close();
    };
  }, [activeStoryKey, loadActiveStoryState]);

  const handleSelectStory = (key: string) => {
    if (key === activeStoryKey) return;
    setActiveStoryKey(key);
    const url = new URL(window.location.href);
    url.searchParams.set("story", key);
    window.history.replaceState({}, "", url.toString());
  };

  const handleRefreshAll = async () => {
    await loadStoryList();
    if (activeStoryKey) {
      await loadActiveStoryState(activeStoryKey);
    }
    await loadRuntime(false);
    notify("已刷新工作区数据");
  };

  const liveStatus = progress?.render_progress?.status || storyState?.render_progress?.status;
  const isLiveRendering = Boolean(
    liveStatus &&
      ["running", "provisioning_gpu", "bootstrapping", "rendering", "stitching", "inspecting"].includes(
        liveStatus.toLowerCase()
      )
  );

  return (
    <div className={`studio-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        stories={stories}
        activeStoryKey={activeStoryKey}
        onSelectStory={handleSelectStory}
        sseState={sseState}
        dbConnected={dbConnected}
      />

      <div className="studio-main">
        <header className="topbar">
          <div className="topbar-title-group">
            <h1 className="topbar-title">
              <span>{storyState?.title || "CineForge Review Studio"}</span>
              {storyState?.story_id && (
                <span className="badge badge-cyan mono">{storyState.story_id}</span>
              )}
              {storyState?.aspect && (
                <span className="badge tnum">{storyState.aspect}</span>
              )}
            </h1>
            <div className="topbar-sub">
              <span className="mono">{storyState?.storyboard_file || "storyboard.json"}</span>
              {storyState?.dir_name && <span>· stories/{storyState.dir_name}</span>}
            </div>
          </div>

          <div className="topbar-actions">
            {isLiveRendering && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => setActiveTab("monitor")}
              >
                <Activity size={14} /> 渲染进行中 ({progress?.render_progress?.percent?.toFixed(0) ?? "…"}%)
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void handleRefreshAll()}
            >
              <RefreshCw size={14} /> 刷新
            </button>
          </div>
        </header>

        <main className={`workspace-body ${activeTab === "canvas" ? "canvas-mode" : ""}`}>
          {stateError && (
            <div className="empty-state" style={{ borderColor: "var(--cf-reroll-border)", color: "#fecaca" }}>
              <div>加载失败：{stateError}</div>
              <button
                type="button"
                className="btn btn-sm"
                style={{ marginTop: 12 }}
                onClick={() => void handleRefreshAll()}
              >
                重试加载
              </button>
            </div>
          )}

          {!stateError && stateLoading && !storyState && (
            <div className="empty-state">正在加载 CineForge 故事工作区…</div>
          )}

          {!stateError && !stateLoading && !storyState && (
            <div className="empty-state">
              未发现可预览的故事项目。请先在 stories/ 下初始化 storyboard.json。
            </div>
          )}

          {storyState && activeStoryKey && (
            <>
              {activeTab === "canvas" && (
                <CanvasView
                  storyKey={activeStoryKey}
                  state={storyState}
                  onStateChange={setStoryState}
                  onOpenLightbox={setLightbox}
                  onNotify={notify}
                />
              )}

              {activeTab === "storyboard" && (
                <StoryboardView
                  storyKey={activeStoryKey}
                  state={storyState}
                  onStateChange={setStoryState}
                  onRefreshState={() => loadActiveStoryState(activeStoryKey)}
                  onOpenLightbox={setLightbox}
                  onNotify={notify}
                />
              )}

              {activeTab === "assets" && (
                <AssetsPrevisView
                  storyKey={activeStoryKey}
                  state={storyState}
                  onOpenLightbox={setLightbox}
                  onNotify={notify}
                />
              )}

              {activeTab === "monitor" && (
                <MonitorView
                  storyKey={activeStoryKey}
                  state={storyState}
                  runtime={runtime}
                  progress={progress}
                  sseState={sseState}
                  onRefreshRuntime={loadRuntime}
                  onNotify={notify}
                />
              )}

              {activeTab === "deliverables" && (
                <DeliverablesView
                  storyKey={activeStoryKey}
                  state={storyState}
                  onRefreshState={() => loadActiveStoryState(activeStoryKey)}
                  onOpenLightbox={setLightbox}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>

      <LightboxDialog
        item={lightbox}
        onClose={() => setLightbox(null)}
        onNotify={notify}
      />

      <Toast toast={toast} />
    </div>
  );
}

export default App;
