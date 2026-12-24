import { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Code2,
  Copy,
  FileText,
  Film,
  Image as ImageIcon,
  MapPin,
  Pause,
  Play,
  RotateCcw,
  Search,
  Users,
  Volume2,
} from "lucide-react";
import type { AssetEntry, LightboxPayload, ShotState, StoryState } from "../types/studio";
import {
  assetDisplayName,
  assetRelPath,
  copyText,
  fetchStoryFile,
  formatBytes,
  mediaUrl,
} from "../api/client";

interface AssetsPrevisViewProps {
  storyKey: string;
  state: StoryState;
  onOpenLightbox: (payload: LightboxPayload) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

type AssetsSubTab = "cast" | "assets" | "previs" | "docs";
type AssetCategory = "all" | "characters" | "scenes" | "props" | "audio" | "keyframes" | "models3d" | "other";

function isImageFile(path: string): boolean {
  return /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(path);
}

function isAudioFile(path: string): boolean {
  return /\.(wav|mp3|m4a|flac|ogg|aac)$/i.test(path);
}

function isVideoFile(path: string): boolean {
  return /\.(mp4|mov|webm|mkv)$/i.test(path);
}

function PrevisShotCard({
  storyKey,
  shot,
  onOpenLightbox,
  onNotify,
}: {
  storyKey: string;
  shot: ShotState;
  onOpenLightbox: (payload: LightboxPayload) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}) {
  const shadedRef = useRef<HTMLVideoElement | null>(null);
  const depthRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);

  const toggleSyncPlay = () => {
    const v1 = shadedRef.current;
    const v2 = depthRef.current;
    const shouldPlay = (v1 ? v1.paused : true) && (v2 ? v2.paused : true);
    if (shouldPlay) {
      if (v1 && v2) v2.currentTime = v1.currentTime;
      void v1?.play().catch(() => {});
      void v2?.play().catch(() => {});
      setPlaying(true);
    } else {
      v1?.pause();
      v2?.pause();
      setPlaying(false);
    }
  };

  const restartSync = () => {
    if (shadedRef.current) shadedRef.current.currentTime = 0;
    if (depthRef.current) depthRef.current.currentTime = 0;
  };

