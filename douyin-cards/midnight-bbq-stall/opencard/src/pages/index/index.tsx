import { useCallback, useEffect, useRef, useState } from "react";
import { Image, Text, View } from "@tarojs/components";
import Taro, {
  useCardTaro,
  useDidHide,
  useDidShow,
  useLoad,
  useReady,
  useUnload,
} from "@tarojs/taro";
import { navigateToMiniProgram } from "@open-dy/vibecoding-sdk-opencard/interest-card/runtime/opencard";
import { ASSETS } from "@/assets/manifest";
import {
  CARD_SKEWER_CONFIGS,
  COMBO_WINDOW_MS,
  DEFAULT_CARD_SAVE,
  ROUND_DURATION_MS,
  SKEWER_CONFIG_MAP,
  TICK_MS,
  calcRoundResult,
  createInitialSkewers,
  getHeatStage,
  getStageLabel,
  isSkewerBurnt,
  loadCardSave,
  saveCardResult,
  type CardSave,
  type RoundResult,
  type SkewerState,
} from "@/game/bbq-data";
import {
  extractOpenCardLoadData,
  resolveCardData,
  type OpenCardLoadData,
} from "@/services/card-data";
import "./index.css";

type Phase = "idle" | "playing" | "result";

type RectQueryResult = {
  height?: number;
  width?: number;
};

type MinimalSelectorQuery = {
  select: (selector: string) => {
    boundingClientRect: () => unknown;
  };
  exec: (cb: (res: unknown[]) => void) => void;
};

type PageWithSetData = {
  setData?: (payload: Record<string, unknown>) => void;
};

// 组件外去重预加载目标小程序列表；APP_ID 由构建阶段注入
const miniAppPreloadAppList = [APP_ID].filter((id) => id.length > 0);

const CUMIN_GRAINS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const OIL_SPARKS = [1, 2, 3, 4, 5, 6, 7, 8];
const SAUCE_DROPS = [1, 2, 3, 4, 5, 6];
const GLAZE_SPOTS = [1, 2, 3, 4, 5];
const CUMIN_FLECKS_BASE = [1, 2, 3, 4, 5, 6, 7, 8];
const CUMIN_FLECKS_EXTRA = [9, 10, 11, 12, 13, 14];
const SIZZLE_SPARKS = [1, 2, 3, 4];

