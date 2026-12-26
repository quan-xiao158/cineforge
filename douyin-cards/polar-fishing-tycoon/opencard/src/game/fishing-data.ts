export type Phase = "idle" | "playing" | "result";
export type CastPhase =
  | "ready_to_cast"
  | "casting"
  | "reeling_back"
  | "processing";

export type BadgeId = "tension_master" | "big_net_catcher" | "polar_rookie";

export type CardSave = {
  bestCash: number;
  bestSteaks: number;
  lastCash: number;
  lastBadge: string;
  plays: number;
};

export type WaypointSpec = {
  index: number;
  label: string;
  xPct: number;
  yPct: number;
};

export type NetRibbonSpec = {
  index: number;
  leftPct: number;
  topPct: number;
  widthPct: number;
  angleDeg: number;
};

export type SwimmingFish = {
  id: number;
  xPct: number;
  yPct: number;
  speedPctPerSec: number;
  scale: number;
};

export type RoundResult = {
  cash: number;
  steaks: number;
  netUpgraded: boolean;
  recoilTriggered: boolean;
  badgeId: BadgeId;
  badgeName: string;
  teaser: string;
};

export const CARD_SAVE_KEY = "fishing_card_v1";
export const ROUND_DURATION_MS = 20000;
export const TICK_MS = 100;
export const BASE_NET_MAX = 3;
export const UPGRADED_NET_MAX = 4;
export const UPGRADE_COST = 40;
export const MAX_OUTPUT_STACK = 8;
export const STEAK_PRICE = 10;
export const RECOIL_DURATION_MS = 650;
export const PROCESS_DURATION_MS = 800;
export const UPGRADE_FLASH_MS = 700;
export const CUSTOMER_ANGRY_MS = 5000;

export const LEFT_STAKE_POS = { xPct: 13, yPct: 21 };
export const HERO_IDLE_POS = { xPct: 33, yPct: 31 };

export const WAYPOINTS: readonly WaypointSpec[] = [
  { index: 1, label: "1", xPct: 24, yPct: 71 },
  { index: 2, label: "2", xPct: 48, yPct: 79 },
  { index: 3, label: "3", xPct: 71, yPct: 66 },
  { index: 4, label: "4", xPct: 78, yPct: 35 },
] as const;

function buildRibbon(
  index: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  aspectRatio: number,
): NetRibbonSpec {
  const dx = x2 - x1;
  const dyScaled = (y2 - y1) * aspectRatio;
  const dist = Math.sqrt(dx * dx + dyScaled * dyScaled);
  const angleDeg = Math.round(((Math.atan2(dyScaled, dx) * 180) / Math.PI) * 10) / 10;
  return {
    index,
    leftPct: x1,
    topPct: y1,
    widthPct: Math.max(8, Math.round(dist * 10) / 10),
    angleDeg,
  };
}

export function computeNetRibbons(aspectRatio: number): NetRibbonSpec[] {
  const safeAspect =
    Number.isFinite(aspectRatio) && aspectRatio > 0.3 && aspectRatio < 4
      ? aspectRatio
      : 1.5;
  return [
    buildRibbon(
      1,
      LEFT_STAKE_POS.xPct,
      LEFT_STAKE_POS.yPct,
      WAYPOINTS[0].xPct,
      WAYPOINTS[0].yPct,
      safeAspect,
    ),
    buildRibbon(
      2,
      WAYPOINTS[0].xPct,
      WAYPOINTS[0].yPct,
      WAYPOINTS[1].xPct,
      WAYPOINTS[1].yPct,
      safeAspect,
    ),
    buildRibbon(
      3,
      WAYPOINTS[1].xPct,
      WAYPOINTS[1].yPct,
      WAYPOINTS[2].xPct,
      WAYPOINTS[2].yPct,
      safeAspect,
    ),
    buildRibbon(
      4,
      WAYPOINTS[2].xPct,
      WAYPOINTS[2].yPct,
      WAYPOINTS[3].xPct,
      WAYPOINTS[3].yPct,
      safeAspect,
    ),
  ];
}

export function createInitialFish(): SwimmingFish[] {
  return [
    { id: 1, xPct: 84, yPct: 38, speedPctPerSec: 13, scale: 1 },
    { id: 2, xPct: 56, yPct: 58, speedPctPerSec: 16, scale: 0.92 },
    { id: 3, xPct: 30, yPct: 74, speedPctPerSec: 11, scale: 0.86 },
    { id: 4, xPct: 92, yPct: 66, speedPctPerSec: 14.5, scale: 0.95 },
  ];
}

