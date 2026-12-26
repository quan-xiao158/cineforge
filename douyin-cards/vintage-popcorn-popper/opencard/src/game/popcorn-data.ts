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
  rateSlow: number;
  rateFast: number;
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
  sugarUsed: boolean;
  score: number;
  ingredientBonus: number;
  sugarBonus: number;
  titleId: TitleId;
  titleName: string;
  neighborAsset: ImageAssetKey;
  basketAsset: ImageAssetKey;
  mood: "happy" | "shocked";
  sfx: AudioAssetKey;
  isLongVibrate: boolean;
  quote: string;
};

export const CARD_SAVE_KEY = "popcorn_card_v1";
export const TICK_MS = 50;
export const CRANK_PRESSURE_STEP = 6.5;
export const CRANK_UNIFORMITY_STEP = 14;
export const SUGAR_MIN_PRESSURE = 50;
export const SUGAR_MAX_PRESSURE = 88;
export const SUGAR_BONUS_SCORE = 8;
export const WARN_PRESSURE = 88;
export const MIN_CRANKS_FOR_EVEN = 3;
export const EARLY_THRESHOLD = 65;

export const INGREDIENT_LIST: readonly IngredientSpec[] = [
  {
    id: "corn",
    name: "甜玉米",
    shortTag: "稳火",
    rateSlow: 5.2,
    rateFast: 10.5,
    surgeAt: 75,
    goldenMin: 86,
    goldenMax: 94.9,
    godMin: 95.0,
    bonusScore: 0,
    hint: "稳步升温 · 95.0神区",
    accentColor: "#FFC65C",
    basketAsset: "basket-corn",
  },
  {
    id: "rice",
    name: "大米花",
    shortTag: "+5分",
    rateSlow: 4.8,
    rateFast: 14.0,
    surgeAt: 72,
    goldenMin: 85,
    goldenMax: 94.9,
    godMin: 95.0,
    bonusScore: 5,
    hint: "后段狂飙 · 奖励+5",
    accentColor: "#FFE8B8",
    basketAsset: "basket-rice",
  },
  {
    id: "ricecake",
    name: "年糕片",
    shortTag: "+8分",
    rateSlow: 5.8,
    rateFast: 12.5,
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
    quote: "小明眼睛放光：99极限开炮，满巷子小孩都馋哭啦！",
    isLongVibrate: true,
  },
  master: {
    id: "master",
    name: "十里飘香老师傅",
    neighborId: "grandpa",
    mood: "happy",
    basketOverride: null,
    sfx: "sfx_pop_good",
    quote: "爷爷直竖大拇指：金黄酥脆满当当一柳筐，老冰糖挂霜真香！",
    isLongVibrate: false,
  },
  shy: {
    id: "shy",
    name: "捂耳小怂包",
    neighborId: "girl",
    mood: "happy",
    basketOverride: null,
    sfx: "sfx_pop_good",
    quote: "小雨捂耳朵：开早一点点也很香，下回再敢憋半秒冲95！",
    isLongVibrate: false,
  },
  uneven: {
    id: "uneven",
    name: "半边黑锅侠",
    neighborId: "student",
    mood: "shocked",
    basketOverride: "basket-burnt",
    sfx: "sfx_pop_uneven",
    quote: "阿强挠头乐：光烧火不摇把，一边焦黑一边生，手速得跟上！",
    isLongVibrate: false,
  },
  early: {
    id: "early",
    name: "硌牙铁齿王",
    neighborId: "grandpa",
    mood: "shocked",
    basketOverride: "basket-raw",
    sfx: "sfx_pop_early",
    quote: "爷爷捂腮帮：全是硬邦邦生玉米豆，大爷假牙差点崩掉半颗！",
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

export function getPressureRate(ingredient: IngredientSpec, pressure: number): number {
  return pressure >= ingredient.surgeAt ? ingredient.rateFast : ingredient.rateSlow;
}

/** 0 -> -120deg, 50 -> 0deg, 100 -> +120deg (explosion pushes to +128deg) */
export function pressureToAngleDeg(pressure: number): number {
  const clamped = Math.max(0, Math.min(103.5, pressure));
  return -120 + (clamped / 100) * 240;
}

export function calcPopResult(params: {
  ingredientId: IngredientId;
  pressure: number;
  uniformity: number;
  crankCount: number;
  sugarUsed: boolean;
}): RoundResult {
  const ing = INGREDIENT_MAP[params.ingredientId];
  const pressure = round1(Math.max(0, params.pressure));
  const uniformity = Math.round(Math.max(0, Math.min(100, params.uniformity)));
  const exploded = pressure >= 100;
  const sugarBonus = params.sugarUsed ? SUGAR_BONUS_SCORE : 0;
  const ingredientBonus = ing.bonusScore;

  let titleId: TitleId = "shy";
  let rawScore = 68;

  if (exploded) {
    titleId = "explode";
    rawScore = Math.max(12, Math.round(24 - (pressure - 100) * 2));
  } else if (pressure < EARLY_THRESHOLD) {
    titleId = "early";
    rawScore = Math.min(54, Math.max(15, Math.round(pressure * 0.72 + sugarBonus * 0.5)));
  } else if (params.crankCount < MIN_CRANKS_FOR_EVEN) {
    titleId = "uneven";
    rawScore = Math.min(62, Math.max(38, Math.round(pressure * 0.52 + uniformity * 0.16)));
  } else if (pressure >= ing.godMin) {
    titleId = "god";
    const span = Math.max(0.1, 99.9 - ing.godMin);
    const ratio = Math.min(1, (pressure - ing.godMin) / span);
    const precisionBonus = pressure >= 99.0 ? 2 : 0;
    rawScore = Math.min(
      100,
      Math.round(93 + ratio * 5 + precisionBonus + sugarBonus * 0.25 + ingredientBonus * 0.25),
    );
  } else if (pressure >= ing.goldenMin) {
    titleId = "master";
    const span = Math.max(0.1, ing.godMin - ing.goldenMin);
    const ratio = Math.min(1, (pressure - ing.goldenMin) / span);
    rawScore = Math.min(
      94,
      Math.round(80 + ratio * 6 + Math.round(uniformity / 34) + Math.round(sugarBonus * 0.5) + Math.round(ingredientBonus * 0.4)),
    );
  } else {
    titleId = "shy";
    const span = Math.max(0.1, ing.goldenMin - EARLY_THRESHOLD);
    const ratio = Math.min(1, (pressure - EARLY_THRESHOLD) / span);
    rawScore = Math.min(
      84,
      Math.round(62 + ratio * 11 + Math.round(sugarBonus * 0.6) + Math.round(ingredientBonus * 0.4)),
    );
  }

  const spec = TITLE_MAP[titleId];
  const basketAsset = spec.basketOverride ?? ing.basketAsset;
  const neighborAsset = `char-${spec.neighborId}-${spec.mood}` as ImageAssetKey;
  const deltaFromBoom = exploded
    ? round1(pressure - 100)
    : round1(100 - pressure);

  return {
    ingredientId: params.ingredientId,
    ingredientName: ing.name,
    pressure,
    exploded,
    deltaFromBoom,
    uniformity,
    crankCount: params.crankCount,
    sugarUsed: params.sugarUsed,
    score: Math.max(0, Math.min(100, rawScore)),
    ingredientBonus,
    sugarBonus,
    titleId: spec.id,
    titleName: spec.name,
    neighborAsset,
    basketAsset,
    mood: spec.mood,
    sfx: spec.sfx,
    isLongVibrate: spec.isLongVibrate,
    quote: spec.quote,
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
