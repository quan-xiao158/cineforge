import type { AudioAssetKey, ImageAssetKey } from "@/assets/manifest";

export type IngredientId = "corn" | "rice" | "ricecake";

export type TitleId =
  | "god"
  | "master"
  | "shy"
  | "uneven"
  | "early"
  | "explode";

export type NeighborId = "grandpa" | "boy" | "girl" | "student" | "auntie";

export type FireTier = "low" | "mid" | "high";

export type CardSave = {
  schemaVersion: 1;
  bestScore: number;
  bestPressure: number;
  lastScore: number;
  lastTitle: TitleId | "";
  plays: number;
};

export type IngredientSpec = {
  id: IngredientId;
  name: string;
  shortTag: string;
  surgeAt: number;
  goldenMin: number;
  goldenMax: number;
  godMin: number;
  bonusScore: number;
  hint: string;
  accentColor: string;
  basketAsset: ImageAssetKey;
};

export type TitleSpec = {
  id: TitleId;
  name: string;
  neighborId: NeighborId;
  mood: "happy" | "shocked";
  basketOverride: ImageAssetKey | null;
  sfx: AudioAssetKey;
  quote: string;
  isLongVibrate: boolean;
};

export type RoundResult = {
  ingredientId: IngredientId;
  ingredientName: string;
  pressure: number;
  exploded: boolean;
  deltaFromBoom: number;
  uniformity: number;
  crankCount: number;
  coalCount: number;
  score: number;
  donenessScore: number;
  donenessLabel: string;
  uniformityScore: number;
  uniformityLabel: string;
  ingredientBonus: number;
  titleId: TitleId;
  titleName: string;
  neighborAsset: ImageAssetKey;
  basketAsset: ImageAssetKey;
  mood: "happy" | "shocked";
  sfx: AudioAssetKey;
  isLongVibrate: boolean;
  quote: string;
  headline: string;
};

export const CARD_SAVE_KEY = "popcorn_card_v1";
export const ROUND_DURATION_MS = 10000;
export const LOOP_TICK_MS = 33;
export const INITIAL_FIRE_LEVEL = 48;
export const FIRE_DECAY_PER_SEC = 12;
export const COAL_ADD_STEP = 25;
export const CRANK_PRESSURE_NUDGE = 0;
export const CRANK_UNIFORMITY_STEP = 18;
export const SPIN_IMPULSE_DEG_PER_SEC = 520;
export const SPIN_MAX_DEG_PER_SEC = 1320;
export const SPIN_DAMPING_K = 1.44; // 520 / 1.44 ~= 361 deg full turn per tap
export const SCORCH_FIRE_THRESHOLD = 45;
export const SCORCH_IDLE_MS = 1400;
export const UNEVEN_UNIFORMITY_THRESHOLD = 55;
export const MIN_CRANKS_FOR_EVEN = 3;
export const EARLY_THRESHOLD = 65;
export const WARN_PRESSURE = 88;
export const WARN_TIME_MS = 2800;

export const INGREDIENT_LIST: readonly IngredientSpec[] = [
  {
    id: "corn",
    name: "甜玉米",
    shortTag: "稳火",
    surgeAt: 75,
    goldenMin: 86,
    goldenMax: 94.9,
    godMin: 95.0,
    bonusScore: 0,
    hint: "稳火控温 · 95神区",
    accentColor: "#FFC65C",
    basketAsset: "basket-corn",
  },
  {
    id: "rice",
    name: "大米花",
    shortTag: "+5分",
    surgeAt: 72,
    goldenMin: 85,
    goldenMax: 94.9,
    godMin: 95.0,
    bonusScore: 5,
    hint: "后段飙压 · 奖励+5",
    accentColor: "#FFE8B8",
    basketAsset: "basket-rice",
  },
  {
    id: "ricecake",
    name: "年糕片",
    shortTag: "+8分",
    surgeAt: 78,
    goldenMin: 86,
    goldenMax: 95.9,
    godMin: 96.0,
    bonusScore: 8,
    hint: "窄区高压 · 奖励+8",
    accentColor: "#FF9F5A",
    basketAsset: "basket-ricecake",
  },
] as const;

