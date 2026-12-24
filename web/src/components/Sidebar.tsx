import {
  Activity,
  Clapperboard,
  Database,
  Film,
  FolderKanban,
  Layers,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Sparkles,
} from "lucide-react";
import type { StoryListItem, WorkspaceTab } from "../types/studio";
import { mediaUrl } from "../api/client";

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  stories: StoryListItem[];
  activeStoryKey: string | null;
  onSelectStory: (key: string) => void;
  sseState: "connected" | "connecting" | "disconnected";
  dbConnected: boolean;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; icon: typeof Clapperboard }> = [
  { id: "canvas", label: "无限画布", icon: LayoutGrid },
  { id: "storyboard", label: "分镜列表", icon: Clapperboard },
  { id: "assets", label: "前期物料库", icon: Layers },
  { id: "monitor", label: "GPU 渲染监控", icon: Activity },
  { id: "deliverables", label: "成片交付", icon: Film },
];

function renderStatusDotClass(status?: string | null): string {
  if (!status) return "";
  const s = status.toLowerCase();
  if (s === "running" || s === "rendering" || s === "bootstrapping" || s === "provisioning_gpu") {
    return "running";
  }
  if (s === "completed" || s === "done") return "ok";
  if (s === "failed" || s === "error") return "err";
  return "";
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  activeTab,
  onSelectTab,
  stories,
  activeStoryKey,
  onSelectStory,
  sseState,
  dbConnected,
}: SidebarProps) {
  return (
    <aside className={`studio-sidebar ${collapsed ? "collapsed" : ""}`}>
      <div className="sidebar-brand">
        <div className="brand-mark">
          <div className="brand-icon" aria-hidden="true">
            <Sparkles size={18} />
          </div>
          {!collapsed && (
            <div style={{ minWidth: 0 }}>
              <div className="brand-title">CineForge Studio</div>
              <div className="brand-sub">影铸制片控制台</div>
            </div>
          )}
        </div>
        <button
          type="button"
          className="btn btn-icon"
          onClick={onToggleCollapse}
          title={collapsed ? "展开侧栏" : "收起侧栏"}
          aria-label={collapsed ? "展开侧栏" : "收起侧栏"}
        >
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>

      <nav className="sidebar-nav" aria-label="工作台视图">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`nav-item ${activeTab === id ? "active" : ""}`}
            onClick={() => onSelectTab(id)}
            title={collapsed ? label : undefined}
          >
            <Icon size={17} style={{ flexShrink: 0 }} />
            {!collapsed && <span>{label}</span>}
          </button>
        ))}
      </nav>

      {!collapsed && (
        <div className="sidebar-section-head">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <FolderKanban size={13} /> 故事项目 ({stories.length})
          </span>
        </div>
      )}

      <div className="story-list" role="list" aria-label="故事工作区列表">
        {stories.map((st) => {
          const isActive = st.key === activeStoryKey;
          const dotCls = renderStatusDotClass(st.render_status);
          return (
            <button
              key={st.key}
              type="button"
              className={`story-item ${isActive ? "active" : ""}`}
              onClick={() => onSelectStory(st.key)}
              title={`${st.title} (${st.key}) · ${st.rendered_count}/${st.shot_count} 镜`}
            >
              <div className="story-thumb">
                {st.cover_media_rel ? (
                  <img
                    src={mediaUrl(st.key, st.cover_media_rel)}
                    alt=""
                    loading="lazy"
                  />
                ) : (
                  <Film size={17} />
                )}
              </div>
              {!collapsed && (
                <div className="story-meta">
                  <div className="story-title">{st.title || st.story_id}</div>
                  <div className="story-sub tnum">
                    <span className={`status-dot ${dotCls}`} />
                    <span>
                      {st.rendered_count}/{st.shot_count} 镜
                    </span>
                    <span>·</span>
                    <span>{st.aspect}</span>
                  </div>
                </div>
              )}
            </button>
          );
        })}
        {stories.length === 0 && !collapsed && (
          <div className="muted" style={{ fontSize: 12, padding: "12px 10px" }}>
            未发现 storyboard.json
          </div>
        )}
      </div>

      <div className="sidebar-footer">
        <div className="conn-row" title={`SSE 实时通道: ${sseState}`}>
          <span className="conn-label">
            <Radio size={13} />
            {!collapsed && <span>SSE 实时流</span>}
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span
              className={`status-dot ${
                sseState === "connected"
                  ? "ok"
                  : sseState === "connecting"
                    ? "warn"
                    : "err"
              }`}
            />
            {!collapsed && (
              <span>
                {sseState === "connected"
                  ? "已连接"
                  : sseState === "connecting"
                    ? "重连中"
                    : "断开"}
              </span>
            )}
          </span>
        </div>

        <div className="conn-row" title={dbConnected ? "PostgreSQL 已连接" : "仅本地文件模式"}>
          <span className="conn-label">
            <Database size={13} />
            {!collapsed && <span>PostgreSQL</span>}
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className={`status-dot ${dbConnected ? "ok" : ""}`} />
            {!collapsed && <span>{dbConnected ? "已持久化" : "本地 JSON"}</span>}
          </span>
        </div>
      </div>
    </aside>
  );
}
