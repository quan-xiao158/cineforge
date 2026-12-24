import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Box,
  CheckCircle2,
  Code2,
  Copy,
  Eye,
  Film,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Maximize2,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import type {
  AssetEntry,
  CharacterSpec,
  DecisionStatus,
  LightboxPayload,
  LocationSpec,
  MediaProbe,
  ShotState,
  StoryState,
} from "../types/studio";
import {
  assetDisplayName,
  assetRelPath,
  copyText,
  fetchStoryFile,
  formatBytes,
  formatDuration,
  mediaUrl,
  postDecision,
  postPickTake,
} from "../api/client";

interface CanvasViewProps {
  storyKey: string;
  state: StoryState;
  onStateChange: (next: StoryState) => void;
  onOpenLightbox: (payload: LightboxPayload) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

type LaneId = "assets" | "previs" | "shots" | "finals";

interface CanvasNode {
  id: string;
  lane: LaneId;
  kind: "asset" | "previs" | "shot" | "final" | "seam";
  title: string;
  subtitle?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  thumbRel?: string | null;
  mediaKind?: "image" | "video" | "audio";
  assetRel?: string;
  assetTags?: string[];
  castSpecs?: CharacterSpec[];
  locationSpecs?: LocationSpec[];
  shot?: ShotState;
  finalEntry?: AssetEntry;
  finalProbe?: MediaProbe | null;
  finalSize?: number;
  seamRel?: string;
}

interface CanvasEdge {
  id: string;
  from: string;
  to: string;
  kind: "asset" | "previs" | "chain" | "final";
}

interface LayerVisibility {
  assets: boolean;
  previs: boolean;
  shots: boolean;
  finals: boolean;
  edges: boolean;
}

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2.0;

const DECISION_OPTIONS: Array<{ key: DecisionStatus; label: string }> = [
  { key: "keep", label: "保留 Keep" },
  { key: "fix_in_post", label: "后期修 Fix" },
  { key: "reroll", label: "抽卡 Re-roll" },
  { key: "rewrite", label: "改写 Rewrite" },
];

function isAudioPath(path: string): boolean {
  return /\.(wav|mp3|m4a|flac|ogg|aac)$/i.test(path);
}

function isVideoPath(path: string): boolean {
  return /\.(mp4|mov|webm|mkv)$/i.test(path);
}

function isImagePath(path: string): boolean {
  return /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(path);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function storageKeyForLayout(storyKey: string): string {
  return `cineforge:canvas:layout:v1:${storyKey}`;
}

function loadSavedPositions(storyKey: string): Record<string, { x: number; y: number }> {
  try {
    const raw = window.localStorage.getItem(storageKeyForLayout(storyKey));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return parsed as Record<string, { x: number; y: number }>;
    }
  } catch {
    // Ignore corrupt localStorage entries
  }
  return {};
}

function savePositions(storyKey: string, pos: Record<string, { x: number; y: number }>) {
  try {
    if (Object.keys(pos).length === 0) {
      window.localStorage.removeItem(storageKeyForLayout(storyKey));
    } else {
      window.localStorage.setItem(storageKeyForLayout(storyKey), JSON.stringify(pos));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function buildGraph(state: StoryState): {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  laneHeaders: Array<{ lane: LaneId; label: string; count: number; x: number; y: number; w: number }>;
} {
  const nodes: CanvasNode[] = [];
  const edges: CanvasEdge[] = [];
  const edgeSet = new Set<string>();

  const addEdge = (from: string, to: string, kind: CanvasEdge["kind"]) => {
    const id = `${from}=>${to}:${kind}`;
    if (edgeSet.has(id)) return;
    edgeSet.add(id);
    edges.push({ id, from, to, kind });
  };

  // Index cast & locations by ref_image path (array per path so shared refs never overwrite)
  const castByRef = new Map<string, CharacterSpec[]>();
  for (const c of state.cast || []) {
    for (const r of c.ref_images || []) {
      const list = castByRef.get(r) || [];
      list.push(c);
      castByRef.set(r, list);
    }
  }
  const locByRef = new Map<string, LocationSpec[]>();
  for (const l of state.locations || []) {
    for (const r of l.ref_images || []) {
      const list = locByRef.get(r) || [];
      list.push(l);
      locByRef.set(r, list);
    }
  }

  // 1. Collect Lane 1 Assets referenced by shots + cast/locations + keyframes
  const assetMap = new Map<
    string,
    {
      rel: string;
      tags: Set<string>;
      mediaKind: "image" | "video" | "audio";
      castSpecs: CharacterSpec[];
      locationSpecs: LocationSpec[];
    }
  >();

  const ensureAsset = (rel: string, tag: string) => {
    if (!rel) return;
    let rec = assetMap.get(rel);
    if (!rec) {
      const mediaKind: "image" | "video" | "audio" = isAudioPath(rel)
        ? "audio"
        : isVideoPath(rel)
          ? "video"
          : "image";
      rec = {
        rel,
        tags: new Set<string>(),
        mediaKind,
        castSpecs: castByRef.get(rel) || [],
        locationSpecs: locByRef.get(rel) || [],
      };
      assetMap.set(rel, rec);
    }
    rec.tags.add(tag);
  };

  for (const c of state.cast || []) {
    for (const r of c.ref_images || []) {
      ensureAsset(r, `角色:${c.name}`);
    }
  }
  for (const l of state.locations || []) {
    for (const r of l.ref_images || []) {
      ensureAsset(r, `场景:${l.name}`);
    }
  }

  for (const shot of state.shots) {
    if (shot.first_frame) {
      ensureAsset(shot.first_frame, "首帧");
      addEdge(`asset:${shot.first_frame}`, `shot:${shot.id}`, "asset");
    }
    if (shot.last_frame) {
      ensureAsset(shot.last_frame, "尾帧");
      addEdge(`asset:${shot.last_frame}`, `shot:${shot.id}`, "asset");
    }
    for (const r of shot.ref_images || []) {
      ensureAsset(r, "参考图");
      addEdge(`asset:${r}`, `shot:${shot.id}`, "asset");
    }
    for (const g of shot.guides || []) {
      ensureAsset(g.image, `Guide f=${g.frame_idx}`);
      addEdge(`asset:${g.image}`, `shot:${shot.id}`, "asset");
    }
    if (shot.dialogue_audio) {
      ensureAsset(shot.dialogue_audio, "对白音频");
      addEdge(`asset:${shot.dialogue_audio}`, `shot:${shot.id}`, "asset");
    }
    for (const rv of shot.ref_videos || []) {
      ensureAsset(rv, shot.use_ref_video_audio ? "音视频参考" : "视频参考");
      addEdge(`asset:${rv}`, `shot:${shot.id}`, "asset");
    }
  }

  // Also include story keyframes not already referenced so user sees full pre-prod set
  for (const kf of state.keyframes || []) {
    const rel = assetRelPath(kf);
    if (rel && !assetMap.has(rel)) {
      ensureAsset(rel, "关键帧");
    }
  }

  // Layout parameters
  const TOP_Y = 84;
  const GAP_X = 28;
  const GAP_Y = 26;
  const LANE_GAP_X = 110;

  let cursorX = 60;
  const laneHeaders: Array<{ lane: LaneId; label: string; count: number; x: number; y: number; w: number }> = [];

  // Place Lane 1: Assets
  const assetRecords = Array.from(assetMap.values());
  const assetCols = assetRecords.length > 12 ? 2 : 1;
  const assetW = 224;
  const assetH = 188;
  const lane1W = assetCols * assetW + (assetCols - 1) * GAP_X;

  if (assetRecords.length > 0) {
    laneHeaders.push({
      lane: "assets",
      label: "01 · 角色 / 场景 / 参考物料",
      count: assetRecords.length,
      x: cursorX,
      y: 26,
      w: lane1W,
    });
    assetRecords.forEach((rec, idx) => {
      const col = idx % assetCols;
      const row = Math.floor(idx / assetCols);
      const tags = Array.from(rec.tags);
      const isExclusiveCast = rec.castSpecs.length === 1 && rec.locationSpecs.length === 0;
      const isExclusiveLoc = rec.locationSpecs.length === 1 && rec.castSpecs.length === 0;
      const label = isExclusiveCast
        ? rec.castSpecs[0].name
        : isExclusiveLoc
          ? rec.locationSpecs[0].name
          : assetDisplayName(rec.rel);
      nodes.push({
        id: `asset:${rec.rel}`,
        lane: "assets",
        kind: "asset",
        title: label,
        subtitle: assetDisplayName(rec.rel),
        x: cursorX + col * (assetW + GAP_X),
        y: TOP_Y + row * (assetH + GAP_Y),
        w: assetW,
        h: assetH,
        thumbRel: rec.mediaKind === "image" ? rec.rel : null,
        mediaKind: rec.mediaKind,
        assetRel: rec.rel,
        assetTags: tags,
        castSpecs: rec.castSpecs,
        locationSpecs: rec.locationSpecs,
      });
    });
    cursorX += lane1W + LANE_GAP_X;
  }

  // Place Lane 2: Blender 3D Previs
  const previsShots = state.shots.filter((s) =>
    Boolean(s.previs_shaded_rel || s.previs_depth_rel || s.control_video || s.blender_script)
  );
  const previsW = 248;
  const previsH = 204;

  if (previsShots.length > 0) {
    laneHeaders.push({
      lane: "previs",
      label: "02 · Blender 3D 预演",
      count: previsShots.length,
      x: cursorX,
      y: 26,
      w: previsW,
    });
    previsShots.forEach((shot, idx) => {
      const nid = `previs:${shot.id}`;
      nodes.push({
        id: nid,
        lane: "previs",
        kind: "previs",
        title: `${shot.id} · 3D 预演`,
        subtitle: shot.blender_script ? assetDisplayName(shot.blender_script) : "ControlNet Depth",
        x: cursorX,
        y: TOP_Y + idx * (previsH + GAP_Y),
        w: previsW,
        h: previsH,
        thumbRel: shot.previs_contact_rel || null,
        mediaKind: "video",
        shot,
      });
      addEdge(nid, `shot:${shot.id}`, "previs");
    });
    cursorX += previsW + LANE_GAP_X;
  }

  // Place Lane 3: Storyboard Shots (wrap into 2-3 columns for long stories so canvas stays readable)
  const shotW = 274;
  const shotH = 228;
  const shotCols = state.shots.length > 16 ? 3 : state.shots.length > 8 ? 2 : 1;
  const lane3W = shotCols * shotW + (shotCols - 1) * GAP_X;

  laneHeaders.push({
    lane: "shots",
    label: "03 · 分镜生成卡片",
    count: state.shots.length,
    x: cursorX,
    y: 26,
    w: lane3W,
  });

  state.shots.forEach((shot, idx) => {
    const col = idx % shotCols;
    const row = Math.floor(idx / shotCols);
    const thumbRel =
      shot.review_contact_rel ||
      shot.first_frame ||
      shot.guides?.[0]?.image ||
      shot.previs_contact_rel ||
      shot.ref_images?.[0] ||
      null;

    nodes.push({
      id: `shot:${shot.id}`,
      lane: "shots",
      kind: "shot",
      title: shot.id,
      subtitle: shot.location ? `@${shot.location}` : shot.mode,
      x: cursorX + col * (shotW + GAP_X),
      y: TOP_Y + row * (shotH + GAP_Y),
      w: shotW,
      h: shotH,
      thumbRel: thumbRel && isImagePath(thumbRel) ? thumbRel : null,
      mediaKind: "video",
      shot,
    });

    if (shot.chain_from_previous && idx > 0) {
      addEdge(`shot:${state.shots[idx - 1].id}`, `shot:${shot.id}`, "chain");
    }
  });
  cursorX += lane3W + LANE_GAP_X;

  // Place Lane 4: Final Masters & Seams
  const finals = state.finals || [];
  const seams = state.seams || [];
  const finalW = 280;
  const finalH = 198;
  const seamH = 170;

  if (finals.length > 0 || seams.length > 0) {
    laneHeaders.push({
      lane: "finals",
      label: "04 · 成片交付与接缝",
      count: finals.length + seams.length,
      x: cursorX,
      y: 26,
      w: finalW,
    });

    let fy = TOP_Y;
    let primaryFinalNodeId: string | null = null;

    finals.forEach((entry) => {
      const rel = assetRelPath(entry);
      const nid = `final:${rel}`;
      if (!primaryFinalNodeId) primaryFinalNodeId = nid;
      const probe = typeof entry === "object" ? entry.probe : null;
      const size = typeof entry === "object" ? entry.size_bytes : undefined;
      nodes.push({
        id: nid,
        lane: "finals",
        kind: "final",
        title: assetDisplayName(entry),
        subtitle: rel,
        x: cursorX,
        y: fy,
        w: finalW,
        h: finalH,
        thumbRel: null,
        mediaKind: "video",
        finalEntry: entry,
        finalProbe: probe,
        finalSize: size,
      });
      fy += finalH + GAP_Y;
    });

    seams.forEach((rel) => {
      nodes.push({
        id: `seam:${rel}`,
        lane: "finals",
        kind: "seam",
        title: assetDisplayName(rel),
        subtitle: "接缝质检图",
        x: cursorX,
        y: fy,
        w: finalW,
        h: seamH,
        thumbRel: rel,
        mediaKind: "image",
        seamRel: rel,
      });
      fy += seamH + GAP_Y;
    });

    if (primaryFinalNodeId) {
      for (const shot of state.shots) {
        addEdge(`shot:${shot.id}`, primaryFinalNodeId, "final");
      }
    }
  }

  return { nodes, edges, laneHeaders };
}

function decisionRingClass(status?: DecisionStatus): string {
  if (!status) return "";
  return `ring-${status}`;
}

export function CanvasView({
  storyKey,
  state,
  onStateChange,
  onOpenLightbox,
  onNotify,
}: CanvasViewProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState({ w: 1200, h: 760 });
  const [view, setView] = useState({ tx: 40, ty: 30, zoom: 0.78 });
  const viewRef = useRef(view);
  viewRef.current = view;

  const [posOverrides, setPosOverrides] = useState<Record<string, { x: number; y: number }>>(() =>
    loadSavedPositions(storyKey)
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);

  const [layers, setLayers] = useState<LayerVisibility>({
    assets: true,
    previs: true,
    shots: true,
    finals: true,
    edges: true,
  });

  // Inspector local state
  const [inspectorStage, setInspectorStage] = useState<"render" | "shaded" | "depth">("render");
  const [inspectorPromptTab, setInspectorPromptTab] = useState<"raw" | "effective" | "continuity">("raw");
  const [selectedTake, setSelectedTake] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [pickingTake, setPickingTake] = useState(false);

  // Drag refs
  const panStateRef = useRef<{ startX: number; startY: number; origTx: number; origTy: number } | null>(null);
  const nodeDragRef = useRef<{
    nodeId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const minimapDragRef = useRef(false);

  // Reload saved layout when story switches
  useEffect(() => {
    setPosOverrides(loadSavedPositions(storyKey));
    setSelectedNodeId(null);
  }, [storyKey]);

  // Observe canvas container dimensions
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Build base graph + apply saved overrides
  const baseGraph = useMemo(() => buildGraph(state), [state]);

  const nodes = useMemo(
    () =>
      baseGraph.nodes.map((n) => {
        const ov = posOverrides[n.id];
        return ov ? { ...n, x: ov.x, y: ov.y } : n;
      }),
    [baseGraph.nodes, posOverrides]
  );

  const visibleNodes = useMemo(
    () => nodes.filter((n) => layers[n.lane]),
    [nodes, layers]
  );

  const visibleNodeMap = useMemo(() => {
    const map = new Map<string, CanvasNode>();
    for (const n of visibleNodes) map.set(n.id, n);
    return map;
  }, [visibleNodes]);

  const visibleEdges = useMemo(() => {
    if (!layers.edges) return [];
    return baseGraph.edges.filter((e) => visibleNodeMap.has(e.from) && visibleNodeMap.has(e.to));
  }, [baseGraph.edges, layers.edges, visibleNodeMap]);

  // World bounding box of visible nodes (for Fit-to-View & Minimap)
  const worldBounds = useMemo(() => {
    if (visibleNodes.length === 0) {
      return { minX: 0, minY: 0, maxX: 1200, maxY: 700, w: 1200, h: 700 };
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of visibleNodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y - 54);
      maxX = Math.max(maxX, n.x + n.w);
      maxY = Math.max(maxY, n.y + n.h);
    }
    return {
      minX: minX - 48,
      minY: minY - 24,
      maxX: maxX + 48,
      maxY: maxY + 80,
      w: Math.max(200, maxX - minX + 96),
      h: Math.max(200, maxY - minY + 104),
    };
  }, [visibleNodes]);

  // Fit-to-view helper
  const fitToView = useCallback(() => {
    const el = viewportRef.current;
    const vw = el ? el.clientWidth : viewportSize.w;
    const vh = el ? el.clientHeight : viewportSize.h;
    if (vw <= 0 || vh <= 0) return;

    const padX = 56;
    const padY = 64;
    const availW = Math.max(200, vw - padX * 2);
    const availH = Math.max(200, vh - padY * 2 - 46);
    const z = clamp(Math.min(availW / worldBounds.w, availH / worldBounds.h), 0.22, 1.05);
    const tx = (vw - worldBounds.w * z) / 2 - worldBounds.minX * z;
    const ty = (vh - 46 - worldBounds.h * z) / 2 - worldBounds.minY * z;
    setView({ tx, ty, zoom: z });
  }, [viewportSize.w, viewportSize.h, worldBounds]);

  // Auto fit-to-view once per story switch
  const lastFittedStoryRef = useRef<string | null>(null);
  useEffect(() => {
    if (lastFittedStoryRef.current !== storyKey && visibleNodes.length > 0 && viewportSize.w > 0) {
      lastFittedStoryRef.current = storyKey;
      fitToView();
    }
  }, [storyKey, visibleNodes.length, viewportSize.w, fitToView]);

  // Non-passive wheel listener for smooth cursor-centered zoom
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      // Allow scrolling inside floating inspector panel
      if ((e.target as HTMLElement | null)?.closest(".canvas-inspector")) return;
      e.preventDefault();

      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;

      // Trackpad pinch or regular mouse wheel zooms smoothly toward cursor
      const delta = -e.deltaY;
      const factor = Math.exp(delta * 0.0014);
      setView((prev) => {
        const nextZoom = clamp(prev.zoom * factor, MIN_ZOOM, MAX_ZOOM);
        const ratio = nextZoom / prev.zoom;
        return {
          zoom: nextZoom,
          tx: cx - (cx - prev.tx) * ratio,
          ty: cy - (cy - prev.ty) * ratio,
        };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Keyboard shortcuts: Space for pan mode, Escape to close Inspector (when no dialog open)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (e.code === "Space" && !isInput) {
        e.preventDefault();
        setSpaceDown(true);
      } else if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
        setSelectedNodeId(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpaceDown(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  // Selected node & lineage highlighting
  const selectedNode = useMemo(
    () => (selectedNodeId ? visibleNodeMap.get(selectedNodeId) || null : null),
    [selectedNodeId, visibleNodeMap]
  );

  const { connectedNodes, connectedEdges, upstreamNodes, downstreamNodes } = useMemo(() => {
    const cNodes = new Set<string>();
    const cEdges = new Set<string>();
    const up: CanvasNode[] = [];
    const down: CanvasNode[] = [];

    if (selectedNodeId && visibleNodeMap.has(selectedNodeId)) {
      cNodes.add(selectedNodeId);
      for (const e of visibleEdges) {
        if (e.to === selectedNodeId) {
          cEdges.add(e.id);
          cNodes.add(e.from);
          const n = visibleNodeMap.get(e.from);
          if (n && !up.some((x) => x.id === n.id)) up.push(n);
        } else if (e.from === selectedNodeId) {
          cEdges.add(e.id);
          cNodes.add(e.to);
          const n = visibleNodeMap.get(e.to);
          if (n && !down.some((x) => x.id === n.id)) down.push(n);
        }
      }
    }
    return {
      connectedNodes: cNodes,
      connectedEdges: cEdges,
      upstreamNodes: up,
      downstreamNodes: down,
    };
  }, [selectedNodeId, visibleEdges, visibleNodeMap]);

  // Sync inspector state when selected node changes
  useEffect(() => {
    if (!selectedNode) return;
    if (selectedNode.kind === "shot" && selectedNode.shot) {
      const s = selectedNode.shot;
      setInspectorStage(
        s.rendered ? "render" : s.previs_shaded_rel ? "shaded" : s.previs_depth_rel ? "depth" : "render"
      );
      setInspectorPromptTab("raw");
      setSelectedTake(s.active_take || s.takes?.[0]?.take_id || "");
      setNoteDraft(state.decisions?.[s.id]?.note || "");
    } else if (selectedNode.kind === "previs" && selectedNode.shot) {
      const s = selectedNode.shot;
      setInspectorStage(s.previs_shaded_rel ? "shaded" : "depth");
    }
  }, [selectedNode, state.decisions]);

  // Open primary media of a node in LightboxDialog
  const openNodeLightbox = useCallback(
    (node: CanvasNode) => {
      if (node.kind === "asset" && node.assetRel) {
        onOpenLightbox({
          kind: node.mediaKind || "image",
          title: node.title,
          subtitle: node.assetRel,
          url: mediaUrl(storyKey, node.assetRel),
        });
      } else if (node.kind === "seam" && node.seamRel) {
        onOpenLightbox({
          kind: "image",
          title: `接缝对比 · ${node.title}`,
          subtitle: node.seamRel,
          url: mediaUrl(storyKey, node.seamRel),
        });
      } else if (node.kind === "final" && node.finalEntry) {
        const rel = assetRelPath(node.finalEntry);
        onOpenLightbox({
          kind: "video",
          title: `成片母带 · ${node.title}`,
          subtitle: rel,
          url: mediaUrl(storyKey, rel),
        });
      } else if (node.kind === "previs" && node.shot) {
        const s = node.shot;
        const rel = s.previs_shaded_rel || s.previs_depth_rel || s.previs_contact_rel;
        if (!rel) return;
        onOpenLightbox({
          kind: isVideoPath(rel) ? "video" : "image",
          title: `${s.id} · 3D 预演`,
          subtitle: rel,
          url: mediaUrl(storyKey, rel),
        });
      } else if (node.kind === "shot" && node.shot) {
        const s = node.shot;
        if (s.rendered) {
          onOpenLightbox({
            kind: "video",
            title: `${s.id} · 成片`,
            subtitle: s.render_rel,
            url: mediaUrl(storyKey, s.render_rel, s.active_take || s.duration_sec),
          });
        } else if (s.previs_shaded_rel) {
          onOpenLightbox({
            kind: "video",
            title: `${s.id} · 3D 白模`,
            subtitle: s.previs_shaded_rel,
            url: mediaUrl(storyKey, s.previs_shaded_rel),
          });
        } else if (node.thumbRel) {
          onOpenLightbox({
            kind: "image",
            title: `${s.id} · 预览图`,
            subtitle: node.thumbRel,
            url: mediaUrl(storyKey, node.thumbRel),
          });
        }
      }
    },
    [storyKey, onOpenLightbox]
  );

  // Canvas background pan handlers
  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    if ((e.target as HTMLElement).closest(".canvas-node") && !spaceDown && e.button === 0) {
      return;
    }
    if (
      (e.target as HTMLElement).closest(".canvas-toolbar") ||
      (e.target as HTMLElement).closest(".canvas-minimap") ||
      (e.target as HTMLElement).closest(".canvas-inspector")
    ) {
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    panStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origTx: viewRef.current.tx,
      origTy: viewRef.current.ty,
    };
    setIsPanning(true);
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (panStateRef.current) {
      const dx = e.clientX - panStateRef.current.startX;
      const dy = e.clientY - panStateRef.current.startY;
      setView((prev) => ({
        ...prev,
        tx: panStateRef.current!.origTx + dx,
        ty: panStateRef.current!.origTy + dy,
      }));
      return;
    }
    if (nodeDragRef.current) {
      const drag = nodeDragRef.current;
      const dxScreen = e.clientX - drag.startClientX;
      const dyScreen = e.clientY - drag.startClientY;
      if (!drag.moved && Math.hypot(dxScreen, dyScreen) < 4) return;
      drag.moved = true;
      setDraggingNodeId(drag.nodeId);
      const z = viewRef.current.zoom;
      const nextX = Math.round(drag.origX + dxScreen / z);
      const nextY = Math.round(drag.origY + dyScreen / z);
      setPosOverrides((prev) => ({
        ...prev,
        [drag.nodeId]: { x: nextX, y: nextY },
      }));
    }
  };

  const handleCanvasPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (panStateRef.current) {
      const moved = Math.hypot(
        e.clientX - panStateRef.current.startX,
        e.clientY - panStateRef.current.startY
      );
      panStateRef.current = null;
      setIsPanning(false);
      // Plain click on empty canvas clears selection
      if (moved < 4 && !spaceDown && !(e.target as HTMLElement).closest(".canvas-node")) {
        setSelectedNodeId(null);
      }
      return;
    }
    if (nodeDragRef.current) {
      const drag = nodeDragRef.current;
      nodeDragRef.current = null;
      setDraggingNodeId(null);
      if (drag.moved) {
        setPosOverrides((prev) => {
          savePositions(storyKey, prev);
          return prev;
        });
      } else {
        setSelectedNodeId(drag.nodeId);
      }
    }
  };

  const handleNodePointerDown = (e: ReactPointerEvent<HTMLElement>, node: CanvasNode) => {
    if (spaceDown || e.button !== 0) return;
    e.stopPropagation();
    viewportRef.current?.setPointerCapture(e.pointerId);
    nodeDragRef.current = {
      nodeId: node.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: node.x,
      origY: node.y,
      moved: false,
    };
  };

  // Focus & pan smoothly to a specific node
  const focusNode = useCallback(
    (nodeId: string) => {
      const node = visibleNodeMap.get(nodeId);
      if (!node) return;
      setSelectedNodeId(nodeId);
      const el = viewportRef.current;
      const vw = el ? el.clientWidth : viewportSize.w;
      const vh = el ? el.clientHeight : viewportSize.h;
      const z = clamp(viewRef.current.zoom, 0.55, 1.15);
      // Center slightly to the left to leave room for the right floating inspector
      const targetScreenX = Math.max(220, (vw - 380) / 2);
      const targetScreenY = vh / 2;
      setView({
        zoom: z,
        tx: targetScreenX - (node.x + node.w / 2) * z,
        ty: targetScreenY - (node.y + node.h / 2) * z,
      });
    },
    [visibleNodeMap, viewportSize.w, viewportSize.h]
  );

  // Zoom button helper centered on viewport
  const adjustZoom = (multiplier: number | "reset") => {
    const cx = viewportSize.w / 2;
    const cy = viewportSize.h / 2;
    setView((prev) => {
      const nextZoom = multiplier === "reset" ? 1 : clamp(prev.zoom * multiplier, MIN_ZOOM, MAX_ZOOM);
      const ratio = nextZoom / prev.zoom;
      return {
        zoom: nextZoom,
        tx: cx - (cx - prev.tx) * ratio,
        ty: cy - (cy - prev.ty) * ratio,
      };
    });
  };

  const handleResetLayout = () => {
    setPosOverrides({});
    savePositions(storyKey, {});
    onNotify("已重置为四列流式排版");
    window.requestAnimationFrame(() => fitToView());
  };

  // Inspector action handlers
  const handlePickTake = async (shotId: string, takeId: string) => {
    setPickingTake(true);
    try {
      const next = await postPickTake(storyKey, shotId, takeId);
      onStateChange(next);
      onNotify(`已切换 ${shotId} -> ${takeId}`);
    } catch (err) {
      onNotify(`切换 Take 失败: ${err instanceof Error ? err.message : String(err)}`, true);
    } finally {
      setPickingTake(false);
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
      onNotify(`保存失败: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  };

  const handleOpenBlenderScript = async (rel: string) => {
    try {
      const file = await fetchStoryFile(storyKey, rel);
      onOpenLightbox({
        kind: "text",
        title: `Blender 脚本 · ${assetDisplayName(rel)}`,
        subtitle: rel,
        textContent: file.content,
        truncated: file.truncated,
      });
    } catch (err) {
      onNotify(`读取脚本失败: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  };

  // Minimap coordinate math
  const MM_W = 192;
  const MM_H = 122;
  const mmScale = Math.min((MM_W - 16) / worldBounds.w, (MM_H - 16) / worldBounds.h);
  const mmOffsetX = (MM_W - worldBounds.w * mmScale) / 2 - worldBounds.minX * mmScale;
  const mmOffsetY = (MM_H - worldBounds.h * mmScale) / 2 - worldBounds.minY * mmScale;

  const jumpFromMinimap = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const worldX = (mx - mmOffsetX) / mmScale;
    const worldY = (my - mmOffsetY) / mmScale;
    setView((prev) => ({
      ...prev,
      tx: viewportSize.w / 2 - worldX * prev.zoom,
      ty: viewportSize.h / 2 - worldY * prev.zoom,
    }));
  };

  // Viewport frame inside minimap
  const vpWorldX = -view.tx / view.zoom;
  const vpWorldY = -view.ty / view.zoom;
  const vpWorldW = viewportSize.w / view.zoom;
  const vpWorldH = viewportSize.h / view.zoom;

  const dotStep = Math.max(12, 24 * view.zoom);

  // Inspector media URL
  const inspectorShot = selectedNode?.shot || null;
  const inspectorVideoUrl = useMemo(() => {
    if (!selectedNode) return null;
    if (selectedNode.kind === "final" && selectedNode.finalEntry) {
      return mediaUrl(storyKey, assetRelPath(selectedNode.finalEntry));
    }
    if (selectedNode.kind === "asset" && selectedNode.assetRel && selectedNode.mediaKind === "video") {
      return mediaUrl(storyKey, selectedNode.assetRel);
    }
    if (inspectorShot) {
      if (inspectorStage === "render" && inspectorShot.rendered) {
        return mediaUrl(
          storyKey,
          inspectorShot.render_rel,
          inspectorShot.active_take || inspectorShot.duration_sec
        );
      }
      if (inspectorStage === "shaded" && inspectorShot.previs_shaded_rel) {
        return mediaUrl(storyKey, inspectorShot.previs_shaded_rel);
      }
      if (inspectorStage === "depth" && inspectorShot.previs_depth_rel) {
        return mediaUrl(storyKey, inspectorShot.previs_depth_rel);
      }
    }
    return null;
  }, [selectedNode, inspectorShot, inspectorStage, storyKey]);

  const inspectorPromptText = useMemo(() => {
    if (!inspectorShot) return "";
    if (inspectorPromptTab === "raw") return inspectorShot.prompt || "(空)";
    if (inspectorPromptTab === "effective") {
      return inspectorShot.effective_prompt || inspectorShot.prompt || "(暂无编译提示词)";
    }
    return inspectorShot.continuity_note || "（无连戏备注）";
  }, [inspectorShot, inspectorPromptTab]);

  return (
    <div className="canvas-root">
      <div
        ref={viewportRef}
        className={`canvas-viewport ${spaceDown || isPanning ? "panning" : ""}`}
        style={{
          backgroundPosition: `${view.tx}px ${view.ty}px`,
          backgroundSize: `${dotStep}px ${dotStep}px`,
        }}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
      >
        {/* Transformed World Stage */}
        <div
          className="canvas-world"
          style={{
            transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.zoom})`,
          }}
        >
          {/* Lane Header Labels */}
          {baseGraph.laneHeaders
            .filter((lh) => layers[lh.lane])
            .map((lh) => (
              <div
                key={lh.lane}
                className={`canvas-lane-header lane-${lh.lane}`}
                style={{ left: lh.x, top: lh.y, width: lh.w }}
              >
                <span>{lh.label}</span>
                <span className="tnum muted">{lh.count}</span>
              </div>
            ))}

          {/* Curved SVG Bezier Lineage Edges */}
          {layers.edges && (
            <svg className="canvas-edges-svg" aria-hidden="true">
              {visibleEdges.map((edge) => {
                const a = visibleNodeMap.get(edge.from);
                const b = visibleNodeMap.get(edge.to);
                if (!a || !b) return null;

                let x1 = a.x + a.w;
                let y1 = a.y + a.h * 0.5;
                let x2 = b.x;
                let y2 = b.y + b.h * 0.5;
                let d: string;

                if (edge.kind === "chain") {
                  // Consecutive chained shot edge
                  if (Math.abs(a.x - b.x) < 40) {
                    x1 = a.x + a.w * 0.5;
                    y1 = a.y + a.h;
                    x2 = b.x + b.w * 0.5;
                    y2 = b.y;
                    const dy = Math.max(24, Math.abs(y2 - y1) * 0.5);
                    d = `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`;
                  } else {
                    const dx = Math.max(40, Math.abs(x2 - x1) * 0.45);
                    d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                  }
                } else {
                  const dx = Math.max(48, Math.abs(x2 - x1) * 0.46);
                  d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                }

                const isHighlighted = connectedEdges.has(edge.id);
                const isDimmed = Boolean(selectedNodeId && !isHighlighted);

                return (
                  <path
                    key={edge.id}
                    d={d}
                    className={`canvas-edge edge-${edge.kind} ${isHighlighted ? "highlighted" : ""} ${isDimmed ? "dimmed" : ""}`}
                  />
                );
              })}
            </svg>
          )}

          {/* Spatial Nodes */}
          {visibleNodes.map((node) => {
            const isSelected = node.id === selectedNodeId;
            const isConnected = connectedNodes.has(node.id);
            const isDimmed = Boolean(selectedNodeId && !isConnected);
            const decisionStatus = node.shot ? state.decisions?.[node.shot.id]?.status : undefined;

            return (
              <article
                key={node.id}
                className={`canvas-node node-${node.kind} ${decisionRingClass(decisionStatus)} ${isSelected ? "selected" : ""} ${isConnected && !isSelected ? "connected" : ""} ${isDimmed ? "dimmed" : ""} ${draggingNodeId === node.id ? "dragging" : ""}`}
                style={{ left: node.x, top: node.y, width: node.w, height: node.h }}
                onPointerDown={(e) => handleNodePointerDown(e, node)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  openNodeLightbox(node);
                }}
              >
                {/* Media Poster Area (Zero <video> tags on canvas!) */}
                <div className="canvas-node-media">
                  {node.thumbRel ? (
                    <img
                      src={mediaUrl(storyKey, node.thumbRel)}
                      alt={node.title}
                      loading="lazy"
                      draggable={false}
                    />
                  ) : node.kind === "asset" && node.mediaKind === "audio" ? (
                    <div className="canvas-node-placeholder">
                      <Volume2 size={26} style={{ color: "var(--cf-amber)" }} />
                      <span>参考音频 / 对白</span>
                    </div>
                  ) : node.kind === "previs" ? (
                    <div className="canvas-node-placeholder">
                      <Box size={26} style={{ color: "var(--cf-amber)" }} />
                      <span>Shaded / Depth 3D 预演</span>
                    </div>
                  ) : node.kind === "final" ? (
                    <div className="canvas-node-placeholder">
                      <Film size={28} style={{ color: "var(--cf-keep)" }} />
                      <span>成片母带 MP4</span>
                    </div>
                  ) : (
                    <div className="canvas-node-placeholder">
                      <Play size={24} style={{ color: "var(--cf-cyan)" }} />
                      <span>{node.shot?.rendered ? "已渲染成片（点击播放）" : "待渲染分镜"}</span>
                    </div>
                  )}

                  {/* Top overlay pill on media */}
                  {node.kind === "shot" && node.shot && (
                    <div className="canvas-node-overlay-top">
                      <span className="badge badge-cyan">{node.shot.mode}</span>
                      {node.shot.rendered ? (
                        <span className="badge badge-ok">
                          <CheckCircle2 size={10} /> 已出片
                        </span>
                      ) : (
                        <span className="badge badge-muted">待渲染</span>
                      )}
                    </div>
                  )}

                  {node.kind === "previs" && node.shot && (
                    <div className="canvas-node-overlay-top">
                      {node.shot.previs_shaded_rel && <span className="badge badge-cyan">Shaded</span>}
                      {node.shot.previs_depth_rel && <span className="badge badge-amber">Depth</span>}
                    </div>
                  )}

                  {node.kind === "final" && (
                    <div className="canvas-node-overlay-top">
                      <span className="badge badge-ok">Final Master</span>
                    </div>
                  )}
                </div>

                {/* Card Body Metadata */}
                <div className="canvas-node-body">
                  <div className="canvas-node-title-row">
                    <span className="canvas-node-title">{node.title}</span>
                    {node.kind === "shot" && node.shot && (
                      <span className="tnum muted" style={{ fontSize: 11 }}>
                        {node.shot.duration_sec.toFixed(1)}s
                      </span>
                    )}
                    {node.kind === "final" && node.finalProbe?.duration !== undefined && (
                      <span className="tnum muted" style={{ fontSize: 11 }}>
                        {formatDuration(node.finalProbe.duration)}
                      </span>
                    )}
                  </div>

                  <div className="canvas-node-meta">
                    {node.kind === "asset" &&
                      (node.assetTags || []).slice(0, 2).map((t) => (
                        <span key={t} className="badge badge-muted" style={{ fontSize: 10 }}>
                          {t}
                        </span>
                      ))}

                    {node.kind === "previs" && node.shot && (
                      <>
                        {node.shot.control_strength !== null &&
                          node.shot.control_strength !== undefined && (
                            <span className="badge badge-amber tnum" style={{ fontSize: 10 }}>
                              Ctrl {node.shot.control_strength}
                            </span>
                          )}
                        {node.shot.blender_script && (
                          <span className="badge badge-muted mono" style={{ fontSize: 10 }}>
                            .py
                          </span>
                        )}
                      </>
                    )}

                    {node.kind === "shot" && node.shot && (
                      <>
                        {node.shot.effective_backend && (
                          <span className="badge badge-muted" style={{ fontSize: 10 }}>
                            {node.shot.effective_backend}
                          </span>
                        )}
                        {node.shot.active_take && (
                          <span className="badge badge-cyan mono" style={{ fontSize: 10 }}>
                            {node.shot.active_take}
                          </span>
                        )}
                        {decisionStatus && (
                          <span className={`badge badge-dec-${decisionStatus}`} style={{ fontSize: 10 }}>
                            {decisionStatus}
                          </span>
                        )}
                      </>
                    )}

                    {node.kind === "final" && (
                      <>
                        {node.finalProbe?.width && node.finalProbe?.height && (
                          <span className="badge badge-muted tnum" style={{ fontSize: 10 }}>
                            {node.finalProbe.width}×{node.finalProbe.height}
                          </span>
                        )}
                        {node.finalProbe?.has_audio !== undefined && (
                          <span className="badge badge-muted" style={{ fontSize: 10 }}>
                            {node.finalProbe.has_audio ? "含音轨" : "无音轨"}
                          </span>
                        )}
                        {node.finalSize !== undefined && (
                          <span className="badge badge-muted tnum" style={{ fontSize: 10 }}>
                            {formatBytes(node.finalSize)}
                          </span>
                        )}
                      </>
                    )}

                    {node.kind === "seam" && (
                      <span className="badge badge-muted" style={{ fontSize: 10 }}>
                        双击放大查看接缝
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Floating Top-Left Hint Badge */}
        <div className="canvas-hint-chip">
          <Sparkles size={13} style={{ color: "var(--cf-cyan)" }} />
          <span>滚轮缩放 · 拖拽画布平移 · 拖动卡片排版 · 点击看血缘 · 双击全屏灯箱</span>
        </div>

        {/* Floating Bottom-Center Jimeng-Style Toolbar */}
        <div className="canvas-toolbar" role="toolbar" aria-label="画布控制工具栏">
          <div className="canvas-toolbar-group">
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => adjustZoom(1 / 1.2)}
              title="缩小"
              aria-label="缩小画布"
            >
              <Minus size={13} />
            </button>
            <button
              type="button"
              className="btn btn-xs tnum"
              onClick={() => adjustZoom("reset")}
              title="重置为 100%"
              style={{ minWidth: 50 }}
            >
              {Math.round(view.zoom * 100)}%
            </button>
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => adjustZoom(1.2)}
              title="放大"
              aria-label="放大画布"
            >
              <Plus size={13} />
            </button>
          </div>

          <div className="canvas-toolbar-sep" />

          <div className="canvas-toolbar-group">
            <button type="button" className="btn btn-xs btn-primary" onClick={fitToView}>
              <Maximize2 size={12} /> 自适应全览
            </button>
            <button type="button" className="btn btn-xs" onClick={handleResetLayout}>
              <RotateCcw size={12} /> 整理排版
            </button>
          </div>

          <div className="canvas-toolbar-sep" />

          <div className="canvas-toolbar-group">
            {(
              [
                ["assets", "参考物料"],
                ["previs", "3D 预演"],
                ["shots", "分镜"],
                ["finals", "成片"],
                ["edges", "连线"],
              ] as Array<[keyof LayerVisibility, string]>
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={`pill-btn ${layers[k] ? "active" : ""}`}
                style={{ padding: "3px 8px", fontSize: 11 }}
                onClick={() => setLayers((prev) => ({ ...prev, [k]: !prev[k] }))}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Floating Bottom-Right Interactive Minimap */}
        <div
          className="canvas-minimap"
          aria-label="画布缩略导航图"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            minimapDragRef.current = true;
            jumpFromMinimap(e);
          }}
          onPointerMove={(e) => {
            if (!minimapDragRef.current) return;
            e.stopPropagation();
            jumpFromMinimap(e);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            minimapDragRef.current = false;
          }}
        >
          <svg width={MM_W} height={MM_H} viewBox={`0 0 ${MM_W} ${MM_H}`}>
            {visibleNodes.map((n) => {
              const fill =
                n.id === selectedNodeId
                  ? "#38bdf8"
                  : n.lane === "assets"
                    ? "#38bdf8"
                    : n.lane === "previs"
                      ? "#f59e0b"
                      : n.lane === "finals"
                        ? "#34d399"
                        : "#93c5fd";
              return (
                <rect
                  key={n.id}
                  x={n.x * mmScale + mmOffsetX}
                  y={n.y * mmScale + mmOffsetY}
                  width={Math.max(4, n.w * mmScale)}
                  height={Math.max(3, n.h * mmScale)}
                  rx={1.5}
                  fill={fill}
                  opacity={n.id === selectedNodeId ? 1 : 0.7}
                />
              );
            })}
            <rect
              x={vpWorldX * mmScale + mmOffsetX}
              y={vpWorldY * mmScale + mmOffsetY}
              width={Math.max(12, vpWorldW * mmScale)}
              height={Math.max(10, vpWorldH * mmScale)}
              rx={2}
              fill="rgba(56, 189, 248, 0.14)"
              stroke="#38bdf8"
              strokeWidth={1.2}
            />
          </svg>
        </div>

        {/* Floating Right-Side Inspector Panel (Non-blocking) */}
        {selectedNode && (
          <aside
            className="canvas-inspector"
            aria-label="节点详情检视器"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="canvas-inspector-head">
              <div style={{ minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span className="badge badge-cyan" style={{ fontSize: 10 }}>
                    {selectedNode.kind === "shot"
                      ? "分镜 Shot"
                      : selectedNode.kind === "previs"
                        ? "3D 预演"
                        : selectedNode.kind === "asset"
                          ? "参考物料"
                          : selectedNode.kind === "final"
                            ? "成片母带"
                            : "接缝对比"}
                  </span>
                  <strong style={{ fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {selectedNode.title}
                  </strong>
                </div>
                {selectedNode.subtitle && (
                  <div className="mono muted" style={{ fontSize: 11, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis" }}>
                    {selectedNode.subtitle}
                  </div>
                )}
              </div>
              <div className="pill-group" style={{ flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn btn-xs btn-primary"
                  onClick={() => openNodeLightbox(selectedNode)}
                >
                  <Eye size={12} /> 全屏灯箱
                </button>
                <button
                  type="button"
                  className="btn btn-icon"
                  style={{ width: 28, height: 28 }}
                  onClick={() => setSelectedNodeId(null)}
                  aria-label="关闭检视面板"
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            <div className="canvas-inspector-body">
              {/* Media Preview Stage (On-demand single player!) */}
              {inspectorShot && (
                <div className="media-stage">
                  <div className="media-stage-tabs">
                    <div className="stage-tab-group">
                      {selectedNode.kind === "shot" && (
                        <button
                          type="button"
                          className={`stage-tab ${inspectorStage === "render" ? "active" : ""}`}
                          onClick={() => setInspectorStage("render")}
                        >
                          成片 Render
                        </button>
                      )}
                      {inspectorShot.previs_shaded_rel && (
                        <button
                          type="button"
                          className={`stage-tab ${inspectorStage === "shaded" ? "active" : ""}`}
                          onClick={() => setInspectorStage("shaded")}
                        >
                          3D 白模
                        </button>
                      )}
                      {inspectorShot.previs_depth_rel && (
                        <button
                          type="button"
                          className={`stage-tab ${inspectorStage === "depth" ? "active" : ""}`}
                          onClick={() => setInspectorStage("depth")}
                        >
                          3D 深度
                        </button>
                      )}
                    </div>
                    {inspectorShot.blender_script && (
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => void handleOpenBlenderScript(inspectorShot.blender_script!)}
                      >
                        <Code2 size={11} /> .py 脚本
                      </button>
                    )}
                  </div>
                  <div className="media-stage-viewport">
                    {inspectorVideoUrl ? (
                      <video
                        key={inspectorVideoUrl}
                        src={inspectorVideoUrl}
                        controls
                        preload="metadata"
                        playsInline
                      />
                    ) : selectedNode.thumbRel ? (
                      <img
                        src={mediaUrl(storyKey, selectedNode.thumbRel)}
                        alt={selectedNode.title}
                        style={{ maxHeight: 210, maxWidth: "100%", objectFit: "contain" }}
                      />
                    ) : (
                      <div className="media-empty-placeholder">暂无可播放视频</div>
                    )}
                  </div>
                  <div className="media-probe-bar tnum">
                    <span>
                      {inspectorShot.mode} · {inspectorShot.duration_sec.toFixed(1)}s
                      {inspectorShot.aligned_frames ? ` (${inspectorShot.aligned_frames}f)` : ""}
                    </span>
                    <span>
                      {inspectorShot.probe?.width && inspectorShot.probe?.height
                        ? `${inspectorShot.probe.width}×${inspectorShot.probe.height}`
                        : inspectorShot.effective_backend || ""}
                    </span>
                  </div>
                </div>
              )}

              {selectedNode.kind === "asset" && selectedNode.assetRel && (
                <div className="media-stage">
                  <div className="media-stage-viewport" style={{ minHeight: 160, maxHeight: 260, padding: 8 }}>
                    {selectedNode.mediaKind === "image" && (
                      <img
                        src={mediaUrl(storyKey, selectedNode.assetRel)}
                        alt={selectedNode.title}
                        style={{ maxWidth: "100%", maxHeight: 240, objectFit: "contain", borderRadius: 6 }}
                      />
                    )}
                    {selectedNode.mediaKind === "audio" && (
                      <div style={{ width: "100%", padding: "18px 8px" }}>
                        <audio
                          src={mediaUrl(storyKey, selectedNode.assetRel)}
                          controls
                          style={{ width: "100%" }}
                        />
                      </div>
                    )}
                    {selectedNode.mediaKind === "video" && inspectorVideoUrl && (
                      <video
                        key={inspectorVideoUrl}
                        src={inspectorVideoUrl}
                        controls
                        preload="metadata"
                        playsInline
                        style={{ maxHeight: 240 }}
                      />
                    )}
                  </div>
                </div>
              )}

              {selectedNode.kind === "final" && inspectorVideoUrl && (
                <div className="media-stage">
                  <div className="media-stage-viewport" style={{ minHeight: 190, maxHeight: 260 }}>
                    <video
                      key={inspectorVideoUrl}
                      src={inspectorVideoUrl}
                      controls
                      preload="metadata"
                      playsInline
                      style={{ maxHeight: 260 }}
                    />
                  </div>
                  <div className="media-probe-bar tnum">
                    <span>
                      {selectedNode.finalProbe?.width && selectedNode.finalProbe?.height
                        ? `${selectedNode.finalProbe.width}×${selectedNode.finalProbe.height}`
                        : "MP4"}
                      {selectedNode.finalProbe?.fps ? ` · ${Number(selectedNode.finalProbe.fps).toFixed(0)}fps` : ""}
                    </span>
                    <span>
                      {formatDuration(selectedNode.finalProbe?.duration)} · {formatBytes(selectedNode.finalSize)}
                    </span>
                  </div>
                </div>
              )}

              {selectedNode.kind === "seam" && selectedNode.seamRel && (
                <div className="media-stage">
                  <img
                    src={mediaUrl(storyKey, selectedNode.seamRel)}
                    alt={selectedNode.title}
                    style={{ width: "100%", display: "block" }}
                  />
                </div>
              )}

              {/* Asset Cast / Location Contract Details */}
              {(selectedNode.castSpecs || []).map((cs) => (
                <div key={cs.id} className="inspector-section">
                  <div className="inspector-section-title">
                    角色契约 · {cs.name} ({cs.id})
                  </div>
                  <div style={{ fontSize: 12, color: "var(--cf-text-secondary)" }}>
                    {cs.identity_anchor}
                  </div>
                  {cs.wardrobe_lock && (
                    <div style={{ fontSize: 12, color: "var(--cf-muted)", marginTop: 4 }}>
                      服装锁：{cs.wardrobe_lock}
                    </div>
                  )}
                </div>
              ))}
              {(selectedNode.locationSpecs || []).map((ls) => (
                <div key={ls.id} className="inspector-section">
                  <div className="inspector-section-title">
                    场景契约 · {ls.name} ({ls.id})
                  </div>
                  <div style={{ fontSize: 12, color: "var(--cf-text-secondary)" }}>
                    {ls.spatial_layout}
                  </div>
                  {ls.lighting_lock && (
                    <div style={{ fontSize: 12, color: "var(--cf-muted)", marginTop: 4 }}>
                      布光锁：{ls.lighting_lock}
                    </div>
                  )}
                </div>
              ))}

              {/* Shot Take Switcher & Review Decisions */}
              {selectedNode.kind === "shot" && inspectorShot && (
                <>
                  {inspectorShot.takes && inspectorShot.takes.length > 0 && (
                    <div className="inspector-section">
                      <div className="inspector-section-title">版本切换 (Takes)</div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <select
                          className="select tnum"
                          style={{ flex: 1, fontSize: 12 }}
                          value={selectedTake}
                          onChange={(e) => setSelectedTake(e.target.value)}
                        >
                          {inspectorShot.takes.map((t) => (
                            <option key={t.take_id} value={t.take_id}>
                              {t.take_id}
                              {t.take_id === inspectorShot.active_take ? " [当前]" : ""}
                              {typeof t.duration_sec === "number" ? ` (${t.duration_sec.toFixed(1)}s)` : ""}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={pickingTake || !selectedTake || selectedTake === inspectorShot.active_take}
                          onClick={() => void handlePickTake(inspectorShot.id, selectedTake)}
                        >
                          {pickingTake ? "切换中…" : "激活"}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="inspector-section">
                    <div className="inspector-section-title">审片判定 & 备注</div>
                    <div className="decision-row" style={{ marginBottom: 8 }}>
                      {DECISION_OPTIONS.map(({ key, label }) => {
                        const cur = state.decisions?.[inspectorShot.id]?.status || "";
                        const active = cur === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            className={`dec-btn ${active ? `active-${key}` : ""}`}
                            style={{ padding: "4px 8px", fontSize: 11.5 }}
                            onClick={() =>
                              void handleSaveDecision(inspectorShot.id, active ? "" : key, noteDraft)
                            }
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      className="input"
                      style={{ width: "100%", fontSize: 12 }}
                      placeholder="审片备注（失焦或回车自动保存）…"
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      onBlur={() => {
                        const saved = state.decisions?.[inspectorShot.id]?.note || "";
                        if (noteDraft !== saved) {
                          void handleSaveDecision(
                            inspectorShot.id,
                            state.decisions?.[inspectorShot.id]?.status || "",
                            noteDraft
                          );
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      }}
                    />
                  </div>
                </>
              )}

              {/* Prompt Inspector (Shot or Previs) */}
              {inspectorShot && (
                <div className="prompt-box">
                  <div className="prompt-tabs">
                    <div className="stage-tab-group">
                      <button
                        type="button"
                        className={`stage-tab ${inspectorPromptTab === "raw" ? "active" : ""}`}
                        onClick={() => setInspectorPromptTab("raw")}
                      >
                        原始提示词
                      </button>
                      <button
                        type="button"
                        className={`stage-tab ${inspectorPromptTab === "effective" ? "active" : ""}`}
                        onClick={() => setInspectorPromptTab("effective")}
                      >
                        编译 Effective
                      </button>
                      <button
                        type="button"
                        className={`stage-tab ${inspectorPromptTab === "continuity" ? "active" : ""}`}
                        onClick={() => setInspectorPromptTab("continuity")}
                      >
                        连戏备注
                      </button>
                    </div>
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={async () => {
                        const ok = await copyText(inspectorPromptText);
                        onNotify(ok ? "已复制提示词" : "复制失败", !ok);
                      }}
                    >
                      <Copy size={11} /> 复制
                    </button>
                  </div>
                  <pre className="prompt-pre" style={{ maxHeight: 200 }}>
                    {inspectorPromptText}
                  </pre>
                </div>
              )}

              {/* Upstream & Downstream Lineage Navigation Chips */}
              {(upstreamNodes.length > 0 || downstreamNodes.length > 0) && (
                <div className="inspector-section">
                  <div className="inspector-section-title">
                    <Layers size={12} /> 血缘关联导航
                  </div>
                  {upstreamNodes.length > 0 && (
                    <div style={{ marginBottom: 8 }}>
                      <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
                        上游输入 ({upstreamNodes.length})
                      </div>
                      <div className="pill-group">
                        {upstreamNodes.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            className="btn btn-xs"
                            onClick={() => focusNode(n.id)}
                          >
                            {n.kind === "previs" ? <Box size={11} /> : <ImageIcon size={11} />}
                            {n.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {downstreamNodes.length > 0 && (
                    <div>
                      <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
                        下游引用 ({downstreamNodes.length})
                      </div>
                      <div className="pill-group">
                        {downstreamNodes.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            className="btn btn-xs"
                            onClick={() => focusNode(n.id)}
                          >
                            <LayoutGrid size={11} /> {n.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