export const INGREDIENT_MAP: Record<IngredientId, IngredientSpec> = {
  corn: INGREDIENT_LIST[0],
  rice: INGREDIENT_LIST[1],
  ricecake: INGREDIENT_LIST[2],
};

export const TITLE_MAP: Record<TitleId, TitleSpec> = {
  god: {
    id: "god",
    name: "童年爆米花之神",
    neighborId: "boy",
    mood: "happy",
    basketOverride: null,
    sfx: "sfx_pop_god",
    quote: "小明眼睛放光：99极限卡点开炮，满巷子小孩都馋哭啦！",
    isLongVibrate: true,
  },
  master: {
    id: "master",
    name: "十里飘香老师傅",
    neighborId: "grandpa",
    mood: "happy",
    basketOverride: null,
    sfx: "sfx_pop_good",
    quote: "爷爷直竖大拇指：金黄酥脆满当当一柳筐，火候摇得真匀！",
    isLongVibrate: false,
  },
  shy: {
    id: "shy",
    name: "捂耳小怂包",
    neighborId: "girl",
    mood: "happy",
    basketOverride: null,
    sfx: "sfx_pop_shy",
    quote: "小雨捂耳朵：挺香挺安全，下回敢不敢多添一勺炭冲95？",
    isLongVibrate: false,
  },
  uneven: {
    id: "uneven",
    name: "半边黑锅侠",
    neighborId: "student",
    mood: "shocked",
    basketOverride: "basket-halfburnt",
    sfx: "sfx_pop_uneven",
    quote: "阿强挠头乐：一面夹生一面黑成炭！光烧火不摇炉可不行！",
    isLongVibrate: false,
  },
  early: {
    id: "early",
    name: "硌牙铁齿王",
    neighborId: "grandpa",
    mood: "shocked",
    basketOverride: "basket-raw",
    sfx: "sfx_pop_early",
    quote: "爷爷捂腮帮：火力不够没熟！生玉米豆差点崩掉大爷假牙！",
    isLongVibrate: false,
  },
  explode: {
    id: "explode",
    name: "村口拆迁队长",
    neighborId: "auntie",
    mood: "shocked",
    basketOverride: "basket-burnt",
    sfx: "sfx_pop_explode",
    quote: "张阿姨黑着脸：轰隆一声响，三条胡同的大鹅都被你震飞啦！",
    isLongVibrate: true,
  },
};

