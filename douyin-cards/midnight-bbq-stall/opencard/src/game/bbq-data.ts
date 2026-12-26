import type { CardAssetKey } from "@/assets/manifest";

export type CardSkewerId = "pork" | "ricecake" | "gizzard";
export type HeatStage = "raw" | "tender" | "golden" | "burnt";
export type TitleId =
  | "god"
  | "master"
  | "juicy"
  | "apprentice"
  | "raw"
  | "charcoal";
export type CustomerId = "driver" | "coder" | "blogger" | "runner" | "auntie";
export type CustomerMood = "happy" | "angry";

export type CardSave = {
  best: number;
  lastScore: number;
  lastTitle: string;
  plays: number;
};

export type SkewerConfig = {
  id: CardSkewerId;
  name: string;
  speed: number;
  speedHint: string;
  rawAsset: CardAssetKey;
  goldenAsset: CardAssetKey;
};

export type SkewerState = {
  id: CardSkewerId;
  activeSide: 0 | 1;
  heat: [number, number];
  cuminCount: number;
  sauceCount: number;
  isFlipping: boolean;
  flipSeq: number;
  sparkSeq: number;
  sparkActive: boolean;
  cuminSeq: number;
  cuminActive: boolean;
  sauceSeq: number;
  sauceActive: boolean;
  goldenFlashSeq: number;
  goldenFlashActive: boolean;
  burnShakeSeq: number;
  burnTriggered: boolean;
  floatText: string;
  floatKind: "flip" | "cumin" | "sauce" | "golden" | "burnt" | "";
  floatSeq: number;
};

export type SkewerSummary = {
  id: CardSkewerId;
  name: string;
  stage: HeatStage;
  stageLabel: string;
  score: number;
};

export type RoundResult = {
  score: number;
  titleId: TitleId;
  titleName: string;
  burntCount: number;
  maxCombo: number;
  customerId: CustomerId;
  customerName: string;
  customerMood: CustomerMood;
  customerAsset: CardAssetKey;
  quote: string;
  summaries: SkewerSummary[];
};

export const CARD_SAVE_KEY = "bbq_card_v1";
export const ROUND_DURATION_MS = 10000;
export const TICK_MS = 100;
export const COMBO_WINDOW_MS = 2000;

export const CARD_SKEWER_CONFIGS: readonly SkewerConfig[] = [
  {
    id: "pork",
    name: "五花肉",
    speed: 14,
    speedHint: "中速·冒油香",
    rawAsset: "skewer-pork-raw",
    goldenAsset: "skewer-pork-golden",
  },
  {
    id: "ricecake",
    name: "爆浆年糕",
    speed: 18,
    speedHint: "快熟·防烤焦",
    rawAsset: "skewer-ricecake-raw",
    goldenAsset: "skewer-ricecake-golden",
  },
  {
    id: "gizzard",
    name: "焦香掌中宝",
    speed: 13,
    speedHint: "脆骨·双面烤",
    rawAsset: "skewer-gizzard-raw",
    goldenAsset: "skewer-gizzard-golden",
  },
] as const;

export const SKEWER_CONFIG_MAP: Record<CardSkewerId, SkewerConfig> = {
  pork: CARD_SKEWER_CONFIGS[0],
  ricecake: CARD_SKEWER_CONFIGS[1],
  gizzard: CARD_SKEWER_CONFIGS[2],
};

export function createInitialSkewers(): SkewerState[] {
  return CARD_SKEWER_CONFIGS.map((cfg) => ({
    id: cfg.id,
    activeSide: 0,
    heat: [0, 0],
    cuminCount: 0,
    sauceCount: 0,
    isFlipping: false,
    flipSeq: 0,
    sparkSeq: 0,
    sparkActive: false,
    cuminSeq: 0,
    cuminActive: false,
    sauceSeq: 0,
    sauceActive: false,
    goldenFlashSeq: 0,
    goldenFlashActive: false,
    burnShakeSeq: 0,
    burnTriggered: false,
    floatText: "",
    floatKind: "",
    floatSeq: 0,
  }));
}

export function getHeatStage(value: number): HeatStage {
  if (value >= 90) return "burnt";
  if (value >= 70) return "golden";
  if (value >= 40) return "tender";
  return "raw";
}

export function getStageLabel(stage: HeatStage): string {
  switch (stage) {
    case "raw":
      return "生";
    case "tender":
      return "鲜嫩";
    case "golden":
      return "黄金火候";
    case "burnt":
      return "烤糊了";
  }
}

export function getShortStageLabel(stage: HeatStage): string {
  switch (stage) {
    case "raw":
      return "生";
    case "tender":
      return "鲜嫩";
    case "golden":
      return "金黄";
    case "burnt":
      return "焦糊";
  }
}

export function isSkewerBurnt(skewer: SkewerState): boolean {
  return skewer.heat[0] >= 90 || skewer.heat[1] >= 90;
}

export function getSideScore(value: number): number {
  if (value < 40) return 20;
  if (value < 70) return 70;
  if (value < 90) return 100;
  return 0;
}

export function calcSkewerScore(skewer: SkewerState): number {
  const base = (getSideScore(skewer.heat[0]) + getSideScore(skewer.heat[1])) / 2;
  const burnt = isSkewerBurnt(skewer);
  const seasoningBonus = burnt
    ? 0
    : (skewer.cuminCount > 0 ? 5 : 0) + (skewer.sauceCount > 0 ? 5 : 0);
  return Math.min(100, Math.round(base + seasoningBonus));
}

