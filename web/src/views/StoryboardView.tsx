import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Clapperboard,
  Code2,
  Copy,
  Eye,
  Film,
  Image as ImageIcon,
  Layers,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Volume2,
  Wrench,
} from "lucide-react";
import type {
  DecisionStatus,
  LightboxPayload,
  ShotState,
  StoryState,
} from "../types/studio";
import {
  copyText,
  fetchStoryFile,
  formatDuration,
  mediaUrl,
  postDecision,
  postPickTake,
  postStoryAction,
} from "../api/client";

interface StoryboardViewProps {
  storyKey: string;
  state: StoryState;
  onStateChange: (next: StoryState) => void;
  onRefreshState: () => Promise<void>;
  onOpenLightbox: (payload: LightboxPayload) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

type ShotFilter = "all" | "rendered" | "pending" | "reshoot" | "previs";
type StageKind = "render" | "shaded" | "depth";
type PromptTab = "raw" | "effective" | "continuity" | "payload";

const DECISION_OPTIONS: Array<{ key: DecisionStatus; label: string }> = [
  { key: "keep", label: "保留 Keep" },
  { key: "fix_in_post", label: "后期修 Fix" },
  { key: "reroll", label: "抽卡 Re-roll" },
  { key: "rewrite", label: "改写 Rewrite" },
];

function basename(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
}

function isAudioPath(path: string): boolean {
  return /\.(wav|mp3|m4a|flac|ogg|aac)$/i.test(path);
}

function isVideoPath(path: string): boolean {
  return /\.(mp4|mov|webm|mkv)$/i.test(path);
}

interface ShotCardProps {
  storyKey: string;
  shot: ShotState;
  lazyVideoPreload: boolean;
  decision: { status: DecisionStatus; note: string };
  onPickTake: (shotId: string, takeId: string) => Promise<void>;
  onSaveDecision: (shotId: string, status: DecisionStatus, note: string) => Promise<void>;
  onOpenLightbox: (payload: LightboxPayload) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

function ShotCard({
  storyKey,
  shot,
  lazyVideoPreload,
  decision,
  onPickTake,
  onSaveDecision,
  onOpenLightbox,
  onNotify,
}: ShotCardProps) {
  const defaultStage: StageKind = shot.rendered
    ? "render"
    : shot.previs_shaded_rel
      ? "shaded"
      : shot.previs_depth_rel
        ? "depth"
        : "render";

  const [stage, setStage] = useState<StageKind>(defaultStage);
  const [promptTab, setPromptTab] = useState<PromptTab>("raw");
  const [selectedTake, setSelectedTake] = useState<string>(
    shot.active_take || shot.takes?.[0]?.take_id || ""
  );
  const [noteDraft, setNoteDraft] = useState<string>(decision.note || "");

  useEffect(() => {
    setSelectedTake(shot.active_take || shot.takes?.[0]?.take_id || "");
  }, [shot.active_take, shot.takes]);

  useEffect(() => {
    setNoteDraft(decision.note || "");
  }, [decision.note]);
  const [payloadText, setPayloadText] = useState<string | null>(null);
  const [payloadLoading, setPayloadLoading] = useState(false);
  const [picking, setPicking] = useState(false);

  const payloadRel = shot.comfy_prompt_rel || shot.volc_request_rel || null;

  const activeVideoUrl = useMemo(() => {
    if (stage === "render" && shot.rendered) {
      return mediaUrl(storyKey, shot.render_rel, shot.active_take || shot.probe?.duration || shot.duration_sec);
    }
    if (stage === "shaded" && shot.previs_shaded_rel) {
      return mediaUrl(storyKey, shot.previs_shaded_rel);
    }
    if (stage === "depth" && shot.previs_depth_rel) {
      return mediaUrl(storyKey, shot.previs_depth_rel);
    }
    return null;
  }, [stage, storyKey, shot]);

  const videoPosterUrl = useMemo(() => {
    const posterRel =
      stage === "render"
        ? shot.review_contact_rel || shot.first_frame || shot.guides?.[0]?.image || shot.previs_contact_rel
        : shot.previs_contact_rel || shot.first_frame || shot.guides?.[0]?.image;
    return posterRel ? mediaUrl(storyKey, posterRel) : undefined;
  }, [stage, storyKey, shot]);

  const handleOpenPayloadTab = async () => {
    setPromptTab("payload");
    if (!payloadRel || payloadText !== null || payloadLoading) return;
    setPayloadLoading(true);
    try {
      const file = await fetchStoryFile(storyKey, payloadRel);
      setPayloadText(file.content);
    } catch (err) {
      setPayloadText(`加载载荷失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setPayloadLoading(false);
    }
  };

  const handleOpenScript = async (relPath: string) => {
    try {
      const file = await fetchStoryFile(storyKey, relPath);
      onOpenLightbox({
        kind: "text",
        title: `Blender 脚本 · ${basename(relPath)}`,
        subtitle: relPath,
        textContent: file.content,
        truncated: file.truncated,
      });
    } catch (err) {
      onNotify(`读取脚本失败: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  };

  const currentPromptContent = useMemo(() => {
    if (promptTab === "raw") return shot.prompt || "(空)";
    if (promptTab === "effective") return shot.effective_prompt || shot.prompt || "(暂无编译提示词)";
    if (promptTab === "continuity") return shot.continuity_note || "（无连戏备注）";
    if (payloadLoading) return "正在加载编译载荷 JSON…";
    if (!payloadRel) return "尚未生成编译载荷，可点击顶部「预检编译 Dry-Run」生成。";
    return payloadText ?? "";
  }, [promptTab, shot, payloadLoading, payloadRel, payloadText]);

  const materials = useMemo(() => {
    const items: Array<{
      key: string;
      tag: string;
      rel: string;
      kind: "image" | "video" | "audio" | "script";
    }> = [];
    if (shot.first_frame) {
      items.push({ key: `ff-${shot.first_frame}`, tag: "首帧 First", rel: shot.first_frame, kind: "image" });
    }
    if (shot.last_frame) {
      items.push({ key: `lf-${shot.last_frame}`, tag: "尾帧 Last", rel: shot.last_frame, kind: "image" });
    }
    (shot.ref_images || []).forEach((rel, idx) => {
      items.push({ key: `pic-${idx}-${rel}`, tag: `<Picture ${idx + 1}>`, rel, kind: "image" });
    });
    (shot.guides || []).forEach((g, idx) => {
      items.push({
        key: `guide-${idx}-${g.image}`,
        tag: `Guide f=${g.frame_idx}`,
        rel: g.image,
        kind: "image",
      });
    });
    (shot.ref_videos || []).forEach((rel, idx) => {
      items.push({
        key: `rv-${idx}-${rel}`,
        tag: shot.use_ref_video_audio ? `<Video/Audio ${idx + 1}>` : `<Video ${idx + 1}>`,
        rel,
        kind: isAudioPath(rel) ? "audio" : "video",
      });
    });
    if (shot.control_video) {
      const pct =
        shot.control_start_percent !== undefined && shot.control_end_percent !== undefined
          ? ` ${Math.round((shot.control_start_percent ?? 0) * 100)}-${Math.round((shot.control_end_percent ?? 1) * 100)}%`
          : "";
      items.push({
        key: `ctrl-${shot.control_video}`,
        tag: `ControlNet${pct}`,
        rel: shot.control_video,
        kind: isVideoPath(shot.control_video) ? "video" : "image",
      });
    }
    if (shot.dialogue_audio) {
      items.push({
        key: `aud-${shot.dialogue_audio}`,
        tag: `对白音频 (${shot.dialogue_audio_mode || "reuse"})`,
        rel: shot.dialogue_audio,
        kind: "audio",
      });
    }
    if (shot.blender_script) {
      items.push({
        key: `py-${shot.blender_script}`,
        tag: "Blender 脚本",
        rel: shot.blender_script,
        kind: "script",
      });
    }
    return items;
  }, [shot]);

  const handleCopyPrompt = async () => {
    const ok = await copyText(currentPromptContent);
    onNotify(ok ? `已复制 ${shot.id} 文本` : "复制失败", !ok);
  };

  const reviewMetricsSummary = useMemo(() => {
    if (!shot.review_metrics || typeof shot.review_metrics !== "object") return [];
    const entries: string[] = [];
    const m = shot.review_metrics as Record<string, unknown>;
    if (typeof m.avg_motion_mae === "number") entries.push(`运动 MAE ${m.avg_motion_mae.toFixed(1)}`);
    if (typeof m.mean_luma === "number") entries.push(`亮度 ${m.mean_luma.toFixed(0)}`);
    if (Array.isArray(m.anomalies) && m.anomalies.length > 0) {
      entries.push(`异常 ${m.anomalies.length} 项`);
    }
    return entries;
  }, [shot.review_metrics]);

  return (
    <article className="shot-card">
      <div className="shot-card-header">
        <div className="shot-id-block">
          <span className="shot-id-label">{shot.id}</span>
          <span className="badge badge-cyan">{shot.mode}</span>
          {shot.effective_backend && (
            <span className="badge">{shot.effective_backend}</span>
          )}
          <span className="badge tnum">
            {shot.duration_sec.toFixed(1)}s
            {shot.aligned_frames ? ` · ${shot.aligned_frames}f` : ""}
          </span>
          {shot.chain_from_previous && (
            <span className="badge badge-amber">尾帧接力</span>
          )}
          {shot.location && <span className="badge badge-muted">@{shot.location}</span>}
          {(shot.characters || []).map((cid) => (
            <span key={cid} className="badge badge-purple">
              {cid}
            </span>
          ))}
        </div>
        <div className="tnum muted" style={{ fontSize: 12 }}>
          {shot.rendered ? (
            <span className="badge badge-ok">
              <CheckCircle2 size={12} /> 已渲染
            </span>
          ) : (
            <span className="badge badge-muted">待渲染</span>
          )}
        </div>
      </div>

      <div className="shot-stage-layout">
        {/* Left: Video Stage & Takes */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="media-stage">
            <div className="media-stage-tabs">
              <div className="stage-tab-group">
                <button
                  type="button"
                  className={`stage-tab ${stage === "render" ? "active" : ""}`}
                  onClick={() => setStage("render")}
                >
                  成片 Render
                </button>
                {shot.previs_shaded_rel && (
                  <button
                    type="button"
                    className={`stage-tab ${stage === "shaded" ? "active" : ""}`}
                    onClick={() => setStage("shaded")}
                  >
                    3D 白模 Shaded
                  </button>
                )}
                {shot.previs_depth_rel && (
                  <button
                    type="button"
                    className={`stage-tab ${stage === "depth" ? "active" : ""}`}
                    onClick={() => setStage("depth")}
                  >
                    3D 深度 Depth
                  </button>
                )}
              </div>
              {activeVideoUrl && (
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() =>
                    onOpenLightbox({
                      kind: "video",
                      title: `${shot.id} · ${
                        stage === "render" ? "成片" : stage === "shaded" ? "3D 白模" : "3D 深度"
                      }`,
                      subtitle:
                        stage === "render"
                          ? shot.render_rel
                          : stage === "shaded"
                            ? shot.previs_shaded_rel || ""
                            : shot.previs_depth_rel || "",
                      url: activeVideoUrl,
                    })
                  }
                >
                  <Eye size={12} /> 放大
                </button>
              )}
            </div>

            <div className="media-stage-viewport">
              {activeVideoUrl ? (
                <video
                  key={activeVideoUrl}
                  src={activeVideoUrl}
                  poster={videoPosterUrl}
                  controls
                  preload={lazyVideoPreload ? "none" : "metadata"}
                  playsInline
                />
              ) : (
                <div className="media-empty-placeholder">
                  <Film size={24} />
                  <span>当前镜头尚未渲染成片</span>
                  {shot.previs_shaded_rel && (
                    <button
                      type="button"
                      className="btn btn-xs btn-primary"
                      onClick={() => setStage("shaded")}
                    >
                      <Play size={11} /> 查看 3D 预演
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="media-probe-bar tnum">
              {shot.probe && stage === "render" ? (
                <>
                  <span>
                    {shot.probe.width && shot.probe.height
                      ? `${shot.probe.width}×${shot.probe.height}`
                      : "MP4"}
                    {shot.probe.fps ? ` · ${Number(shot.probe.fps).toFixed(0)}fps` : ""}
                  </span>
                  <span>
                    实测 {typeof shot.probe.duration === "number" ? `${shot.probe.duration.toFixed(2)}s` : "—"}
                    {shot.probe.has_audio ? " · 含音频" : " · 无音轨"}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    目标 {formatDuration(shot.effective_duration_sec || shot.duration_sec)}
                  </span>
                  <span>
                    {shot.steps ? `${shot.steps} steps` : ""}
                    {shot.seed !== null && shot.seed !== undefined ? ` · seed ${shot.seed}` : ""}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Take Switcher */}
          {shot.takes && shot.takes.length > 0 && (
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <select
                className="select tnum"
                style={{ flex: 1, fontSize: 12 }}
                value={selectedTake}
                onChange={(e) => setSelectedTake(e.target.value)}
                aria-label={`${shot.id} 选择 Take`}
              >
                {shot.takes.map((t) => (
                  <option key={t.take_id} value={t.take_id}>
                    {t.take_id}
                    {t.take_id === shot.active_take ? " [当前]" : ""}
                    {typeof t.duration_sec === "number" ? ` (${t.duration_sec.toFixed(1)}s)` : ""}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={picking || !selectedTake || selectedTake === shot.active_take}
                onClick={async () => {
                  if (!selectedTake) return;
                  setPicking(true);
                  try {
                    await onPickTake(shot.id, selectedTake);
                  } finally {
                    setPicking(false);
                  }
                }}
              >
                {picking ? "切换中…" : "设为当前 Take"}
              </button>
            </div>
          )}

          {/* Decision Buttons + Review Note */}
          <div className="decision-row">
            {DECISION_OPTIONS.map(({ key, label }) => {
              const active = decision.status === key;
              return (
                <button
                  key={key}
                  type="button"
                  className={`dec-btn ${active ? `active-${key}` : ""}`}
                  onClick={() => onSaveDecision(shot.id, active ? "" : key, noteDraft)}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <input
            type="text"
            className="input"
            placeholder="审片备注（失焦或回车自动保存）…"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={() => {
              if (noteDraft !== (decision.note || "")) {
                void onSaveDecision(shot.id, decision.status, noteDraft);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                (e.target as HTMLInputElement).blur();
              }
            }}
          />
        </div>

        {/* Right: Input Materials Strip + Prompt Inspector Tabs */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
          {materials.length > 0 && (
            <div className="materials-strip">
              <div className="strip-label">
                <span>输入参考物料 ({materials.length})</span>
                {shot.ref_image_size && (
                  <span className="mono" style={{ fontSize: 10 }}>
                    ref_size={shot.ref_image_size}
                  </span>
                )}
              </div>
              <div className="materials-list">
                {materials.map((m) => {
                  const url = mediaUrl(storyKey, m.rel);
                  return (
                    <button
                      key={m.key}
                      type="button"
                      className="material-chip"
                      title={`${m.tag}: ${m.rel}`}
                      onClick={() => {
                        if (m.kind === "script") {
                          void handleOpenScript(m.rel);
                        } else {
                          onOpenLightbox({
                            kind: m.kind,
                            title: `${shot.id} · ${m.tag}`,
                            subtitle: m.rel,
                            url,
                          });
                        }
                      }}
                    >
                      <div className="material-chip-thumb">
                        {m.kind === "image" ? (
                          <img src={url} alt={m.tag} loading="lazy" />
                        ) : m.kind === "video" ? (
                          <Film size={20} />
                        ) : m.kind === "audio" ? (
                          <Volume2 size={20} />
                        ) : (
                          <Code2 size={20} />
                        )}
                      </div>
                      <span className="material-chip-tag">{m.tag}</span>
                      <span className="material-chip-name mono">{basename(m.rel)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Prompt Inspector Tabs */}
          <div className="prompt-box">
            <div className="prompt-tabs">
              <div className="stage-tab-group">
                <button
                  type="button"
                  className={`stage-tab ${promptTab === "raw" ? "active" : ""}`}
                  onClick={() => setPromptTab("raw")}
                >
                  原始提示词
                </button>
                <button
                  type="button"
                  className={`stage-tab ${promptTab === "effective" ? "active" : ""}`}
                  onClick={() => setPromptTab("effective")}
                >
                  编译后 Effective
                </button>
                <button
                  type="button"
                  className={`stage-tab ${promptTab === "continuity" ? "active" : ""}`}
                  onClick={() => setPromptTab("continuity")}
                >
                  连戏备注
                </button>
                <button
                  type="button"
                  className={`stage-tab ${promptTab === "payload" ? "active" : ""}`}
                  onClick={() => void handleOpenPayloadTab()}
                >
                  载荷 JSON
                </button>
              </div>
              <button type="button" className="btn btn-xs" onClick={handleCopyPrompt}>
                <Copy size={11} /> 复制
              </button>
            </div>
            <pre className="prompt-pre">{currentPromptContent}</pre>
          </div>
        </div>
      </div>

      {/* Footer: Lint Badges & QC Contact Sheet */}
      <div className="qc-row">
        <div className="pill-group">
          {shot.lint && shot.lint.length > 0 ? (
            shot.lint.map((f, idx) => (
              <span
                key={`${f.rule_id}-${idx}`}
                className={`badge ${
                  f.severity === "error"
                    ? "badge-err"
                    : f.severity === "warning"
                      ? "badge-amber"
                      : "badge-muted"
                }`}
                title={`${f.message}${f.suggestion ? ` | 建议: ${f.suggestion}` : ""}`}
              >
                <AlertTriangle size={11} /> {f.rule_id}
              </span>
            ))
          ) : (
            <span className="badge badge-ok">Lint 通过</span>
          )}
          {reviewMetricsSummary.map((txt) => (
            <span key={txt} className="badge badge-muted tnum">
              {txt}
            </span>
          ))}
        </div>

        <div className="pill-group">
          {shot.previs_contact_rel && (
            <button
              type="button"
              className="qc-contact-btn"
              onClick={() =>
                onOpenLightbox({
                  kind: "image",
                  title: `${shot.id} · 3D 预演抽帧拼图`,
                  subtitle: shot.previs_contact_rel || "",
                  url: mediaUrl(storyKey, shot.previs_contact_rel!),
                })
              }
            >
              <img src={mediaUrl(storyKey, shot.previs_contact_rel)} alt="" loading="lazy" />
              <span>3D 拼图</span>
            </button>
          )}
          {shot.review_contact_rel && (
            <button
              type="button"
              className="qc-contact-btn"
              onClick={() =>
                onOpenLightbox({
                  kind: "image",
                  title: `${shot.id} · 视觉质检抽帧拼图`,
                  subtitle: shot.review_contact_rel || "",
                  url: mediaUrl(storyKey, shot.review_contact_rel!),
                })
              }
            >
              <img src={mediaUrl(storyKey, shot.review_contact_rel)} alt="" loading="lazy" />
              <span>QC 拼图</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export function StoryboardView({
  storyKey,
  state,
  onStateChange,
  onRefreshState,
  onOpenLightbox,
  onNotify,
}: StoryboardViewProps) {
  const [filter, setFilter] = useState<ShotFilter>("all");
  const [search, setSearch] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const stats = useMemo(() => {
    const total = state.shots.length;
    const rendered = state.shots.filter((s) => s.rendered).length;
    const previs = state.shots.filter(
      (s) => Boolean(s.previs_shaded_rel || s.previs_depth_rel || s.blender_script)
    ).length;
    const reshoot = state.shots.filter((s) => {
      const st = state.decisions?.[s.id]?.status;
      return st === "reroll" || st === "rewrite";
    }).length;
    const totalSec = state.shots.reduce(
      (acc, s) => acc + (s.effective_duration_sec ?? s.duration_sec ?? 0),
      0
    );
    return { total, rendered, pending: total - rendered, previs, reshoot, totalSec };
  }, [state.shots, state.decisions]);

  const filteredShots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.shots.filter((shot) => {
      if (filter === "rendered" && !shot.rendered) return false;
      if (filter === "pending" && shot.rendered) return false;
      if (filter === "previs" && !shot.previs_shaded_rel && !shot.previs_depth_rel && !shot.blender_script) {
        return false;
      }
      if (filter === "reshoot") {
        const st = state.decisions?.[shot.id]?.status;
        if (st !== "reroll" && st !== "rewrite") return false;
      }
      if (!q) return true;
      const haystack = [
        shot.id,
        shot.mode,
        shot.prompt,
        shot.effective_prompt,
        shot.continuity_note,
        shot.location,
        ...(shot.characters || []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [state.shots, state.decisions, filter, search]);

  const handleAction = async (
    action: "dry-run" | "previs" | "inspect",
    label: string
  ) => {
    setBusyAction(action);
    try {
      await postStoryAction(storyKey, action);
      onNotify(`已启动本地任务：${label}`);
      window.setTimeout(() => {
        void onRefreshState();
      }, 1500);
    } catch (err) {
      onNotify(`${label} 启动失败: ${err instanceof Error ? err.message : String(err)}`, true);
    } finally {
      setBusyAction(null);
    }
  };

  const handlePickTake = async (shotId: string, takeId: string) => {
    try {
      const next = await postPickTake(storyKey, shotId, takeId);
      onStateChange(next);
      onNotify(`已将 ${shotId} 切换至 ${takeId}`);
    } catch (err) {
      onNotify(`切换 Take 失败: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  };

  const handleSaveDecision = async (shotId: string, status: DecisionStatus, note: string) => {
    try {
      const res = await postDecision(storyKey, shotId, status, note);
      onStateChange({
        ...state,
        decisions: res.decisions,
        reshoot_command: res.reshoot_command,
      });
      onNotify(`已保存 ${shotId} 审片标记`);
    } catch (err) {
      onNotify(`保存审片标记失败: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  };

  const est = state.estimate;
  const valErrors = state.validation?.errors?.length ?? 0;
  const valWarnings = state.validation?.warnings?.length ?? 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* KPI Strip */}
      <section className="kpi-strip" aria-label="故事总览指标">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>总镜头数</span>
            <Clapperboard size={14} style={{ color: "var(--cf-cyan)" }} />
          </div>
          <div className="kpi-value tnum">{stats.total}</div>
          <div className="kpi-sub tnum">
            {state.aspect || "—"} · {state.fps || 24} fps · {state.dimensions ? `${state.dimensions[0]}×${state.dimensions[1]}` : ""}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>预计成片时长</span>
            <Film size={14} style={{ color: "var(--cf-cyan)" }} />
          </div>
          <div className="kpi-value tnum">{formatDuration(stats.totalSec)}</div>
          <div className="kpi-sub tnum">
            默认后端 {state.backend || "colab_h3"} · {state.quant || "auto"}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>已渲染进度</span>
            <CheckCircle2 size={14} style={{ color: "var(--cf-keep)" }} />
          </div>
          <div className="kpi-value tnum">
            {stats.rendered} / {stats.total}
          </div>
          <div className="kpi-sub tnum">
            含 3D 预演 {stats.previs} 镜 · 待重拍 {stats.reshoot} 镜
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>预估算力 / 费用</span>
            <Sparkles size={14} style={{ color: "var(--cf-amber)" }} />
          </div>
          <div className="kpi-value tnum" style={{ fontSize: 17 }}>
            {est?.colab_shots ? `${est.colab_est_cu ?? 0} CU` : ""}
            {est?.colab_shots && est?.volc_shots ? " + " : ""}
            {est?.volc_shots ? `¥${est.volc_est_cny ?? 0}` : ""}
            {!est?.colab_shots && !est?.volc_shots ? "—" : ""}
          </div>
          <div className="kpi-sub tnum">
            {est?.colab_shots ? `Colab ${est.gpu || "G4"} ~${est.colab_est_minutes ?? 0}m` : ""}
            {est?.colab_shots && est?.volc_shots ? " · " : ""}
            {est?.volc_shots ? `火山 ${est.volc_shots} 镜` : ""}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Lint & 校验状态</span>
            <AlertTriangle
              size={14}
              style={{
                color:
                  state.lint.error_count > 0 || valErrors > 0
                    ? "var(--cf-reroll)"
                    : state.lint.warning_count > 0 || valWarnings > 0
                      ? "var(--cf-amber)"
                      : "var(--cf-keep)",
              }}
            />
          </div>
          <div className="kpi-value tnum" style={{ fontSize: 17 }}>
            {state.lint.error_count + valErrors} 错误 · {state.lint.warning_count + valWarnings} 警告
          </div>
          <div className="kpi-sub tnum">
            Lint Info {state.lint.info_count} 项
          </div>
        </div>
      </section>

      {/* Validation Alert if any */}
      {(valErrors > 0 || valWarnings > 0) && (
        <section className="panel" style={{ borderColor: valErrors > 0 ? "var(--cf-reroll-border)" : "var(--cf-amber-border)" }}>
          <div className="panel-head" style={{ marginBottom: 8 }}>
            <h3 className="panel-title" style={{ fontSize: 13 }}>
              <AlertTriangle size={15} style={{ color: valErrors > 0 ? "var(--cf-reroll)" : "var(--cf-amber)" }} />
              Storyboard 校验提示
            </h3>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            {(state.validation?.errors || []).map((e, i) => (
              <div key={`ve-${i}`} style={{ color: "#fca5a5" }}>
                [ERROR] {e}
              </div>
            ))}
            {(state.validation?.warnings || []).map((w, i) => (
              <div key={`vw-${i}`} style={{ color: "#fcd34d" }}>
                [WARN] {w}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Local Quick Actions + Filter & Search Toolbar */}
      <section className="toolbar-bar">
        <div className="pill-group" role="tablist" aria-label="镜头筛选">
          {(
            [
              ["all", `全部 (${stats.total})`],
              ["rendered", `已渲染 (${stats.rendered})`],
              ["pending", `待渲染 (${stats.pending})`],
              ["reshoot", `需重拍 (${stats.reshoot})`],
              ["previs", `含 3D 预演 (${stats.previs})`],
            ] as Array<[ShotFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`pill-btn tnum ${filter === key ? "active" : ""}`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="pill-group">
          <div className="search-box">
            <Search size={14} />
            <input
              type="search"
              className="input"
              placeholder="搜索镜头 ID / 提示词 / 角色…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busyAction !== null}
            onClick={() => void handleAction("dry-run", "预检编译 Dry-Run")}
          >
            <Wrench size={14} /> {busyAction === "dry-run" ? "执行中…" : "预检编译 Dry-Run"}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busyAction !== null}
            onClick={() => void handleAction("previs", "生成 3D 预演")}
          >
            <Box size={14} /> {busyAction === "previs" ? "执行中…" : "生成 3D 预演"}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busyAction !== null}
            onClick={() => void handleAction("inspect", "刷新视觉质检")}
          >
            <RefreshCw size={14} /> {busyAction === "inspect" ? "执行中…" : "刷新视觉质检"}
          </button>
        </div>
      </section>

      {/* Shots Grid */}
      {filteredShots.length > 0 ? (
        <section className="shots-grid">
          {filteredShots.map((shot) => (
            <ShotCard
              key={`${storyKey}-${shot.id}`}
              storyKey={storyKey}
              shot={shot}
              lazyVideoPreload={filteredShots.length > 6}
              decision={state.decisions?.[shot.id] || { status: "", note: "" }}
              onPickTake={handlePickTake}
              onSaveDecision={handleSaveDecision}
              onOpenLightbox={onOpenLightbox}
              onNotify={onNotify}
            />
          ))}
        </section>
      ) : (
        <div className="empty-state">
          <ImageIcon size={26} style={{ marginBottom: 8 }} />
          <div>当前筛选条件下没有匹配的镜头</div>
        </div>
      )}

      {/* Sticky Reshoot CLI Command Bar */}
      <div className="reshoot-sticky" role="region" aria-label="局部重拍命令栏">
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
          <span className="badge badge-amber">
            <Layers size={12} /> 局部重拍命令
          </span>
          <code className="reshoot-code">
            {state.reshoot_command || "（将问题镜头标记为「抽卡 Re-roll」或「改写 Rewrite」后自动生成 --shots 重拍命令）"}
          </code>
        </div>
        <button
          type="button"
          className="btn btn-sm btn-amber"
          disabled={!state.reshoot_command}
          onClick={async () => {
            if (!state.reshoot_command) return;
            const ok = await copyText(state.reshoot_command);
            onNotify(ok ? "已复制重拍 CLI 命令" : "复制失败", !ok);
          }}
        >
          <Copy size={13} /> 复制命令
        </button>
      </div>
    </div>
  );
}
