import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Box,
  CheckCircle2,
  Cloud,
  Copy,
  Cpu,
  Database,
  RefreshCw,
  Search,
  Terminal,
  Wrench,
  XCircle,
} from "lucide-react";
import type {
  ProgressSnapshot,
  RuntimeStatus,
  StoryState,
} from "../types/studio";
import {
  copyText,
  fetchStoryProgress,
  formatBytes,
  formatDuration,
  formatTimestamp,
} from "../api/client";
import { ProgressBar } from "../components/ProgressBar";

interface MonitorViewProps {
  storyKey: string;
  state: StoryState;
  runtime: RuntimeStatus | null;
  progress: ProgressSnapshot | null;
  sseState: "connected" | "connecting" | "disconnected";
  onRefreshRuntime: (force: boolean) => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

function statusBadgeClass(status?: string | null): string {
  const s = (status || "").toLowerCase();
  if (s === "completed" || s === "done" || s === "ok") return "badge-ok";
  if (s === "failed" || s === "error") return "badge-err";
  if (
    s === "running" ||
    s === "rendering" ||
    s === "uploading" ||
    s === "downloading" ||
    s === "bootstrapping" ||
    s === "provisioning_gpu" ||
    s === "stitching" ||
    s === "inspecting"
  ) {
    return "badge-cyan";
  }
  return "badge-muted";
}

export function MonitorView({
  storyKey,
  state,
  runtime,
  progress,
  sseState,
  onRefreshRuntime,
  onNotify,
}: MonitorViewProps) {
  const [refreshingRuntime, setRefreshingRuntime] = useState(false);

  // Terminal State
  const [logMode, setLogMode] = useState<"events" | "raw">("events");
  const [selectedLogName, setSelectedLogName] = useState<string>("");
  const [rawLogLines, setRawLogLines] = useState<string[]>([]);
  const [rawLogMeta, setRawLogMeta] = useState<{ size?: number; mtime?: string | number } | null>(null);
  const [logSearch, setLogSearch] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const terminalRef = useRef<HTMLDivElement | null>(null);

  // Safe CLI Render Command Builder state
  const [cliBackend, setCliBackend] = useState<string>(state.backend || "colab_h3");
  const [cliGpu, setCliGpu] = useState<string>("G4");
  const [cliTurbo, setCliTurbo] = useState<boolean>(Boolean(state.turbo));
  const [cliSkipExisting, setCliSkipExisting] = useState<boolean>(true);
  const [cliAutoStop, setCliAutoStop] = useState<boolean>(true);
  const [cliShots, setCliShots] = useState<string[]>([]);

  useEffect(() => {
    setSelectedLogName("");
    setRawLogLines([]);
    setRawLogMeta(null);
    setCliShots([]);
    setCliBackend(state.backend || "colab_h3");
    setCliTurbo(Boolean(state.turbo));
  }, [storyKey, state.backend, state.turbo]);

  const rp = progress?.render_progress || state.render_progress || null;
  const localJob = progress?.active_local_job || null;

  const logFiles = useMemo(() => {
    const raw = progress?.log_files || state.logs || [];
    return raw.map((f) => (typeof f === "string" ? { name: f } : f));
  }, [progress?.log_files, state.logs]);

  useEffect(() => {
    if (logMode !== "raw") return;
    const target = selectedLogName || logFiles[0]?.name || "";
    if (!target) {
      setRawLogLines([]);
      return;
    }
    if (target !== selectedLogName) {
      setSelectedLogName(target);
      return;
    }
    if (progress?.selected_log && progress.selected_log.name === target) {
      setRawLogLines(progress.selected_log.lines || []);
      setRawLogMeta({
        size: progress.selected_log.size_bytes,
        mtime: progress.selected_log.mtime,
      });
      return;
    }
    let cancelled = false;
    fetchStoryProgress(storyKey, target)
      .then((snap) => {
        if (cancelled) return;
        setRawLogLines(snap.selected_log?.lines || []);
        setRawLogMeta(
          snap.selected_log
            ? { size: snap.selected_log.size_bytes, mtime: snap.selected_log.mtime }
            : null
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [logMode, selectedLogName, logFiles, storyKey, progress]);

  const displayedEvents = useMemo(() => {
    const events = rp?.recent_events || [];
    const q = logSearch.trim().toLowerCase();
    if (!q) return events;
    return events.filter((ev) =>
      `${ev.shot_id || ""} ${ev.level || ""} ${ev.message}`.toLowerCase().includes(q)
    );
  }, [rp?.recent_events, logSearch]);

  const displayedRawLines = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return rawLogLines;
    return rawLogLines.filter((line) => line.toLowerCase().includes(q));
  }, [rawLogLines, logSearch]);

  useEffect(() => {
    if (!autoScroll || !terminalRef.current) return;
    terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
  }, [displayedEvents.length, displayedRawLines.length, autoScroll, logMode]);

  const builtCliCommand = useMemo(() => {
    const parts = ["uv run cineforge render", state.storyboard_path];
    if (cliBackend) parts.push(`--backend ${cliBackend}`);
    if (cliBackend === "colab_h3" && cliGpu) parts.push(`--gpu ${cliGpu}`);
    if (cliTurbo) parts.push("--turbo");
    if (cliSkipExisting) parts.push("--skip-existing");
    if (cliBackend === "colab_h3" && cliAutoStop) parts.push("--auto-stop");
    if (cliShots.length > 0) parts.push(`--shots ${cliShots.join(",")}`);
    return parts.join(" ");
  }, [state.storyboard_path, cliBackend, cliGpu, cliTurbo, cliSkipExisting, cliAutoStop, cliShots]);

  const toggleCliShot = (sid: string) => {
    setCliShots((prev) =>
      prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid]
    );
  };

  const isRunning = Boolean(
    rp &&
      ["running", "provisioning_gpu", "bootstrapping", "rendering", "stitching", "inspecting"].includes(
        (rp.status || "").toLowerCase()
      )
  );

  const progressPercent = useMemo(() => {
    if (!rp) return 0;
    if (typeof rp.percent === "number" && Number.isFinite(rp.percent)) {
      if (isRunning && rp.percent === 0 && (!rp.completed_shots || rp.completed_shots === 0)) {
        return null; // indeterminate during cold boot / GPU provisioning
      }
      return rp.percent;
    }
    if (isRunning) return null;
    return rp.status === "completed" ? 100 : 0;
  }, [rp, isRunning]);

  const colabActiveCount = useMemo(() => {
    const a = runtime?.colab?.active_sessions;
    if (Array.isArray(a)) return a.length;
    if (typeof a === "number") return a;
    return 0;
  }, [runtime?.colab?.active_sessions]);

  const shotProgressEntries = useMemo(() => {
    const map = rp?.shots || {};
    return Object.entries(map);
  }, [rp?.shots]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Runtime Health Cards */}
      <section>
        <div className="panel-head">
          <h3 className="panel-title">
            <Cpu size={16} style={{ color: "var(--cf-cyan)" }} /> 运行时环境与云端状态
          </h3>
          <div className="pill-group">
            <span className="muted tnum" style={{ fontSize: 12 }}>
              检查时间: {formatTimestamp(runtime?.checked_at)}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              disabled={refreshingRuntime}
              onClick={async () => {
                setRefreshingRuntime(true);
                try {
                  await onRefreshRuntime(true);
                  onNotify("已刷新运行环境状态");
                } finally {
                  setRefreshingRuntime(false);
                }
              }}
            >
              <RefreshCw size={13} /> {refreshingRuntime ? "检测中…" : "手动刷新"}
            </button>
          </div>
        </div>

        <div className="health-grid">
          <article className="health-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                <Cloud size={15} style={{ color: "var(--cf-cyan)" }} /> Google Colab GPU
              </span>
              {runtime?.colab?.authenticated ? (
                <span className="badge badge-ok">
                  <CheckCircle2 size={11} /> 已授权
                </span>
              ) : (
                <span className="badge badge-err">
                  <XCircle size={11} /> 未授权
                </span>
              )}
            </div>
            <div className="tnum" style={{ fontSize: 12.5, color: "var(--cf-text-secondary)" }}>
              活跃 GPU 会话: <strong>{colabActiveCount}</strong>
            </div>
            <div className="muted" style={{ fontSize: 11.5 }}>
              {runtime?.colab?.reason || runtime?.colab?.sessions_raw || "非阻塞检测完成"}
            </div>
          </article>

          <article className="health-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                <Activity size={15} style={{ color: "var(--cf-amber)" }} /> 火山方舟 Ark API
              </span>
              {runtime?.volcengine?.configured ? (
                <span className="badge badge-ok">
                  <CheckCircle2 size={11} /> 已配置
                </span>
              ) : (
                <span className="badge badge-muted">未配置</span>
              )}
            </div>
            <div className="mono muted" style={{ fontSize: 11.5 }}>
              {runtime?.volcengine?.endpoint_hint || "ARK_API_KEY 未设置"}
            </div>
          </article>

          <article className="health-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                <Box size={15} style={{ color: "var(--cf-cyan)" }} /> 本地 Blender
              </span>
              {runtime?.blender?.installed ? (
                <span className="badge badge-ok">
                  <CheckCircle2 size={11} /> 可用
                </span>
              ) : (
                <span className="badge badge-amber">未安装</span>
              )}
            </div>
            <div className="tnum" style={{ fontSize: 12.5, color: "var(--cf-text-secondary)" }}>
              {runtime?.blender?.version || "—"}
            </div>
            <div className="mono muted" style={{ fontSize: 11, overflow: "hidden", textOverflow: "ellipsis" }}>
              {runtime?.blender?.path || "未检测到 blender 可执行文件"}
            </div>
          </article>

          <article className="health-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                <Database size={15} style={{ color: "var(--cf-keep)" }} /> 阿里云 PostgreSQL
              </span>
              {runtime?.database?.connected ? (
                <span className="badge badge-ok">
                  <CheckCircle2 size={11} /> 已连接
                </span>
              ) : runtime?.database?.configured ? (
                <span className="badge badge-err">连接失败</span>
              ) : (
                <span className="badge badge-muted">本地降级</span>
              )}
            </div>
            <div className="muted" style={{ fontSize: 11.5 }}>
              {runtime?.database?.connected
                ? `方言: ${runtime.database.dialect || "postgresql"} · 双写持久化`
                : runtime?.database?.error || "未设置 DATABASE_URL，使用本地 JSON 文件"}
            </div>
          </article>
        </div>
      </section>

      {/* Active Local Job Banner */}
      {localJob && localJob.status && (
        <section className="panel" style={{ borderColor: "var(--cf-cyan-border)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 8 }}>
            <div className="pill-group">
              <Wrench size={15} style={{ color: "var(--cf-cyan)" }} />
              <strong>本地任务：{localJob.action || "job"}</strong>
              <span className={`badge ${statusBadgeClass(localJob.status)}`}>{localJob.status}</span>
            </div>
            <span className="muted tnum" style={{ fontSize: 11.5 }}>
              {formatTimestamp(localJob.started_at)}
            </span>
          </div>
          <ProgressBar
            percent={localJob.status === "running" ? null : localJob.status === "completed" ? 100 : 0}
            label={localJob.message || localJob.error || "执行本地作业"}
          />
        </section>
      )}

      {/* Live Render Progress Card */}
      <section className="panel">
        <div className="panel-head">
          <div className="pill-group">
            <h3 className="panel-title">
              <Activity size={16} style={{ color: "var(--cf-cyan)" }} /> 实时渲染进度
            </h3>
            <span className={`badge ${statusBadgeClass(rp?.status || "idle")}`}>
              {rp?.status || "空闲 idle"}
            </span>
            {rp?.phase && <span className="badge badge-amber">{rp.phase}</span>}
            <span className={`badge ${sseState === "connected" ? "badge-ok" : "badge-amber"}`}>
              SSE {sseState === "connected" ? "实时推送中" : "重连中"}
            </span>
          </div>
          {rp?.run_id && (
            <span className="mono muted" style={{ fontSize: 11.5 }}>
              run_id: {rp.run_id}
            </span>
          )}
        </div>

        <ProgressBar
          percent={progressPercent}
          label={
            rp?.message ||
            (rp?.current_shot_id
              ? `当前处理镜头 ${rp.current_shot_id}`
              : "等待渲染任务启动")
          }
          detail={
            rp?.total_shots
              ? `${rp.completed_shots ?? 0}/${rp.total_shots} 镜`
              : undefined
          }
        />

        <div className="kpi-strip" style={{ marginTop: 14 }}>
          <div className="kpi-card">
            <div className="kpi-label">GPU / 显存</div>
            <div className="kpi-value tnum" style={{ fontSize: 15 }}>
              {rp?.gpu_name || rp?.gpu_requested || "—"}
            </div>
            <div className="kpi-sub tnum">
              {rp?.vram_gb ? `${rp.vram_gb.toFixed(1)} GB VRAM` : "等待分配"} ·{" "}
              {rp?.effective_quant || state.quant || "auto"}
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">当前镜头</div>
            <div className="kpi-value mono" style={{ fontSize: 15, color: "var(--cf-cyan)" }}>
              {rp?.current_shot_id || "—"}
            </div>
            <div className="kpi-sub tnum">
              更新于 {formatTimestamp(rp?.updated_at)}
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">后端引擎</div>
            <div className="kpi-value" style={{ fontSize: 15 }}>
              {rp?.backend || state.backend || "colab_h3"}
            </div>
            <div className="kpi-sub tnum">
              启动于 {formatTimestamp(rp?.started_at)}
            </div>
          </div>
        </div>

        {rp?.error && (
          <div
            style={{
              marginTop: 12,
              padding: "10px 12px",
              borderRadius: "var(--cf-radius-xs)",
              background: "var(--cf-reroll-soft)",
              border: "1px solid var(--cf-reroll-border)",
              color: "#fecaca",
              fontSize: 12.5,
            }}
          >
            <strong>异常错误：</strong> {rp.error}
          </div>
        )}

        {/* Per-shot Pipeline Status Table */}
        {shotProgressEntries.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <div className="muted" style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
              逐镜渲染管线状态
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>镜头 ID</th>
                    <th>状态</th>
                    <th>阶段</th>
                    <th>后端</th>
                    <th>耗时</th>
                    <th>Take</th>
                    <th>消息</th>
                  </tr>
                </thead>
                <tbody>
                  {shotProgressEntries.map(([sid, sp]) => (
                    <tr key={sid}>
                      <td className="mono" style={{ color: "var(--cf-cyan)", fontWeight: 600 }}>
                        {sid}
                      </td>
                      <td>
                        <span className={`badge ${statusBadgeClass(sp.status)}`}>{sp.status}</span>
                      </td>
                      <td className="muted">{sp.phase || "—"}</td>
                      <td className="muted">{sp.backend || "—"}</td>
                      <td className="tnum">{formatDuration(sp.elapsed_sec)}</td>
                      <td className="mono muted">{sp.take_id || "—"}</td>
                      <td style={{ color: "var(--cf-text-secondary)" }}>{sp.message || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Recent Runs History */}
        {progress?.recent_runs && progress.recent_runs.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <div className="muted" style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
              历史渲染记录 (Recent Runs)
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Run ID</th>
                    <th>状态</th>
                    <th>后端 / GPU</th>
                    <th>完成度</th>
                    <th>开始时间</th>
                    <th>结束时间</th>
                  </tr>
                </thead>
                <tbody>
                  {progress.recent_runs.map((run, idx) => (
                    <tr key={String(run.run_id || idx)}>
                      <td className="mono">{String(run.run_id || "—")}</td>
                      <td>
                        <span className={`badge ${statusBadgeClass(String(run.status || ""))}`}>
                          {String(run.status || "—")}
                        </span>
                      </td>
                      <td className="tnum">
                        {String(run.backend || "—")} · {String(run.gpu_name || run.gpu_requested || "—")}
                      </td>
                      <td className="tnum">
                        {run.completed_shots !== undefined && run.total_shots !== undefined
                          ? `${run.completed_shots}/${run.total_shots}`
                          : "—"}
                      </td>
                      <td className="tnum muted">{formatTimestamp(run.started_at as string)}</td>
                      <td className="tnum muted">{formatTimestamp(run.finished_at as string)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Live Log Terminal */}
      <section className="panel">
        <div className="panel-head">
          <div className="pill-group">
            <h3 className="panel-title">
              <Terminal size={15} style={{ color: "var(--cf-cyan)" }} /> 实时日志终端
            </h3>
            <button
              type="button"
              className={`pill-btn ${logMode === "events" ? "active" : ""}`}
              onClick={() => setLogMode("events")}
            >
              结构化事件 ({rp?.recent_events?.length || 0})
            </button>
            <button
              type="button"
              className={`pill-btn ${logMode === "raw" ? "active" : ""}`}
              onClick={() => setLogMode("raw")}
            >
              原始日志文件 ({logFiles.length})
            </button>
          </div>

          <div className="pill-group">
            {logMode === "raw" && logFiles.length > 0 && (
              <select
                className="select mono"
                style={{ fontSize: 12 }}
                value={selectedLogName}
                onChange={(e) => setSelectedLogName(e.target.value)}
                aria-label="选择日志文件"
              >
                {logFiles.map((lf) => (
                  <option key={lf.name} value={lf.name}>
                    {lf.name}
                    {lf.size_bytes !== undefined ? ` (${formatBytes(lf.size_bytes)})` : ""}
                  </option>
                ))}
              </select>
            )}
            <div className="search-box" style={{ minWidth: 180 }}>
              <Search size={13} />
              <input
                type="search"
                className="input"
                style={{ paddingTop: 5, paddingBottom: 5, fontSize: 12 }}
                placeholder="过滤日志关键词…"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
              />
            </div>
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                fontSize: 12,
                color: "var(--cf-muted)",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={autoScroll}
                onChange={(e) => setAutoScroll(e.target.checked)}
              />
              自动滚动
            </label>
          </div>
        </div>

        {logMode === "raw" && rawLogMeta && (
          <div className="muted tnum" style={{ fontSize: 11, marginBottom: 8 }}>
            文件大小 {formatBytes(rawLogMeta.size)} · 更新于 {formatTimestamp(rawLogMeta.mtime)}
          </div>
        )}

        <div ref={terminalRef} className="terminal-box">
          {logMode === "events" ? (
            displayedEvents.length > 0 ? (
              displayedEvents.map((ev, idx) => (
                <div
                  key={`${ev.ts || ev.created_at || idx}-${idx}`}
                  className={`terminal-line level-${(ev.level || "info").toLowerCase()}`}
                >
                  <span className="muted tnum">[{formatTimestamp(ev.ts || ev.created_at)}]</span>{" "}
                  {ev.shot_id && <span style={{ color: "var(--cf-cyan)" }}>[{ev.shot_id}]</span>}{" "}
                  <span>{ev.message}</span>
                </div>
              ))
            ) : (
              <div className="muted">暂无结构化渲染事件</div>
            )
          ) : displayedRawLines.length > 0 ? (
            displayedRawLines.map((line, idx) => (
              <div key={idx} className="terminal-line">
                {line}
              </div>
            ))
          ) : (
            <div className="muted">
              {logFiles.length === 0 ? "当前故事目录下尚无 *.log 日志文件" : "无匹配日志行"}
            </div>
          )}
        </div>
      </section>

      {/* Safe CLI Render Command Builder */}
      <section className="panel">
        <div className="panel-head">
          <h3 className="panel-title">
            <Terminal size={15} style={{ color: "var(--cf-amber)" }} /> 安全云端渲染命令生成器（只生成不自动扣费）
          </h3>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={async () => {
              const ok = await copyText(builtCliCommand);
              onNotify(ok ? "已复制渲染命令，请在终端确认后执行" : "复制失败", !ok);
            }}
          >
            <Copy size={13} /> 复制命令
          </button>
        </div>

        <div className="toolbar-bar" style={{ marginBottom: 12 }}>
          <div className="pill-group">
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
              <span className="muted">引擎</span>
              <select
                className="select"
                value={cliBackend}
                onChange={(e) => setCliBackend(e.target.value)}
              >
                <option value="colab_h3">colab_h3 (MiniMax-H3)</option>
                <option value="volcengine">volcengine (火山 Seedance)</option>
              </select>
            </label>

            {cliBackend === "colab_h3" && (
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                <span className="muted">GPU</span>
                <select className="select" value={cliGpu} onChange={(e) => setCliGpu(e.target.value)}>
                  <option value="G4">G4 (推荐)</option>
                  <option value="A100">A100</option>
                  <option value="H100">H100</option>
                  <option value="L4">L4</option>
                </select>
              </label>
            )}

            <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={cliTurbo}
                onChange={(e) => setCliTurbo(e.target.checked)}
              />
              --turbo
            </label>

            <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={cliSkipExisting}
                onChange={(e) => setCliSkipExisting(e.target.checked)}
              />
              --skip-existing
            </label>

            {cliBackend === "colab_h3" && (
              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={cliAutoStop}
                  onChange={(e) => setCliAutoStop(e.target.checked)}
                />
                --auto-stop
              </label>
            )}
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <div className="muted" style={{ fontSize: 11.5, marginBottom: 6 }}>
            可选：限定重拍镜头（不选则全片）
          </div>
          <div className="pill-group">
            {state.shots.map((s) => {
              const selected = cliShots.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`pill-btn mono ${selected ? "active" : ""}`}
                  style={{ fontSize: 11, padding: "3px 8px" }}
                  onClick={() => toggleCliShot(s.id)}
                >
                  {s.id}
                </button>
              );
            })}
            {cliShots.length > 0 && (
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => setCliShots([])}
              >
                清空选择
              </button>
            )}
          </div>
        </div>

        <div className="cli-preview">{builtCliCommand}</div>
      </section>
    </div>
  );
}