function getSummaryStage(skewer: SkewerState): HeatStage {
  if (isSkewerBurnt(skewer)) return "burnt";
  const minHeat = Math.min(skewer.heat[0], skewer.heat[1]);
  const avgHeat = (skewer.heat[0] + skewer.heat[1]) / 2;
  if (skewer.heat[0] >= 70 && skewer.heat[1] >= 70) return "golden";
  if (avgHeat >= 55 && minHeat >= 40) return "tender";
  return getHeatStage(avgHeat);
}

type TitleMeta = {
  titleId: TitleId;
  titleName: string;
  customerId: CustomerId;
  customerName: string;
  customerMood: CustomerMood;
  quote: string;
};

const TITLE_TABLE: Record<TitleId, TitleMeta> = {
  charcoal: {
    titleId: "charcoal",
    titleName: "黑炭雕塑家",
    customerId: "driver",
    customerName: "夜班老周",
    customerMood: "angry",
    quote: "老周皱眉吐槽：师傅，这是煤还是串？黑烟都蹿房顶了！",
  },
  god: {
    titleId: "god",
    titleName: "炭火之神",
    customerId: "auntie",
    customerName: "隔壁王阿姨",
    customerMood: "happy",
    quote: "王阿姨直竖大拇指：双面金黄冒油香，这手艺能开总店！",
  },
  master: {
    titleId: "master",
    titleName: "金牌串神",
    customerId: "coder",
    customerName: "加班小林",
    customerMood: "happy",
    quote: "小林推推眼镜：外焦里嫩刚好黄金区，比零报错上线还爽！",
  },
  juicy: {
    titleId: "juicy",
    titleName: "爆汁小能手",
    customerId: "blogger",
    customerName: "美食博主阿糖",
    customerMood: "happy",
    quote: "阿糖眼睛发亮：滋滋冒油光太馋人了，这串闭眼出大片！",
  },
  apprentice: {
    titleId: "apprentice",
    titleName: "烟火学徒",
    customerId: "runner",
    customerName: "夜跑阿杰",
    customerMood: "happy",
    quote: "阿杰擦汗笑道：深夜烟火味有了，翻面再勤快点准封神！",
  },
  raw: {
    titleId: "raw",
    titleName: "夹生大侠",
    customerId: "driver",
    customerName: "夜班老周",
    customerMood: "angry",
    quote: "老周摊手直乐：师傅，这串还透着凉气呢，再多烤两秒呗？",
  },
};

export function calcRoundResult(
  skewers: SkewerState[],
  maxCombo: number,
): RoundResult {
  const summaries: SkewerSummary[] = skewers.map((skewer) => {
    const cfg = SKEWER_CONFIG_MAP[skewer.id];
    const stage = getSummaryStage(skewer);
    return {
      id: skewer.id,
      name: cfg.name,
      stage,
      stageLabel: getShortStageLabel(stage),
      score: calcSkewerScore(skewer),
    };
  });

  const burntCount = skewers.filter(isSkewerBurnt).length;
  const avgScore =
    summaries.reduce((acc, item) => acc + item.score, 0) /
    Math.max(1, summaries.length);
  const comboBonus = Math.min(maxCombo, 10);
  const totalScore = Math.min(100, Math.round(avgScore + comboBonus));

  let titleId: TitleId = "raw";
  if (burntCount >= 2) {
    titleId = "charcoal";
  } else if (totalScore >= 95) {
    titleId = "god";
  } else if (totalScore >= 85) {
    titleId = "master";
  } else if (totalScore >= 70) {
    titleId = "juicy";
  } else if (totalScore >= 50) {
    titleId = "apprentice";
  }

  const meta = TITLE_TABLE[titleId];
  const customerAsset =
    `customer-${meta.customerId}-${meta.customerMood}` as CardAssetKey;

  return {
    score: totalScore,
    titleId: meta.titleId,
    titleName: meta.titleName,
    burntCount,
    maxCombo,
    customerId: meta.customerId,
    customerName: meta.customerName,
    customerMood: meta.customerMood,
    customerAsset,
    quote: meta.quote,
    summaries,
  };
}

export const DEFAULT_CARD_SAVE: CardSave = {
  best: 0,
  lastScore: 0,
  lastTitle: "",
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
    const best =
      typeof rec.best === "number" && Number.isFinite(rec.best) ? rec.best : 0;
    const lastScore =
      typeof rec.lastScore === "number" && Number.isFinite(rec.lastScore)
        ? rec.lastScore
        : 0;
    const lastTitle = typeof rec.lastTitle === "string" ? rec.lastTitle : "";
    const plays =
      typeof rec.plays === "number" && Number.isFinite(rec.plays)
        ? rec.plays
        : 0;
    return { best, lastScore, lastTitle, plays };
  } catch {
    return { ...DEFAULT_CARD_SAVE };
  }
}

export function saveCardResult(
  taro: openCardTaro | undefined,
  prev: CardSave,
  score: number,
  titleId: TitleId,
): CardSave {
  const next: CardSave = {
    best: Math.max(prev.best, score),
    lastScore: score,
    lastTitle: titleId,
    plays: prev.plays + 1,
  };
  if (taro && typeof taro.setStorageSync === "function") {
    try {
      taro.setStorageSync(CARD_SAVE_KEY, next);
    } catch {
      // 存储写入失败不影响本局展示
    }
  }
  return next;
}