export function pickRandomIngredient(excludeId?: IngredientId): IngredientId {
  const candidates = excludeId
    ? INGREDIENT_LIST.filter((item) => item.id !== excludeId)
    : INGREDIENT_LIST;
  const idx = Math.floor(Math.random() * candidates.length);
  return (candidates[idx] ?? INGREDIENT_LIST[0]).id;
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function getFireTier(fireLevel: number): FireTier {
  if (fireLevel > 68) return "high";
  if (fireLevel >= 30) return "mid";
  return "low";
}

export function getFireLabel(fireLevel: number): string {
  const tier = getFireTier(fireLevel);
  if (tier === "high") return "烈火";
  if (tier === "mid") return "旺火";
  return "微火";
}

export function getFirePressureTag(fireLevel: number): string {
  const tier = getFireTier(fireLevel);
  if (tier === "high") return "烈火(飙压)";
  if (tier === "mid") return "旺火(升压)";
  return "微火(降压)";
}

export function getPressureRate(
  ingredient: IngredientSpec,
  fireLevel: number,
  pressure: number,
): number {
  let base: number;
  if (fireLevel < 30) {
    const t = (30 - fireLevel) / 30;
    base = -(1.5 + t * 5.5); // -1.5 to -7.0 / s (cooling)
    return base;
  }
  if (fireLevel <= 68) {
    const t = (fireLevel - 30) / 38;
    base = 5.5 + t * 9.5; // +5.5 to +15.0 / s
  } else {
    const t = (fireLevel - 68) / 32;
    base = 15.5 + t * 10.5; // +15.5 to +26.0 / s
  }

  let ingScale = 1.0;
  if (ingredient.id === "rice") {
    ingScale = pressure >= ingredient.surgeAt ? 1.18 : 0.96;
  } else if (ingredient.id === "ricecake") {
    ingScale = pressure >= ingredient.surgeAt ? 1.12 : 1.04;
  }
  return base * ingScale;
}

export function getUniformityDecayPerSec(fireLevel: number): number {
  if (fireLevel >= 68) return 14;
  if (fireLevel >= 45) return 9.5;
  return 4.5;
}

/** 0 -> -120deg, 50 -> 0deg, 100 -> +120deg (explosion pushes to +128deg) */
export function pressureToAngleDeg(pressure: number): number {
  const clamped = Math.max(0, Math.min(103.5, pressure));
  return -120 + (clamped / 100) * 240;
}

export function angleToFrameIndex(angleDeg: number): number {
  const raw = Math.round(angleDeg / 22.5);
  return ((raw % 16) + 16) % 16;
}

export function calcPopResult(params: {
  ingredientId: IngredientId;
  pressure: number;
  uniformity: number;
  crankCount: number;
  coalCount: number;
}): RoundResult {
  const ing = INGREDIENT_MAP[params.ingredientId];
  const pressure = round1(Math.max(0, params.pressure));
  const uniformity = Math.round(Math.max(0, Math.min(100, params.uniformity)));
  const exploded = pressure >= 100;
  const ingredientBonus = ing.bonusScore;
  const deltaFromBoom = exploded
    ? round1(pressure - 100)
    : round1(100 - pressure);

  let titleId: TitleId = "shy";
  let headline = "";
  let donenessScore = 8;
  let donenessLabel = "爆炉焦黑";

  if (exploded) {
    titleId = "explode";
    donenessScore = 8;
    donenessLabel = "爆炉焦黑";
    headline = `本局定格气压：${pressure.toFixed(1)}（已爆炉超压 +${deltaFromBoom.toFixed(1)} · 提前崩飞！）`;
  } else if (pressure < EARLY_THRESHOLD) {
    titleId = "early";
    donenessScore = Math.round(8 + (pressure / EARLY_THRESHOLD) * 28);
    donenessLabel = "火力不足·夹生";
    headline = `本局定格气压：${pressure.toFixed(1)}（距炸炉仅差 ${deltaFromBoom.toFixed(1)} · 火力不够没熟！）`;
  } else {
    if (pressure >= ing.godMin) {
      donenessScore = Math.round(
        61 + ((pressure - ing.godMin) / Math.max(0.1, 99.9 - ing.godMin)) * 4,
      );
      donenessLabel = "极限神火";
    } else if (pressure >= ing.goldenMin) {
      donenessScore = Math.round(
        53 + ((pressure - ing.goldenMin) / Math.max(0.1, ing.godMin - ing.goldenMin)) * 7,
      );
      donenessLabel = "金黄熟透";
    } else {
      donenessScore = Math.round(
        40 + ((pressure - EARLY_THRESHOLD) / Math.max(0.1, ing.goldenMin - EARLY_THRESHOLD)) * 12,
      );
      donenessLabel = "微熟欠火";
    }

    if (params.crankCount < MIN_CRANKS_FOR_EVEN || uniformity < UNEVEN_UNIFORMITY_THRESHOLD) {
      titleId = "uneven";
      headline = `本局定格气压：${pressure.toFixed(1)}（一面夹生一面黑成炭 · 均匀度${uniformity}%）`;
    } else if (pressure >= ing.godMin) {
      titleId = "god";
      headline = `本局定格气压：${pressure.toFixed(1)}（距炸炉仅差 ${deltaFromBoom.toFixed(1)}）`;
    } else if (pressure >= ing.goldenMin) {
      titleId = "master";
      headline = `本局定格气压：${pressure.toFixed(1)}（距炸炉仅差 ${deltaFromBoom.toFixed(1)}）`;
    } else {
      titleId = "shy";
      headline = `本局定格气压：${pressure.toFixed(1)}（距炸炉仅差 ${deltaFromBoom.toFixed(1)}）`;
    }
  }

  const effU =
    params.crankCount === 0
      ? Math.min(uniformity, 25)
      : params.crankCount < MIN_CRANKS_FOR_EVEN
        ? Math.min(uniformity, 48)
        : uniformity;
  const uniformityScore = Math.round((effU / 100) * 35);
  const uniformityLabel =
    effU >= 80 ? "粒粒匀称" : effU >= 55 ? "火候尚匀" : "半生半焦";
  const isGood = titleId === "god" || titleId === "master";
  const rawTotal = donenessScore + uniformityScore + (isGood ? ingredientBonus : 0);

  let rawScore = rawTotal;
  if (titleId === "explode") {
    rawScore = Math.min(28, Math.max(8, rawTotal));
  } else if (titleId === "early") {
    rawScore = Math.min(54, Math.max(12, rawTotal));
  } else if (titleId === "uneven") {
    rawScore = Math.min(64, Math.max(24, rawTotal));
  } else if (titleId === "shy") {
    rawScore = Math.min(84, Math.max(55, rawTotal));
  } else if (titleId === "master") {
    rawScore = Math.min(94, Math.max(76, rawTotal));
  } else {
    rawScore = Math.min(100, Math.max(90, rawTotal));
  }

  const spec = TITLE_MAP[titleId];
  const basketAsset = spec.basketOverride ?? ing.basketAsset;
  const neighborAsset = `char-${spec.neighborId}-${spec.mood}` as ImageAssetKey;

  return {
    ingredientId: params.ingredientId,
    ingredientName: ing.name,
    pressure,
    exploded,
    deltaFromBoom,
    uniformity,
    crankCount: params.crankCount,
    coalCount: params.coalCount,
    score: Math.max(0, Math.min(100, rawScore)),
    donenessScore,
    donenessLabel,
    uniformityScore,
    uniformityLabel,
    ingredientBonus,
    titleId: spec.id,
    titleName: spec.name,
    neighborAsset,
    basketAsset,
    mood: spec.mood,
    sfx: spec.sfx,
    isLongVibrate: spec.isLongVibrate,
    quote: spec.quote,
    headline,
  };
}

export const DEFAULT_CARD_SAVE: CardSave = {
  schemaVersion: 1,
  bestScore: 0,
  bestPressure: 0,
  lastScore: 0,
  lastTitle: "",
  plays: 0,
};

const VALID_TITLE_IDS = new Set<string>(Object.keys(TITLE_MAP));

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
    if (rec.schemaVersion !== 1) {
      return { ...DEFAULT_CARD_SAVE };
    }
    return {
      schemaVersion: 1,
      bestScore:
        typeof rec.bestScore === "number" && Number.isFinite(rec.bestScore)
          ? Math.max(0, Math.min(100, Math.round(rec.bestScore)))
          : 0,
      bestPressure:
        typeof rec.bestPressure === "number" && Number.isFinite(rec.bestPressure)
          ? round1(Math.max(0, Math.min(99.9, rec.bestPressure)))
          : 0,
      lastScore:
        typeof rec.lastScore === "number" && Number.isFinite(rec.lastScore)
          ? Math.max(0, Math.min(100, Math.round(rec.lastScore)))
          : 0,
      lastTitle:
        typeof rec.lastTitle === "string" && VALID_TITLE_IDS.has(rec.lastTitle)
          ? (rec.lastTitle as TitleId)
          : "",
      plays:
        typeof rec.plays === "number" && Number.isFinite(rec.plays)
          ? Math.max(0, Math.floor(rec.plays))
          : 0,
    };
  } catch {
    return { ...DEFAULT_CARD_SAVE };
  }
}

export function saveCardResult(
  taro: openCardTaro | undefined,
  prev: CardSave,
  result: RoundResult,
): CardSave {
  const safePressure = result.exploded ? prev.bestPressure : Math.max(prev.bestPressure, result.pressure);
  const next: CardSave = {
    schemaVersion: 1,
    bestScore: Math.max(prev.bestScore, result.score),
    bestPressure: round1(safePressure),
    lastScore: result.score,
    lastTitle: result.titleId,
    plays: prev.plays + 1,
  };
  if (taro && typeof taro.setStorageSync === "function") {
    try {
      taro.setStorageSync(CARD_SAVE_KEY, next);
    } catch {
      // 存储失败不阻塞本局结算展示
    }
  }
  return next;
}