  const openScript = async () => {
    if (!shot.blender_script) return;
    try {
      const file = await fetchStoryFile(storyKey, shot.blender_script);
      onOpenLightbox({
        kind: "text",
        title: `${shot.id} · Blender 预演脚本`,
        subtitle: shot.blender_script,
        textContent: file.content,
        truncated: file.truncated,
      });
    } catch (err) {
      onNotify(`读取脚本失败: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  };

  return (
    <article className="panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="panel-head" style={{ marginBottom: 0 }}>
        <div className="pill-group">
          <span className="shot-id-label">{shot.id}</span>
          <span className="badge badge-cyan">{shot.mode}</span>
          <span className="badge tnum">{shot.duration_sec.toFixed(1)}s</span>
          {shot.blender_depth_near !== null && shot.blender_depth_far !== null && (
            <span className="badge tnum">
              Depth {shot.blender_depth_near}m → {shot.blender_depth_far}m
            </span>
          )}
          {shot.control_strength !== null && shot.control_strength !== undefined && (
            <span className="badge badge-amber tnum">
              ControlNet {shot.control_strength}
            </span>
          )}
        </div>
        <div className="pill-group">
          {(shot.previs_shaded_rel || shot.previs_depth_rel) && (
            <>
              <button type="button" className="btn btn-sm btn-primary" onClick={toggleSyncPlay}>
                {playing ? <Pause size={13} /> : <Play size={13} />}
                {playing ? "同步暂停" : "同步播放"}
              </button>
              <button type="button" className="btn btn-sm" onClick={restartSync} title="回到起点">
                <RotateCcw size={13} />
              </button>
            </>
          )}
          {shot.previs_contact_rel && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                onOpenLightbox({
                  kind: "image",
                  title: `${shot.id} · 3D 预演抽帧拼图`,
                  subtitle: shot.previs_contact_rel || "",
                  url: mediaUrl(storyKey, shot.previs_contact_rel!),
                })
              }
            >
              <ImageIcon size={13} /> 拼图
            </button>
          )}
          {shot.blender_script && (
            <button type="button" className="btn btn-sm" onClick={() => void openScript()}>
              <Code2 size={13} /> 查看脚本
            </button>
          )}
        </div>
      </div>

      <div className="previs-pair-grid">
        <div className="media-stage">
          <div className="media-stage-tabs">
            <span style={{ fontSize: 12, fontWeight: 600 }}>Shaded 白模视角</span>
            <span className="mono muted" style={{ fontSize: 11 }}>
              {shot.previs_shaded_rel || "未生成"}
            </span>
          </div>
          <div className="media-stage-viewport">
            {shot.previs_shaded_rel ? (
              <video
                ref={shadedRef}
                src={mediaUrl(storyKey, shot.previs_shaded_rel)}
                controls
                loop
                muted
                playsInline
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
              />
            ) : (
              <div className="media-empty-placeholder">暂无 Shaded 预演视频</div>
            )}
          </div>
        </div>

        <div className="media-stage">
          <div className="media-stage-tabs">
            <span style={{ fontSize: 12, fontWeight: 600 }}>Depth 深度通道</span>
            <span className="mono muted" style={{ fontSize: 11 }}>
              {shot.previs_depth_rel || "未生成"}
            </span>
          </div>
          <div className="media-stage-viewport">
            {shot.previs_depth_rel ? (
              <video
                ref={depthRef}
                src={mediaUrl(storyKey, shot.previs_depth_rel)}
                controls
                loop
                muted
                playsInline
              />
            ) : (
              <div className="media-empty-placeholder">暂无 Depth 深度视频</div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

export function AssetsPrevisView({
  storyKey,
  state,
  onOpenLightbox,
  onNotify,
}: AssetsPrevisViewProps) {
  const [subTab, setSubTab] = useState<AssetsSubTab>("cast");
  const [category, setCategory] = useState<AssetCategory>("all");
  const [search, setSearch] = useState("");
  const [selectedDoc, setSelectedDoc] = useState<string>("");
  const [docContent, setDocContent] = useState<string>("");
  const [docTruncated, setDocTruncated] = useState(false);
  const [docLoading, setDocLoading] = useState(false);

  useEffect(() => {
    setSelectedDoc("");
    setDocContent("");
    setDocTruncated(false);
  }, [storyKey]);

  const allCategorizedAssets = useMemo(() => {
    const buckets: Array<{ cat: Exclude<AssetCategory, "all">; label: string; items: AssetEntry[] }> = [
      { cat: "characters", label: "角色设定", items: state.assets?.characters || [] },
      { cat: "scenes", label: "场景空镜", items: state.assets?.scenes || [] },
      { cat: "props", label: "道具与证件", items: state.assets?.props || [] },
      { cat: "keyframes", label: "关键帧 Keyframes", items: state.keyframes || [] },
      { cat: "audio", label: "参考音频 Audio", items: state.assets?.audio || [] },
      { cat: "models3d", label: "3D 模型", items: state.assets?.models3d || [] },
      { cat: "other", label: "其他素材", items: state.assets?.other || [] },
    ];
    return buckets;
  }, [state.assets, state.keyframes]);

  const flatFilteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out: Array<{ cat: Exclude<AssetCategory, "all">; catLabel: string; entry: AssetEntry; rel: string; name: string }> = [];
    for (const b of allCategorizedAssets) {
      if (category !== "all" && b.cat !== category) continue;
      for (const entry of b.items) {
        const rel = assetRelPath(entry);
        const name = assetDisplayName(entry);
        if (q && !rel.toLowerCase().includes(q) && !name.toLowerCase().includes(q)) continue;
        out.push({ cat: b.cat, catLabel: b.label, entry, rel, name });
      }
    }
    return out;
  }, [allCategorizedAssets, category, search]);

  const previsShots = useMemo(
    () =>
      state.shots.filter(
        (s) => Boolean(s.previs_shaded_rel || s.previs_depth_rel || s.blender_script)
      ),
    [state.shots]
  );

  const docsList = useMemo(() => {
    const raw = state.documents || [];
    return raw.map((entry) => ({
      rel: assetRelPath(entry),
      name: assetDisplayName(entry),
      size: typeof entry === "object" ? entry.size_bytes : undefined,
    }));
  }, [state.documents]);

  const blenderScripts = useMemo(() => {
    return (state.blender_scripts || []).map((entry) => ({
      rel: assetRelPath(entry),
      name: assetDisplayName(entry),
      size: typeof entry === "object" ? entry.size_bytes : undefined,
    }));
  }, [state.blender_scripts]);

  useEffect(() => {
    if (subTab !== "docs") return;
    const target = selectedDoc || docsList[0]?.rel || "";
    if (!target) {
      setDocContent("");
      return;
    }
    if (target !== selectedDoc) {
      setSelectedDoc(target);
      return;
    }
    let cancelled = false;
    setDocLoading(true);
    fetchStoryFile(storyKey, target)
      .then((res) => {
        if (cancelled) return;
        setDocContent(res.content);
        setDocTruncated(res.truncated);
      })
      .catch((err) => {
        if (cancelled) return;
        setDocContent(`读取文档失败: ${err instanceof Error ? err.message : String(err)}`);
        setDocTruncated(false);
      })
      .finally(() => {
        if (!cancelled) setDocLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subTab, selectedDoc, docsList, storyKey]);

  const openScriptFile = async (rel: string) => {
    try {
      const file = await fetchStoryFile(storyKey, rel);
      onOpenLightbox({
        kind: "text",
        title: `Blender 脚本 · ${rel}`,
        subtitle: rel,
        textContent: file.content,
        truncated: file.truncated,
      });
    } catch (err) {
      onNotify(`读取脚本失败: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  };

  return (
    <div className="asset-panel">
      {/* Sub-navigation */}
      <div className="toolbar-bar">
        <div className="pill-group" role="tablist" aria-label="前期物料分类">
          <button
            type="button"
            className={`pill-btn ${subTab === "cast" ? "active" : ""}`}
            onClick={() => setSubTab("cast")}
          >
            <Users size={14} /> 角色与场景设定 ({(state.cast?.length || 0) + (state.locations?.length || 0)})
          </button>
          <button
            type="button"
            className={`pill-btn ${subTab === "assets" ? "active" : ""}`}
            onClick={() => setSubTab("assets")}
          >
            <ImageIcon size={14} /> 素材与关键帧 ({allCategorizedAssets.reduce((a, b) => a + b.items.length, 0)})
          </button>
          <button
            type="button"
            className={`pill-btn ${subTab === "previs" ? "active" : ""}`}
            onClick={() => setSubTab("previs")}
          >
            <Box size={14} /> Blender 3D 预演 ({previsShots.length})
          </button>
          <button
            type="button"
            className={`pill-btn ${subTab === "docs" ? "active" : ""}`}
            onClick={() => setSubTab("docs")}
          >
            <FileText size={14} /> 剧本文档 ({docsList.length})
          </button>
        </div>
      </div>

      {/* Sub-tab 1: Cast & Locations */}
      {subTab === "cast" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <section className="panel">
            <div className="panel-head">
              <h3 className="panel-title">
                <Users size={16} style={{ color: "var(--cf-cyan)" }} /> 角色契约 (Cast)
              </h3>
              <span className="muted tnum" style={{ fontSize: 12 }}>
                共 {state.cast?.length || 0} 个角色设定
              </span>
            </div>
            {state.cast && state.cast.length > 0 ? (
              <div className="cast-grid">
                {state.cast.map((c) => (
                  <article
                    key={c.id}
                    style={{
                      background: "var(--cf-card)",
                      border: "1px solid var(--cf-border)",
                      borderRadius: "var(--cf-radius-sm)",
                      padding: 14,
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <strong style={{ fontSize: 15 }}>{c.name}</strong>
                      <span className="badge badge-purple mono">{c.id}</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: "var(--cf-text-secondary)" }}>
                      <div className="muted" style={{ fontSize: 11, marginBottom: 2 }}>
                        身份锚点 (Identity Anchor)
                      </div>
                      {c.identity_anchor}
                    </div>
                    {c.wardrobe_lock && (
                      <div style={{ fontSize: 12.5, color: "var(--cf-text-secondary)" }}>
                        <div className="muted" style={{ fontSize: 11, marginBottom: 2 }}>
                          服装锁定 (Wardrobe Lock)
                        </div>
                        {c.wardrobe_lock}
                      </div>
                    )}
                    {c.must_match_phrases && c.must_match_phrases.length > 0 && (
                      <div className="pill-group">
                        {c.must_match_phrases.map((p, idx) => (
                          <span key={idx} className="badge badge-amber">
                            必含词: {p}
                          </span>
                        ))}
                      </div>
                    )}
                    {c.ref_images && c.ref_images.length > 0 && (
                      <div className="materials-list">
                        {c.ref_images.map((rel) => {
                          const url = mediaUrl(storyKey, rel);
                          return (
                            <button
                              key={rel}
                              type="button"
                              className="material-chip"
                              onClick={() =>
                                onOpenLightbox({
                                  kind: "image",
                                  title: `${c.name} (${c.id})`,
                                  subtitle: rel,
                                  url,
                                })
                              }
                            >
                              <div className="material-chip-thumb">
                                <img src={url} alt={c.name} loading="lazy" />
                              </div>
                              <span className="material-chip-name mono" style={{ paddingTop: 4 }}>
                                {assetDisplayName(rel)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-state">storyboard.json 未声明顶层 cast 角色契约</div>
            )}
          </section>

          <section className="panel">
            <div className="panel-head">
              <h3 className="panel-title">
                <MapPin size={16} style={{ color: "var(--cf-amber)" }} /> 场景契约 (Locations)
              </h3>
              <span className="muted tnum" style={{ fontSize: 12 }}>
                共 {state.locations?.length || 0} 个场景设定
              </span>
            </div>
            {state.locations && state.locations.length > 0 ? (
              <div className="cast-grid">
                {state.locations.map((loc) => (
                  <article
                    key={loc.id}
                    style={{
                      background: "var(--cf-card)",
                      border: "1px solid var(--cf-border)",
                      borderRadius: "var(--cf-radius-sm)",
                      padding: 14,
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <strong style={{ fontSize: 15 }}>{loc.name}</strong>
                      <span className="badge badge-cyan mono">{loc.id}</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: "var(--cf-text-secondary)" }}>
                      <div className="muted" style={{ fontSize: 11, marginBottom: 2 }}>
                        空间布局 (Spatial Layout)
                      </div>
                      {loc.spatial_layout}
                    </div>
                    {loc.lighting_lock && (
                      <div style={{ fontSize: 12.5, color: "var(--cf-text-secondary)" }}>
                        <div className="muted" style={{ fontSize: 11, marginBottom: 2 }}>
                          布光锁定 (Lighting Lock)
                        </div>
                        {loc.lighting_lock}
                      </div>
                    )}
                    {loc.must_match_phrases && loc.must_match_phrases.length > 0 && (
                      <div className="pill-group">
                        {loc.must_match_phrases.map((p, idx) => (
                          <span key={idx} className="badge badge-amber">
                            必含词: {p}
                          </span>
                        ))}
                      </div>
                    )}
                    {loc.ref_images && loc.ref_images.length > 0 && (
                      <div className="materials-list">
                        {loc.ref_images.map((rel) => {
                          const url = mediaUrl(storyKey, rel);
                          return (
                            <button
                              key={rel}
                              type="button"
                              className="material-chip"
                              onClick={() =>
                                onOpenLightbox({
                                  kind: "image",
                                  title: `${loc.name} (${loc.id})`,
                                  subtitle: rel,
                                  url,
                                })
                              }
                            >
                              <div className="material-chip-thumb">
                                <img src={url} alt={loc.name} loading="lazy" />
                              </div>
                              <span className="material-chip-name mono" style={{ paddingTop: 4 }}>
                                {assetDisplayName(rel)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-state">storyboard.json 未声明顶层 locations 场景契约</div>
            )}
          </section>
        </div>
      )}

      {/* Sub-tab 2: Assets & Keyframes */}
      {subTab === "assets" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="toolbar-bar">
            <div className="pill-group">
              <button
                type="button"
                className={`pill-btn ${category === "all" ? "active" : ""}`}
                onClick={() => setCategory("all")}
              >
                全部
              </button>
              {allCategorizedAssets.map((b) => (
                <button
                  key={b.cat}
                  type="button"
                  className={`pill-btn tnum ${category === b.cat ? "active" : ""}`}
                  onClick={() => setCategory(b.cat)}
                >
                  {b.label} ({b.items.length})
                </button>
              ))}
            </div>
            <div className="search-box">
              <Search size={14} />
              <input
                type="search"
                className="input"
                placeholder="筛选文件名或路径…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {flatFilteredAssets.length > 0 ? (
            <div className="asset-grid">
              {flatFilteredAssets.map(({ catLabel, entry, rel, name }) => {
                const url = mediaUrl(storyKey, rel);
                const img = isImageFile(rel);
                const aud = isAudioFile(rel);
                const vid = isVideoFile(rel);
                const size = typeof entry === "object" ? entry.size_bytes : undefined;
                return (
                  <article key={rel} className="asset-card">
                    {img ? (
                      <button
                        type="button"
                        className="asset-card-media"
                        onClick={() =>
                          onOpenLightbox({ kind: "image", title: name, subtitle: rel, url })
                        }
                      >
                        <img src={url} alt={name} loading="lazy" />
                      </button>
                    ) : vid ? (
                      <button
                        type="button"
                        className="asset-card-media"
                        onClick={() =>
                          onOpenLightbox({ kind: "video", title: name, subtitle: rel, url })
                        }
                      >
                        <div style={{ textAlign: "center" }}>
                          <Film size={28} style={{ color: "var(--cf-cyan)" }} />
                          <div style={{ fontSize: 11, marginTop: 4 }}>点击播放视频参考</div>
                        </div>
                      </button>
                    ) : (
                      <div className="asset-card-media" style={{ cursor: "default", padding: 12 }}>
                        {aud ? (
                          <div style={{ width: "100%", textAlign: "center" }}>
                            <Volume2 size={24} style={{ color: "var(--cf-amber)", marginBottom: 8 }} />
                            <audio src={url} controls preload="none" style={{ width: "100%", height: 34 }} />
                          </div>
                        ) : (
                          <Box size={28} />
                        )}
                      </div>
                    )}
                    <div className="asset-card-body">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <span className="badge badge-muted">{catLabel}</span>
                        {size !== undefined && (
                          <span className="muted tnum" style={{ fontSize: 11 }}>
                            {formatBytes(size)}
                          </span>
                        )}
                      </div>
                      <div className="asset-card-title">{name}</div>
                      <div className="asset-card-path mono">{rel}</div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="empty-state">未找到匹配的前期素材文件</div>
          )}
        </div>
      )}

      {/* Sub-tab 3: Blender 3D Previs */}
      {subTab === "previs" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {previsShots.length > 0 ? (
            previsShots.map((shot) => (
              <PrevisShotCard
                key={shot.id}
                storyKey={storyKey}
                shot={shot}
                onOpenLightbox={onOpenLightbox}
                onNotify={onNotify}
              />
            ))
          ) : (
            <div className="empty-state">当前故事暂无绑定 Blender 3D 预演的镜头</div>
          )}

          {blenderScripts.length > 0 && (
            <section className="panel">
              <div className="panel-head">
                <h3 className="panel-title">
                  <Code2 size={15} style={{ color: "var(--cf-cyan)" }} /> Blender 脚本目录 ({blenderScripts.length})
                </h3>
              </div>
              <div className="pill-group">
                {blenderScripts.map((sc) => (
                  <button
                    key={sc.rel}
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void openScriptFile(sc.rel)}
                  >
                    <Code2 size={13} /> {sc.name}
                    {sc.size !== undefined && (
                      <span className="muted tnum" style={{ fontSize: 11 }}>
                        ({formatBytes(sc.size)})
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Sub-tab 4: Docs */}
      {subTab === "docs" && (
        <section className="panel">
          {docsList.length > 0 ? (
            <div className="docs-layout">
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div className="muted" style={{ fontSize: 11, fontWeight: 600, marginBottom: 4 }}>
                  故事文档列表
                </div>
                {docsList.map((doc) => (
                  <button
                    key={doc.rel}
                    type="button"
                    className={`nav-item ${selectedDoc === doc.rel ? "active" : ""}`}
                    onClick={() => setSelectedDoc(doc.rel)}
                    style={{ padding: "8px 10px" }}
                  >
                    <FileText size={14} style={{ flexShrink: 0 }} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {doc.name}
                      </div>
                      {doc.size !== undefined && (
                        <div className="muted tnum" style={{ fontSize: 10.5 }}>
                          {formatBytes(doc.size)}
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <div className="mono" style={{ fontSize: 12, color: "var(--cf-cyan)" }}>
                    {selectedDoc}
                  </div>
                  <button
                    type="button"
                    className="btn btn-xs"
                    disabled={!docContent}
                    onClick={async () => {
                      const ok = await copyText(docContent);
                      onNotify(ok ? "已复制文档内容" : "复制失败", !ok);
                    }}
                  >
                    <Copy size={12} /> 复制全文
                  </button>
                </div>
                {docTruncated && (
                  <div className="badge badge-amber" style={{ alignSelf: "flex-start" }}>
                    文件超过 512KB，已截断展示前部内容
                  </div>
                )}
                <div className="doc-viewer">
                  {docLoading ? "正在读取文档…" : docContent || "（空白文档）"}
                </div>
              </div>
            </div>
          ) : (
            <div className="empty-state">当前故事目录下未发现 Markdown / 剧本文档</div>
          )}
        </section>
      )}
    </div>
  );
}