export function advanceFish(list: SwimmingFish[], dtSec: number): SwimmingFish[] {
  return list.map((fish) => {
    let nextX = fish.xPct - fish.speedPctPerSec * dtSec;
    if (nextX < -12) {
      nextX = 108;
    }
    return { ...fish, xPct: nextX };
  });
}

export function calcCatchSteaks(segments: number, netUpgraded: boolean): number {
  if (segments <= 0) return 0;
  if (netUpgraded && segments >= 4) return 6;
  if (segments === 3) return 4;
  if (segments === 2) return 3;
  return 2;
}

export function generateRoundId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.floor(Math.random() * 1296)
    .toString(36)
    .padStart(2, "0");
  return `r${ts}${rand}`.slice(0, 20);
}

export function calcRoundResult(
  cash: number,
  steaks: number,
  netUpgraded: boolean,
  recoilTriggered: boolean,
): RoundResult {
  let badgeId: BadgeId = "polar_rookie";
  let badgeName = "极地新星";
  if (netUpgraded && cash >= 80) {
    badgeId = "big_net_catcher";
    badgeName = "大网捕手";
  } else if (recoilTriggered || cash >= 50) {
    badgeId = "tension_master";
    badgeName = "张力大师";
  }

  return {
    cash,
    steaks,
    netUpgraded,
    recoilTriggered,
    badgeId,
    badgeName,
    teaser: "去完整渔场雇工人、建传送带、解锁鱼汤锅与石板烧烤!",
  };
}

export function buildLandingPath(opts: {
  phase: Phase;
  cash: number;
  steaks: number;
  netUpgraded: boolean;
  recoilTriggered: boolean;
  roundId: string;
}): string {
  if (opts.phase === "idle" && opts.cash <= 0) {
    return "pages/index/index?from=card";
  }
  const safeCash = Math.max(0, Math.min(200, Math.round(opts.cash)));
  const safeSteaks = Math.max(0, Math.min(50, Math.round(opts.steaks)));
  const netUp = opts.netUpgraded ? "1" : "0";
  const recoil = opts.recoilTriggered ? "1" : "0";
  const rid = encodeURIComponent(opts.roundId.slice(0, 24));
  return `pages/index/index?from=card&cash=${safeCash}&steaks=${safeSteaks}&netUp=${netUp}&recoil=${recoil}&roundId=${rid}`;
}

export const DEFAULT_CARD_SAVE: CardSave = {
  bestCash: 0,
  bestSteaks: 0,
  lastCash: 0,
  lastBadge: "",
  plays: 0,
};

export function loadCardSave(taro: openCardTaro | undefined): CardSave {
  if (!taro || typeof taro.getStorageSync !== "function") {
    return { ...DEFAULT_CARD_SAVE };
  }
  try {
    const raw = taro.getStorageSync(CARD_SAVE_KEY);
    if (!raw || typeof raw !== "object") {
      return { ...DEFAULT_CARD_SAVE };
    }
    const rec = raw as Record<string, unknown>;
    return {
      bestCash:
        typeof rec.bestCash === "number" && Number.isFinite(rec.bestCash)
          ? rec.bestCash
          : 0,
      bestSteaks:
        typeof rec.bestSteaks === "number" && Number.isFinite(rec.bestSteaks)
          ? rec.bestSteaks
          : 0,
      lastCash:
        typeof rec.lastCash === "number" && Number.isFinite(rec.lastCash)
          ? rec.lastCash
          : 0,
      lastBadge: typeof rec.lastBadge === "string" ? rec.lastBadge : "",
      plays:
        typeof rec.plays === "number" && Number.isFinite(rec.plays)
          ? rec.plays
          : 0,
    };
  } catch {
    return { ...DEFAULT_CARD_SAVE };
  }
}

export function saveCardResult(
  taro: openCardTaro | undefined,
  prev: CardSave,
  cash: number,
  steaks: number,
  badgeName: string,
): CardSave {
  const next: CardSave = {
    bestCash: Math.max(prev.bestCash, cash),
    bestSteaks: Math.max(prev.bestSteaks, steaks),
    lastCash: cash,
    lastBadge: badgeName,
    plays: prev.plays + 1,
  };
  if (taro && typeof taro.setStorageSync === "function") {
    try {
      taro.setStorageSync(CARD_SAVE_KEY, next);
    } catch {
      // ignore storage write failure
    }
  }
  return next;
}