export default function IndexPage() {
  const taroRef = useRef<openCardTaro>();
  const pageRef = useRef<PageWithSetData | null>(
    (Taro.getCurrentInstance().page as PageWithSetData | null) ?? null,
  );
  const mountedRef = useRef(true);
  const bootstrappedRef = useRef(false);
  const loadDataRef = useRef<OpenCardLoadData>();
  const miniAppReadyRef = useRef(false);
  const miniAppShownRef = useRef(false);
  const miniAppPreloadAttemptedRef = useRef(false);
  const ttiSentRef = useRef(false);

  const [shown, setShown] = useState(false);
  const [bodyHeight, setBodyHeight] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [timeLeftMs, setTimeLeftMs] = useState(ROUND_DURATION_MS);
  const [skewers, setSkewers] = useState<SkewerState[]>(() =>
    createInitialSkewers(),
  );
  const [combo, setCombo] = useState(0);
  const [comboSeq, setComboSeq] = useState(0);
  const [isIgnited, setIsIgnited] = useState(false);
  const [charcoalFlareSeq, setCharcoalFlareSeq] = useState(0);
  const [charcoalFlareActive, setCharcoalFlareActive] = useState(false);
  const [result, setResult] = useState<RoundResult | null>(null);
  const [cardSave, setCardSave] = useState<CardSave>(DEFAULT_CARD_SAVE);

  const phaseRef = useRef<Phase>("idle");
  const charcoalFlareSeqRef = useRef(0);
  const timeLeftMsRef = useRef(ROUND_DURATION_MS);
  const skewersRef = useRef<SkewerState[]>(skewers);
  const comboRef = useRef(0);
  const maxComboRef = useRef(0);
  const lastActionTsRef = useRef(0);
  const cardSaveRef = useRef<CardSave>(DEFAULT_CARD_SAVE);
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeTimeoutsRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  phaseRef.current = phase;
  skewersRef.current = skewers;
  cardSaveRef.current = cardSave;

  const clearScheduledTimeouts = useCallback(() => {
    const list = activeTimeoutsRef.current;
    for (let i = 0; i < list.length; i += 1) {
      clearTimeout(list[i]);
    }
    activeTimeoutsRef.current = [];
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, delayMs: number) => {
    const id = setTimeout(() => {
      activeTimeoutsRef.current = activeTimeoutsRef.current.filter(
        (item) => item !== id,
      );
      if (mountedRef.current) {
        fn();
      }
    }, delayMs);
    activeTimeoutsRef.current.push(id);
  }, []);

  const stopTickLoop = useCallback(() => {
    if (tickTimerRef.current !== null) {
      clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
  }, []);

  const measureBodyHeight = useCallback(() => {
    const taro = taroRef.current;
    if (!taro || typeof taro.createSelectorQuery !== "function") {
      return;
    }
    try {
      const query = taro.createSelectorQuery() as unknown as MinimalSelectorQuery;
      query.select(".widget-body").boundingClientRect();
      query.exec((res) => {
        if (!mountedRef.current || !Array.isArray(res)) {
          return;
        }
        const rect = res[0] as RectQueryResult | null | undefined;
        if (rect && typeof rect.height === "number" && rect.height > 0) {
          setBodyHeight(rect.height);
        }
      });
    } catch {
      // 测量失败保持默认小档布局
    }
  }, []);

  const tryPreloadMiniApps = useCallback(() => {
    if (
      miniAppPreloadAttemptedRef.current ||
      !miniAppReadyRef.current ||
      !miniAppShownRef.current
    ) {
      return;
    }
    const taro = taroRef.current;
    if (!taro) {
      return;
    }
    miniAppPreloadAttemptedRef.current = true;
    if (miniAppPreloadAppList.length === 0) {
      return;
    }
    if (typeof taro.preloadMiniApp !== "function") {
      return;
    }
    try {
      void Promise.resolve(
        taro.preloadMiniApp({ appList: miniAppPreloadAppList }),
      ).catch(() => undefined);
    } catch {
      // best-effort
    }
  }, []);

  const bootstrapCardData = useCallback(async () => {
    const taro = taroRef.current;
    if (!taro) {
      return;
    }
    const loadedSave = loadCardSave(taro);
    if (mountedRef.current) {
      setCardSave(loadedSave);
    }
    try {
      await resolveCardData(taro, loadDataRef.current);
    } catch {
      // 纯客户端模式允许忽略远端数据异常
    }
    if (mountedRef.current) {
      Taro.nextTick(() => {
        measureBodyHeight();
      });
      scheduleTimeout(() => {
        measureBodyHeight();
      }, 150);
    }
  }, [measureBodyHeight, scheduleTimeout]);

  const tryBootstrapCardData = useCallback(() => {
    if (bootstrappedRef.current || !taroRef.current) {
      return;
    }
    bootstrappedRef.current = true;
    void bootstrapCardData();
  }, [bootstrapCardData]);

  const finishRound = useCallback(
    (finalSkewers: SkewerState[]) => {
      stopTickLoop();
      clearScheduledTimeouts();
      const roundResult = calcRoundResult(finalSkewers, maxComboRef.current);
      const nextSave = saveCardResult(
        taroRef.current,
        cardSaveRef.current,
        roundResult.score,
        roundResult.titleId,
      );
      setCardSave(nextSave);
      setResult(roundResult);
      setPhase("result");
    },
    [clearScheduledTimeouts, stopTickLoop],
  );

  const startTickLoop = useCallback(() => {
    stopTickLoop();
    tickTimerRef.current = setInterval(() => {
      if (!mountedRef.current || phaseRef.current !== "playing") {
        stopTickLoop();
        return;
      }

      const dtSec = TICK_MS / 1000;
      const prevSkewers = skewersRef.current;
      const goldenTriggered: Array<{ idx: number; seq: number }> = [];
      const floatTriggered: Array<{ idx: number; seq: number }> = [];

      const nextSkewers = prevSkewers.map((skewer, idx) => {
        const cfg = SKEWER_CONFIG_MAP[skewer.id];
        const nextHeat: [number, number] = [skewer.heat[0], skewer.heat[1]];
        const prevVal = nextHeat[skewer.activeSide];
        const updatedVal = Math.min(100, prevVal + cfg.speed * dtSec);
        nextHeat[skewer.activeSide] = updatedVal;

        const justBurnt = !skewer.burnTriggered && updatedVal >= 90;
        const justGolden = prevVal < 70 && updatedVal >= 70;

        if (justBurnt) {
          const nextFloatSeq = skewer.floatSeq + 1;
          floatTriggered.push({ idx, seq: nextFloatSeq });
          return {
            ...skewer,
            heat: nextHeat,
            burnTriggered: true,
            burnShakeSeq: skewer.burnShakeSeq + 1,
            floatText: "烤糊了!",
            floatKind: "burnt" as const,
            floatSeq: nextFloatSeq,
          };
        }

        if (justGolden) {
          const nextFloatSeq = skewer.floatSeq + 1;
          const nextGoldenSeq = skewer.goldenFlashSeq + 1;
          floatTriggered.push({ idx, seq: nextFloatSeq });
          goldenTriggered.push({ idx, seq: nextGoldenSeq });
          return {
            ...skewer,
            heat: nextHeat,
            goldenFlashSeq: nextGoldenSeq,
            goldenFlashActive: true,
            floatText: "黄金火候!",
            floatKind: "golden" as const,
            floatSeq: nextFloatSeq,
          };
        }

        return {
          ...skewer,
          heat: nextHeat,
        };
      });

      skewersRef.current = nextSkewers;
      setSkewers(nextSkewers);

      for (let i = 0; i < goldenTriggered.length; i += 1) {
        const { idx, seq } = goldenTriggered[i];
        scheduleTimeout(() => {
          setSkewers((prev) =>
            prev.map((item, itemIdx) =>
              itemIdx === idx && item.goldenFlashSeq === seq
                ? { ...item, goldenFlashActive: false }
                : item,
            ),
          );
        }, 600);
      }

      for (let i = 0; i < floatTriggered.length; i += 1) {
        const { idx, seq } = floatTriggered[i];
        scheduleTimeout(() => {
          setSkewers((prev) =>
            prev.map((item, itemIdx) =>
              itemIdx === idx && item.floatSeq === seq
                ? { ...item, floatText: "" }
                : item,
            ),
          );
        }, 740);
      }

      const nextMs = Math.max(0, timeLeftMsRef.current - TICK_MS);
      timeLeftMsRef.current = nextMs;
      setTimeLeftMs(nextMs);
      if (nextMs <= 0) {
        finishRound(nextSkewers);
      }
    }, TICK_MS);
  }, [finishRound, scheduleTimeout, stopTickLoop]);

  const registerCombo = useCallback(() => {
    const now = Date.now();
    const nextCombo =
      lastActionTsRef.current > 0 && now - lastActionTsRef.current <= COMBO_WINDOW_MS
        ? comboRef.current + 1
        : 1;
    lastActionTsRef.current = now;
    comboRef.current = nextCombo;
    if (nextCombo > maxComboRef.current) {
      maxComboRef.current = nextCombo;
    }
    setCombo(nextCombo);
    setComboSeq((seq) => seq + 1);
  }, []);

  const startRound = useCallback(() => {
    stopTickLoop();
    clearScheduledTimeouts();
    const freshSkewers = createInitialSkewers();
    skewersRef.current = freshSkewers;
    timeLeftMsRef.current = ROUND_DURATION_MS;
    comboRef.current = 0;
    maxComboRef.current = 0;
    lastActionTsRef.current = 0;
    phaseRef.current = "playing";

    setSkewers(freshSkewers);
    setCombo(0);
    setComboSeq(0);
    setCharcoalFlareActive(false);
    setResult(null);
    setTimeLeftMs(ROUND_DURATION_MS);
    setPhase("playing");
    setIsIgnited(true);

    scheduleTimeout(() => {
      setIsIgnited(false);
    }, 480);

    startTickLoop();
  }, [clearScheduledTimeouts, scheduleTimeout, startTickLoop, stopTickLoop]);

  const performFlip = useCallback(
    (index: number) => {
      const target = skewersRef.current[index];
      if (!target || target.isFlipping) {
        return;
      }

      registerCombo();
      const nextFlipSeq = target.flipSeq + 1;
      const nextSparkSeq = target.sparkSeq + 1;
      const nextFloatSeq = target.floatSeq + 1;
      const nextFlareSeq = charcoalFlareSeqRef.current + 1;
      charcoalFlareSeqRef.current = nextFlareSeq;
      setCharcoalFlareSeq(nextFlareSeq);
      setCharcoalFlareActive(true);

      setSkewers((prev) =>
        prev.map((item, idx) =>
          idx === index
            ? {
                ...item,
                isFlipping: true,
                flipSeq: nextFlipSeq,
                sparkSeq: nextSparkSeq,
                sparkActive: true,
                floatText: "翻面!",
                floatKind: "flip",
                floatSeq: nextFloatSeq,
              }
            : item,
        ),
      );

      scheduleTimeout(() => {
        setSkewers((prev) =>
          prev.map((item, idx) =>
            idx === index && item.flipSeq === nextFlipSeq
              ? {
                  ...item,
                  activeSide: item.activeSide === 0 ? 1 : 0,
                }
              : item,
          ),
        );
      }, 125);

      scheduleTimeout(() => {
        setSkewers((prev) =>
          prev.map((item, idx) =>
            idx === index && item.flipSeq === nextFlipSeq
              ? { ...item, isFlipping: false }
              : item,
          ),
        );
      }, 400);

      scheduleTimeout(() => {
        if (charcoalFlareSeqRef.current === nextFlareSeq) {
          setCharcoalFlareActive(false);
        }
      }, 380);

      scheduleTimeout(() => {
        setSkewers((prev) =>
          prev.map((item, idx) =>
            idx === index && item.sparkSeq === nextSparkSeq
              ? { ...item, sparkActive: false }
              : item,
          ),
        );
      }, 480);

      scheduleTimeout(() => {
        setSkewers((prev) =>
          prev.map((item, idx) =>
            idx === index && item.floatSeq === nextFloatSeq
              ? { ...item, floatText: "" }
              : item,
          ),
        );
      }, 740);
    },
    [registerCombo, scheduleTimeout],
  );

  const handleSkewerClick = useCallback(
    (index: number) => {
      if (phaseRef.current === "idle") {
        startRound();
        scheduleTimeout(() => {
          performFlip(index);
        }, 40);
        return;
      }
      if (phaseRef.current === "playing") {
        performFlip(index);
      }
    },
    [performFlip, scheduleTimeout, startRound],
  );

  const applySeasonToSkewer = useCallback(
    (targetIdx: number, kind: "cumin" | "sauce") => {
      if (phaseRef.current !== "playing") {
        return;
      }
      const current = skewersRef.current[targetIdx];
      if (!current || isSkewerBurnt(current)) {
        return;
      }

      const nextFloatSeq = current.floatSeq + 1;
      const nextEffectSeq =
        kind === "cumin" ? current.cuminSeq + 1 : current.sauceSeq + 1;

      const applyPatch = (list: SkewerState[]): SkewerState[] =>
        list.map((item, idx) => {
          if (idx !== targetIdx) {
            return item;
          }
          if (kind === "cumin") {
            return {
              ...item,
              cuminCount: item.cuminCount + 1,
              cuminSeq: nextEffectSeq,
              cuminActive: true,
              floatText: "+孜然",
              floatKind: "cumin",
              floatSeq: nextFloatSeq,
            };
          }
          return {
            ...item,
            sauceCount: item.sauceCount + 1,
            sauceSeq: nextEffectSeq,
            sauceActive: true,
            floatText: "+秘制酱",
            floatKind: "sauce",
            floatSeq: nextFloatSeq,
          };
        });

      skewersRef.current = applyPatch(skewersRef.current);
      setSkewers(applyPatch);

      scheduleTimeout(() => {
        const clearEffect = (list: SkewerState[]): SkewerState[] =>
          list.map((item, idx) => {
            if (idx !== targetIdx) return item;
            if (kind === "cumin" && item.cuminSeq === nextEffectSeq) {
              return { ...item, cuminActive: false };
            }
            if (kind === "sauce" && item.sauceSeq === nextEffectSeq) {
              return { ...item, sauceActive: false };
            }
            return item;
          });
        skewersRef.current = clearEffect(skewersRef.current);
        setSkewers(clearEffect);
      }, 700);

      scheduleTimeout(() => {
        const clearFloat = (list: SkewerState[]): SkewerState[] =>
          list.map((item, idx) =>
            idx === targetIdx && item.floatSeq === nextFloatSeq
              ? { ...item, floatText: "" }
              : item,
          );
        skewersRef.current = clearFloat(skewersRef.current);
        setSkewers(clearFloat);
      }, 740);
    },
    [scheduleTimeout],
  );

  const handleSeason = useCallback(
    (kind: "cumin" | "sauce") => {
      if (phaseRef.current !== "playing") {
        return;
      }
      const currentSkewers = skewersRef.current;
      const targetIndices: number[] = [];
      for (let i = 0; i < currentSkewers.length; i += 1) {
        if (!isSkewerBurnt(currentSkewers[i])) {
          targetIndices.push(i);
        }
      }
      if (targetIndices.length === 0) {
        return;
      }

      registerCombo();

      for (let order = 0; order < targetIndices.length; order += 1) {
        const targetIdx = targetIndices[order];
        if (order === 0) {
          applySeasonToSkewer(targetIdx, kind);
        } else {
          scheduleTimeout(() => {
            applySeasonToSkewer(targetIdx, kind);
          }, order * 90);
        }
      }
    },
    [applySeasonToSkewer, registerCombo, scheduleTimeout],
  );

  const handleServeEarly = useCallback(() => {
    if (phaseRef.current !== "playing") {
      return;
    }
    finishRound(skewersRef.current);
  }, [finishRound]);

  const handleOpenLanding = useCallback(() => {
    const taro = taroRef.current;
    if (!taro) {
      return;
    }
    let path = "pages/index/index?from=card";
    if (phase === "result" && result) {
      path = `pages/index/index?from=card&score=${encodeURIComponent(
        String(result.score),
      )}&title=${encodeURIComponent(result.titleId)}&burnt=${encodeURIComponent(
        String(result.burntCount),
      )}`;
    }
    void navigateToMiniProgram(taro, { path });
  }, [phase, result]);

  useLoad((...args: unknown[]) => {
    const query = args[0] as Record<string, unknown> | undefined;
    const data = args[1] as OpenCardLoadData | undefined;
    loadDataRef.current = extractOpenCardLoadData(query, data);
    tryBootstrapCardData();
  });

  useCardTaro((taro) => {
    taroRef.current = taro;
    tryBootstrapCardData();
    tryPreloadMiniApps();
    Taro.nextTick(() => {
      measureBodyHeight();
    });
  });

  useReady(() => {
    miniAppReadyRef.current = true;
    tryPreloadMiniApps();
    measureBodyHeight();
  });

  useDidShow(() => {
    miniAppShownRef.current = true;
    setShown(true);
    tryPreloadMiniApps();
    measureBodyHeight();
    if (phaseRef.current === "playing" && tickTimerRef.current === null) {
      startTickLoop();
    }
  });

  useDidHide(() => {
    setShown(false);
    stopTickLoop();
  });

  useUnload(() => {
    mountedRef.current = false;
    pageRef.current = null;
    stopTickLoop();
    clearScheduledTimeouts();
  });

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      stopTickLoop();
      clearScheduledTimeouts();
    };
  }, [clearScheduledTimeouts, stopTickLoop]);

  useEffect(() => {
    const page = pageRef.current;
    if (
      !shown ||
      bodyHeight <= 0 ||
      ttiSentRef.current ||
      typeof page?.setData !== "function"
    ) {
      return;
    }
    try {
      page.setData({ __lynx_timing_actual_tti: { stage: "game_ready" } });
      ttiSentRef.current = true;
    } catch {
      // 观测打点异常不影响交互
    }
  }, [shown, bodyHeight]);

  const isLargeLayout = bodyHeight >= 260;
  const isCompact = !isLargeLayout;
  const isUrgent = phase === "playing" && timeLeftMs <= 3000;
  const timerText = `${(timeLeftMs / 1000).toFixed(1)}s`;
  const bestText = cardSave.best > 0 ? `最佳 ${cardSave.best}分` : "双面金黄挑战";
  const centerStatusText =
    phase === "result"
      ? "深夜食客点评"
      : phase === "playing"
        ? "点串翻面控火"
        : bestText;

  const grillImgUrl = ASSETS["grill-stage"];
  const cuminIconUrl = ASSETS["icon-cumin"];
  const brushIconUrl = ASSETS["icon-brush"];
  const plateIconUrl = ASSETS["icon-plate"];
  const customerImgUrl = result ? ASSETS[result.customerAsset] : "";

  return (
    <View className="widget-root">
      {/* Header HUD */}
      <View className="widget-header">
        <View className="hud-timer-group">
          <View
            className={isUrgent ? "hud-ember-dot is-urgent" : "hud-ember-dot"}
          />
          <Text
            className={isUrgent ? "hud-timer-val is-urgent" : "hud-timer-val"}
          >
            {timerText}
          </Text>
        </View>

        <View className="hud-center">
          {phase === "playing" && combo > 0 ? (
            <Text key={comboSeq} className="hud-combo-val">
              {`连击 ×${combo}`}
            </Text>
          ) : (
            <Text className="hud-status-text">{centerStatusText}</Text>
          )}
        </View>

        {phase !== "result" ? (
          <View
            className="hud-landing-btn"
            ariaLabel="去开摊进入完整深夜烤串摊"
            onClick={handleOpenLanding}
          >
            <Text className="hud-landing-text">去开摊 ›</Text>
          </View>
        ) : (
          <Text className="hud-best-text">{`最佳 ${cardSave.best}分`}</Text>
        )}
      </View>

      {/* Main Body (Single Actual FMP Anchor) */}
      <View
        className="widget-body"
        __lynx_timing_flag="__lynx_timing_actual_fmp"
      >
        {phase !== "result" ? (
          <View className="grill-stage">
            {/* Layer 1: Charcoal Breathing Glow + Embers */}
            <View
              className={[
                "charcoal-glow",
                phase === "playing" ? "is-playing" : "",
                isIgnited ? "is-ignited" : "",
                isCompact ? "is-compact" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            />

            {charcoalFlareActive ? (
              <View
                key={`cf-${charcoalFlareSeq}`}
                className={
                  isCompact ? "charcoal-flare is-compact" : "charcoal-flare"
                }
              />
            ) : null}

            <View className="ember-layer">
              <View className="ember-dot ember-dot-1" />
              <View className="ember-dot ember-dot-2" />
              <View className="ember-dot ember-dot-3" />
              <View className="ember-dot ember-dot-4" />
            </View>

            {/* Layer 2: Cast-Iron Grill Base */}
            <View
              className={
                isCompact ? "grill-base-wrap is-compact" : "grill-base-wrap"
              }
            >
              {grillImgUrl ? (
                <Image
                  className="grill-base-img"
                  src={grillImgUrl}
                  mode="aspectFit"
                />
              ) : (
                <View className="grill-base-fallback" />
              )}
            </View>

            {phase === "idle" && isLargeLayout ? (
              <View className="idle-hint-bar">
                <View className="idle-hint-pill">
                  <Text className="idle-hint-text">点串翻面 · 双面金黄出炉</Text>
                </View>
              </View>
            ) : null}

            {/* Layer 3: 3 Interactive Skewers */}
            <View className="skewers-row">
              {skewers.map((skewer, idx) => {
                const cfg = CARD_SKEWER_CONFIGS[idx];
                const activeHeat = skewer.heat[skewer.activeSide];
                const otherHeat = skewer.heat[skewer.activeSide === 0 ? 1 : 0];
                const activeStage = getHeatStage(activeHeat);
                const otherStage = getHeatStage(otherHeat);
                const burnt = isSkewerBurnt(skewer);
                const visualStage = burnt ? "burnt" : activeStage;
                const showGolden = activeHeat >= 70;
                const rawUrl = ASSETS[cfg.rawAsset];
                const goldenUrl = ASSETS[cfg.goldenAsset];
                const subText =
                  phase === "idle"
                    ? cfg.speedHint
                    : getStageLabel(visualStage);
                const sideText = skewer.activeSide === 0 ? "A面" : "B面";
                const fillWidthStyle = {
                  width: `${Math.min(100, Math.round(activeHeat))}%`,
                };

                return (
                  <View
                    key={skewer.id}
                    className="skewer-col"
                    ariaLabel={`翻面${cfg.name}`}
                    onClick={() => handleSkewerClick(idx)}
                  >
                    <View className="skewer-visual-wrap">
                      <View
                        className={
                          isCompact
                            ? "skewer-anchor-box is-compact"
                            : "skewer-anchor-box"
                        }
                      >
                        {skewer.floatSeq > 0 && skewer.floatText ? (
                          <View
                            key={`fl-${skewer.floatSeq}`}
                            className="skewer-float-badge"
                          >
                            <Text
                              className={[
                                "skewer-float-text",
                                skewer.floatKind === "golden" ? "is-golden" : "",
                                skewer.floatKind === "burnt" ? "is-burnt" : "",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {skewer.floatText}
                            </Text>
                          </View>
                        ) : null}

                        {activeStage === "golden" && !burnt ? (
                          <View className="skewer-golden-halo" />
                        ) : null}

                        {phase === "playing" ? (
                          <View className="skewer-side-chip">
                            <Text className="skewer-side-chip-text">
                              {sideText}
                            </Text>
                          </View>
                        ) : null}

                        <View
                          key={`sh-${skewer.burnShakeSeq}`}
                          className={
                            skewer.burnShakeSeq > 0
                              ? "skewer-shake-wrap is-shaking"
                              : "skewer-shake-wrap"
                          }
                        >
                          <View
                            className={[
                              "skewer-flip-box",
                              isCompact ? "is-compact" : "",
                              skewer.isFlipping ? "is-flipping" : "",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {rawUrl ? (
                              <Image
                                className={[
                                  "skewer-img",
                                  "skewer-img-raw",
                                  showGolden ? "is-hidden" : "",
                                  burnt && !showGolden ? "is-burnt" : "",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                                src={rawUrl}
                                mode="aspectFit"
                              />
                            ) : (
                              <View className="skewer-placeholder" />
                            )}

                            {goldenUrl ? (
                              <Image
                                className={[
                                  "skewer-img",
                                  "skewer-img-golden",
                                  showGolden && !burnt ? "is-visible" : "",
                                  showGolden && burnt ? "is-burnt" : "",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                                src={goldenUrl}
                                mode="aspectFit"
                              />
                            ) : null}

                            {activeStage === "tender" && !burnt ? (
                              <View className="skewer-tender-tint" />
                            ) : null}

                            {burnt ? (
                              <View className="skewer-burnt-tint" />
                            ) : null}

                            {skewer.sauceCount > 0 && !burnt ? (
                              <View className="persistent-glaze-layer">
                                {GLAZE_SPOTS.map((num) => (
                                  <View
                                    key={num}
                                    className={`glaze-spot glaze-s-${num}`}
                                  />
                                ))}
                              </View>
                            ) : null}

                            {skewer.cuminCount > 0 && !burnt ? (
                              <View className="persistent-cumin-layer">
                                {CUMIN_FLECKS_BASE.map((num) => (
                                  <View
                                    key={num}
                                    className={`cumin-fleck cumin-f-${num}`}
                                  />
                                ))}
                                {skewer.cuminCount >= 2
                                  ? CUMIN_FLECKS_EXTRA.map((num) => (
                                      <View
                                        key={num}
                                        className={`cumin-fleck cumin-f-${num}`}
                                      />
                                    ))
                                  : null}
                              </View>
                            ) : null}

                            {skewer.sauceActive ? (
                              <View
                                key={`sc-${skewer.sauceSeq}`}
                                className="sauce-sheen-wrap"
                              >
                                <View className="sauce-sheen-bar" />
                                {SAUCE_DROPS.map((num) => (
                                  <View
                                    key={num}
                                    className={`sauce-drop sauce-d-${num}`}
                                  />
                                ))}
                              </View>
                            ) : null}
                          </View>

                          {phase === "playing" && activeHeat >= 40 && !burnt ? (
                            <View className="sizzle-layer">
                              {SIZZLE_SPARKS.map((num) => (
                                <View
                                  key={num}
                                  className={`sizzle-spark sizzle-sp-${num}`}
                                />
                              ))}
                            </View>
                          ) : null}

                          {skewer.goldenFlashActive ? (
                            <View
                              key={`gr-${skewer.goldenFlashSeq}`}
                              className="golden-ring-flash"
                            />
                          ) : null}

                          <View className={`skewer-smoke-wisp is-wisp-${idx}`} />

                          {skewer.cuminCount > 0 || skewer.sauceCount > 0 ? (
                            <View className="seasoning-badges">
                              {skewer.cuminCount > 0 ? (
                                <Text className="seasoning-tag is-cumin">孜</Text>
                              ) : null}
                              {skewer.sauceCount > 0 ? (
                                <Text className="seasoning-tag is-sauce">酱</Text>
                              ) : null}
                            </View>
                          ) : null}

                          {skewer.sparkActive ? (
                            <View
                              key={`sp-${skewer.sparkSeq}`}
                              className="spark-burst"
                            >
                              <View className="flip-steam-puff" />
                              {OIL_SPARKS.map((num) => (
                                <View
                                  key={num}
                                  className={`spark-p spark-p-${num}`}
                                />
                              ))}
                            </View>
                          ) : null}

                          {skewer.sauceActive && brushIconUrl ? (
                            <View
                              key={`br-${skewer.sauceSeq}`}
                              className={
                                isCompact
                                  ? "prop-brush-wrap is-compact"
                                  : "prop-brush-wrap"
                              }
                            >
                              <Image
                                className="prop-tool-img"
                                src={brushIconUrl}
                                mode="aspectFit"
                              />
                            </View>
                          ) : null}

                          {skewer.cuminActive && cuminIconUrl ? (
                            <View
                              key={`cj-${skewer.cuminSeq}`}
                              className={
                                isCompact
                                  ? "prop-cumin-wrap is-compact"
                                  : "prop-cumin-wrap"
                              }
                            >
                              <Image
                                className="prop-tool-img"
                                src={cuminIconUrl}
                                mode="aspectFit"
                              />
                            </View>
                          ) : null}

                          {skewer.cuminActive ? (
                            <View
                              key={`cm-${skewer.cuminSeq}`}
                              className="cumin-burst"
                            >
                              {CUMIN_GRAINS.map((num) => (
                                <View
                                  key={num}
                                  className={`cumin-grain cumin-g-${num}`}
                                />
                              ))}
                            </View>
                          ) : null}

                          {burnt ? (
                            <View className="burnt-smoke-wrap">
                              <View className="burnt-smoke-puff burnt-smoke-1" />
                              <View className="burnt-smoke-puff burnt-smoke-2" />
                              <View className="burnt-smoke-puff burnt-smoke-3" />
                            </View>
                          ) : null}
                        </View>
                      </View>
                    </View>

                    {/* Dual-side Heat Meter */}
                    <View className="skewer-meta">
                      <View className="heat-bar-row">
                        <View
                          className={
                            isCompact ? "heat-track is-compact" : "heat-track"
                          }
                        >
                          <View
                            className={`heat-fill is-${activeStage}`}
                            style={fillWidthStyle}
                          />
                          <View className="heat-golden-zone" />
                        </View>
                        <View
                          className={`other-side-dot is-${otherStage}`}
                        />
                      </View>

                      <View className="skewer-label-row">
                        <Text
                          className={
                            isCompact ? "skewer-name is-compact" : "skewer-name"
                          }
                        >
                          {cfg.name}
                        </Text>
                      </View>

                      {isLargeLayout ? (
                        <Text className={`skewer-sub is-${visualStage}`}>
                          {subText}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
            <View className="asset-prewarm">
              {brushIconUrl ? (
                <Image
                  className="asset-prewarm-img"
                  src={brushIconUrl}
                  mode="aspectFit"
                />
              ) : null}
              {cuminIconUrl ? (
                <Image
                  className="asset-prewarm-img"
                  src={cuminIconUrl}
                  mode="aspectFit"
                />
              ) : null}
              {plateIconUrl ? (
                <Image
                  className="asset-prewarm-img"
                  src={plateIconUrl}
                  mode="aspectFit"
                />
              ) : null}
            </View>
          </View>
        ) : result ? (
          isLargeLayout ? (
            <View className="result-stage is-large">
              <View className="result-portrait-wrap">
                <View
                  className={
                    result.customerMood === "angry"
                      ? "result-portrait-halo is-angry"
                      : "result-portrait-halo"
                  }
                />
                {customerImgUrl ? (
                  <Image
                    className="result-portrait-img"
                    src={customerImgUrl}
                    mode="aspectFit"
                  />
                ) : (
                  <View className="result-portrait-fallback" />
                )}
              </View>

              <View className="result-score-line">
                <Text className="result-score-num">{`${result.score}`}</Text>
                <Text className="result-score-unit">分</Text>
              </View>

              <View className="result-title-banner">
                <View className="result-title-line-left" />
                <Text className="result-title-text">{result.titleName}</Text>
                <View className="result-title-line-right" />
              </View>

              <Text className="result-quote">{result.quote}</Text>

              <View className="result-summary-list">
                {result.summaries.map((item, sIdx) => (
                  <View
                    key={item.id}
                    className={
                      sIdx === result.summaries.length - 1
                        ? "result-summary-row is-last"
                        : "result-summary-row"
                    }
                  >
                    <Text className="result-summary-name">{item.name}</Text>
                    <Text className={`result-summary-val is-${item.stage}`}>
                      {`${item.stageLabel} ${item.score}分`}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : (
            <View className="result-stage is-compact">
              <View className="result-compact-row">
                <View className="result-portrait-wrap is-compact">
                  <View
                    className={
                      result.customerMood === "angry"
                        ? "result-portrait-halo is-angry"
                        : "result-portrait-halo"
                    }
                  />
                  {customerImgUrl ? (
                    <Image
                      className="result-portrait-img"
                      src={customerImgUrl}
                      mode="aspectFit"
                    />
                  ) : (
                    <View className="result-portrait-fallback" />
                  )}
                </View>

                <View className="result-compact-info">
                  <View className="result-compact-top">
                    <Text className="result-score-num is-compact">
                      {`${result.score}`}
                    </Text>
                    <Text className="result-score-unit">分</Text>
                    <Text className="result-title-text is-compact">
                      {result.titleName}
                    </Text>
                  </View>
                  <Text className="result-quote is-compact">{result.quote}</Text>
                  <Text className="result-best-note">
                    {`本局最佳 ${cardSave.best}分 · 最高连击 ×${result.maxCombo}`}
                  </Text>
                </View>
              </View>
            </View>
          )
        ) : null}
      </View>

      {/* Footer Action Bar */}
      <View className="widget-footer">
        {phase === "idle" ? (
          <View className="footer-action-row">
            <View
              className={
                isCompact
                  ? "widget-primary-cta is-compact"
                  : "widget-primary-cta"
              }
              ariaLabel="点火开烤开始十秒挑战"
              onClick={startRound}
            >
              <Text className="widget-primary-cta-text">点火开烤</Text>
            </View>
          </View>
        ) : phase === "playing" ? (
          <View className="footer-action-row">
            <View
              className={
                isCompact ? "action-btn-wood is-compact" : "action-btn-wood"
              }
              ariaLabel="撒孜然"
              onClick={() => handleSeason("cumin")}
            >
              {cuminIconUrl ? (
                <Image
                  className={
                    isCompact ? "action-btn-icon is-compact" : "action-btn-icon"
                  }
                  src={cuminIconUrl}
                  mode="aspectFit"
                />
              ) : null}
              <Text className="action-btn-wood-text">撒孜然</Text>
            </View>

            <View
              className={
                isCompact ? "action-btn-wood is-compact" : "action-btn-wood"
              }
              ariaLabel="刷秘制酱"
              onClick={() => handleSeason("sauce")}
            >
              {brushIconUrl ? (
                <Image
                  className={
                    isCompact ? "action-btn-icon is-compact" : "action-btn-icon"
                  }
                  src={brushIconUrl}
                  mode="aspectFit"
                />
              ) : null}
              <Text className="action-btn-wood-text">刷秘制酱</Text>
            </View>

            <View
              className={
                isCompact
                  ? "widget-primary-cta is-compact"
                  : "widget-primary-cta"
              }
              ariaLabel="提前出炉结算火候"
              onClick={handleServeEarly}
            >
              {plateIconUrl ? (
                <Image
                  className={
                    isCompact ? "action-btn-icon is-compact" : "action-btn-icon"
                  }
                  src={plateIconUrl}
                  mode="aspectFit"
                />
              ) : null}
              <Text className="widget-primary-cta-text is-sm">提前出炉</Text>
            </View>
          </View>
        ) : (
          <View className="footer-action-row">
            <View
              className={
                isCompact ? "action-btn-wood is-compact" : "action-btn-wood"
              }
              ariaLabel="再来一轮重新烤串"
              onClick={startRound}
            >
              <Text className="action-btn-wood-text">再来一轮</Text>
            </View>

            <View
              className={
                isCompact
                  ? "widget-primary-cta is-compact"
                  : "widget-primary-cta"
              }
              ariaLabel="去摊位营业进入落地页"
              onClick={handleOpenLanding}
            >
              <Text className="widget-primary-cta-text is-sm">去摊位营业</Text>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}
