import { useEffect, useState } from "react";
import {
  Clapperboard,
  FileJson,
  Film,
  Images,
  Play,
  Save,
  Sparkles,
} from "lucide-react";
import type { LightboxPayload, StoryState } from "../types/studio";
import {
  assetDisplayName,
  assetRelPath,
  formatBytes,
  formatDuration,
  mediaUrl,
  postEditPlan,
  postRunPost,
  postStoryAction,
} from "../api/client";

interface DeliverablesViewProps {
  storyKey: string;
  state: StoryState;
  onRefreshState: () => Promise<void>;
  onOpenLightbox: (payload: LightboxPayload) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function DeliverablesView({
  storyKey,
  state,
  onRefreshState,
  onOpenLightbox,
  onNotify,
}: DeliverablesViewProps) {
  const [editPlan, setEditPlan] = useState<string>(state.edit_plan_text ?? "");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [runningPost, setRunningPost] = useState(false);
  const [initing, setIniting] = useState(false);
  const [postResult, setPostResult] = useState<string>("");

  useEffect(() => {
    setEditPlan(state.edit_plan_text ?? "");
    setDirty(false);
    setPostResult("");
  }, [storyKey, state.edit_plan_text]);

  const handleInitTemplate = async () => {
    setIniting(true);
    try {
      const res = await postStoryAction(storyKey, "init-edit-plan");
      if (typeof res.content === "string") {
        setEditPlan(res.content);
        setDirty(false);
      }
      await onRefreshState();
      onNotify("已生成 edit_plan.json 模板");
    } catch (err) {
      onNotify(`初始化模板失败: ${err instanceof Error ? err.message : String(err)}`, true);
    } finally {
      setIniting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await postEditPlan(storyKey, editPlan);
      setDirty(false);
      setPostResult("已保存 edit_plan.json");
      onNotify("edit_plan.json 保存成功");
      await onRefreshState();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setPostResult(`保存失败: ${msg}`);
      onNotify(`edit_plan.json 校验失败: ${msg}`, true);
    } finally {
      setSaving(false);
    }
  };

  const handleRunPost = async () => {
    if (dirty) {
      await handleSave();
    }
    setRunningPost(true);
    setPostResult("正在执行本地 FFmpeg 后期合成…");
    try {
      const data = await postRunPost(storyKey);
      const summary = `后期完成 (${data.duration_sec ?? "—"}s): ${data.master_mp4 || "final/"}`;
      setPostResult(summary);
      onNotify("本地后期合成完成");
      await onRefreshState();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setPostResult(`后期失败: ${msg}`);
      onNotify(`后期失败: ${msg}`, true);
    } finally {
      setRunningPost(false);
    }
  };

  const finals = state.finals || [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Final Masters Showcase */}
      <section className="panel">
        <div className="panel-head">
          <h3 className="panel-title">
            <Film size={16} style={{ color: "var(--cf-cyan)" }} /> 成片母带交付 (final/*.mp4)
          </h3>
          <span className="muted tnum" style={{ fontSize: 12 }}>
            共 {finals.length} 个成片文件
          </span>
        </div>

        {finals.length > 0 ? (
          <div className="finals-grid">
            {finals.map((entry) => {
              const rel = assetRelPath(entry);
              const name = assetDisplayName(entry);
              const probe = typeof entry === "object" ? entry.probe : null;
              const size = typeof entry === "object" ? entry.size_bytes : undefined;
              const url = mediaUrl(storyKey, rel);
              return (
                <article key={rel} className="media-stage">
                  <div className="media-stage-tabs">
                    <span className="mono" style={{ fontSize: 12, fontWeight: 600 }}>
                      {name}
                    </span>
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() =>
                        onOpenLightbox({
                          kind: "video",
                          title: `成片母带 · ${name}`,
                          subtitle: rel,
                          url,
                        })
                      }
                    >
                      全屏审片
                    </button>
                  </div>
                  <div className="media-stage-viewport">
                    <video
                      src={url}
                      controls
                      preload={finals.length > 6 ? "none" : "metadata"}
                      playsInline
                    />
                  </div>
                  <div className="media-probe-bar tnum">
                    <span>
                      {probe?.width && probe?.height
                        ? `${probe.width}×${probe.height}`
                        : "MP4"}
                      {probe?.fps ? ` · ${Number(probe.fps).toFixed(0)}fps` : ""}
                      {probe?.has_audio !== undefined
                        ? probe.has_audio
                          ? " · 含音轨"
                          : " · 无音轨"
                        : ""}
                    </span>
                    <span>
                      {probe?.duration !== undefined ? formatDuration(probe.duration) : ""}
                      {size !== undefined ? ` · ${formatBytes(size)}` : ""}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="empty-state">
            <Clapperboard size={26} style={{ marginBottom: 8 }} />
            <div>final/ 目录下暂无成片母带，完成渲染或运行本地后期后将展示在此处</div>
          </div>
        )}
      </section>

      {/* Render Manifest Summary */}
      {state.render_manifest && (
        <section className="panel">
          <div className="panel-head">
            <h3 className="panel-title">
              <FileJson size={15} style={{ color: "var(--cf-amber)" }} /> render_manifest.json 摘要
            </h3>
          </div>
          <pre className="prompt-pre" style={{ maxHeight: 260, background: "var(--cf-surface-inset)", borderRadius: 8 }}>
            {JSON.stringify(state.render_manifest, null, 2)}
          </pre>
        </section>
      )}

      {/* Transition Seams Gallery */}
      <section className="panel">
        <div className="panel-head">
          <h3 className="panel-title">
            <Images size={15} style={{ color: "var(--cf-cyan)" }} /> 镜间接缝质检 (review/seam_*.png)
          </h3>
          <span className="muted tnum" style={{ fontSize: 12 }}>
            共 {state.seams?.length || 0} 张接缝对比图
          </span>
        </div>

        {state.seams && state.seams.length > 0 ? (
          <div className="seams-grid">
            {state.seams.map((rel) => {
              const url = mediaUrl(storyKey, rel);
              return (
                <button
                  key={rel}
                  type="button"
                  className="seam-card"
                  onClick={() =>
                    onOpenLightbox({
                      kind: "image",
                      title: `接缝对比 · ${assetDisplayName(rel)}`,
                      subtitle: rel,
                      url,
                    })
                  }
                >
                  <div style={{ padding: "8px 10px", fontSize: 11.5 }} className="mono muted">
                    {assetDisplayName(rel)}
                  </div>
                  <img src={url} alt={rel} loading="lazy" />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="empty-state">暂无镜间接缝对比图，可在分镜台点击「刷新视觉质检」生成</div>
        )}
      </section>

      {/* edit_plan.json Editor */}
      <section className="panel">
        <div className="panel-head">
          <h3 className="panel-title">
            <Sparkles size={15} style={{ color: "var(--cf-amber)" }} /> 后期剪辑方案 (edit_plan.json)
          </h3>
          <div className="pill-group">
            <button
              type="button"
              className="btn btn-sm"
              disabled={initing}
              onClick={() => void handleInitTemplate()}
            >
              {initing ? "生成中…" : "初始化模板"}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={saving || !editPlan.trim()}
              onClick={() => void handleSave()}
            >
              <Save size={13} /> {saving ? "保存中…" : dirty ? "保存方案 *" : "保存方案"}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-amber"
              disabled={runningPost}
              onClick={() => void handleRunPost()}
            >
              <Play size={13} /> {runningPost ? "合成中…" : "执行本地后期"}
            </button>
          </div>
        </div>

        <textarea
          className="textarea"
          rows={14}
          placeholder="edit_plan.json 尚未创建，点击右上角「初始化模板」生成默认剪辑与混音方案…"
          value={editPlan}
          onChange={(e) => {
            setEditPlan(e.target.value);
            setDirty(true);
          }}
        />
        {postResult && (
          <div className="muted" style={{ marginTop: 8, fontSize: 12.5 }}>
            {postResult}
          </div>
        )}
      </section>
    </div>
  );
}
