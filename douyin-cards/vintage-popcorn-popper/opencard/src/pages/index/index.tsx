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
import { IMAGE_ASSETS } from "@/assets/manifest";
import { PopcornAudioManager } from "@/game/audio";
import {
  CRANK_PRESSURE_STEP,
  CRANK_UNIFORMITY_STEP,
  DEFAULT_CARD_SAVE,
  INGREDIENT_LIST,
  INGREDIENT_MAP,
  SUGAR_BONUS_SCORE,
  SUGAR_MAX_PRESSURE,
  SUGAR_MIN_PRESSURE,
  TICK_MS,
  WARN_PRESSURE,
  calcPopResult,
  getPressureRate,
  loadCardSave,
  pickRandomIngredient,
  pressureToAngleDeg,
  round1,
  saveCardResult,
  type CardSave,
  type IngredientId,
  type RoundResult,
} from "@/game/popcorn-data";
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

const POP_PARTICLES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const SUGAR_SPARKS = [1, 2, 3, 4, 5, 6, 7, 8];
const SMOKE_PUFFS = [1, 2, 3, 4];

export default function IndexPage() {
  const taroRef = useRef<openCardTaro>();
  const pageRef = useRef<PageWithSetData | null>(
    (Taro.getCurrentInstance().page as PageWithSetData | null) ?? null,
  );
  const audioRef = useRef<PopcornAudioManager>(new PopcornAudioManager());
  const mountedRef = useRef(true);
  const bootstrappedRef = useRef(false);
  const loadDataRef = useRef<OpenCardLoadData>();
  const ttiSentRef = useRef(false);

  const [shown, setShown] = useState(false);
  const [bodyHeight, setBodyHeight] = useState(0);
  const [muted, setMuted] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [ingredientId, setIngredientId] = useState<IngredientId>(() =>
    pickRandomIngredient(),
  );
  const [pressure, setPressure] = useState(0);
  const [uniformity, setUniformity] = useState(22);
  const [crankCount, setCrankCount] = useState(0);
  const [sugarUsed, setSugarUsed] = useState(false);
  const [crankSeq, setCrankSeq] = useState(0);
  const [sugarSeq, setSugarSeq] = useState(0);
  const [floatText, setFloatText] = useState("");
  const [floatKind, setFloatKind] = useState<"crank" | "sugar" | "warn" | "boom" | "">("");
  const [floatSeq, setFloatSeq] = useState(0);
  const [burstKind, setBurstKind] = useState<"none" | "gold" | "smoke">("none");
  const [burstSeq, setBurstSeq] = useState(0);
  const [result, setResult] = useState<RoundResult | null>(null);
  const [cardSave, setCardSave] = useState<CardSave>(DEFAULT_CARD_SAVE);

  const phaseRef = useRef<Phase>("idle");
  const ingredientRef = useRef<IngredientId>(ingredientId);
  const pressureRef = useRef(0);
  const uniformityRef = useRef(22);
  const crankCountRef = useRef(0);
  const sugarUsedRef = useRef(false);
  const warnPlayedRef = useRef(false);
  const cardSaveRef = useRef<CardSave>(DEFAULT_CARD_SAVE);
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutsRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  phaseRef.current = phase;
  ingredientRef.current = ingredientId;
  cardSaveRef.current = cardSave;

  const clearScheduled = useCallback(() => {
    const list = timeoutsRef.current;
    for (let i = 0; i < list.length; i += 1) {
      clearTimeout(list[i]);
    }
    timeoutsRef.current = [];
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, delayMs: number) => {
    const id = setTimeout(() => {
      timeoutsRef.current = timeoutsRef.current.filter((item) => item !== id);
      if (mountedRef.current) {
        fn();
      }
    }, delayMs);
    timeoutsRef.current.push(id);
  }, []);

  const stopLoop = useCallback(() => {
    if (tickTimerRef.current !== null) {
      clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
  }, []);

  const showFloat = useCallback(
    (text: string, kind: "crank" | "sugar" | "warn" | "boom") => {
      setFloatText(text);
      setFloatKind(kind);
      setFloatSeq((s) => s + 1);
    },
    [],
  );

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
      // keep default compact layout if selector query fails
    }
  }, []);

  const bootstrapCardData = useCallback(async () => {
    const taro = taroRef.current;
    if (!taro) {
      return;
    }
    const loaded = loadCardSave(taro);
    if (mountedRef.current) {
      setCardSave(loaded);
    }
    try {
      await resolveCardData(taro, loadDataRef.current);
    } catch {
      // client-only card tolerates empty server response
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

  const tryBootstrap = useCallback(() => {
    if (bootstrappedRef.current || !taroRef.current) {
      return;
    }
    bootstrappedRef.current = true;
    void bootstrapCardData();
  }, [bootstrapCardData]);

  const finishRound = useCallback(
    (finalPressure: number) => {
      stopLoop();
      clearScheduled();
      const roundResult = calcPopResult({
        ingredientId: ingredientRef.current,
        pressure: finalPressure,
        uniformity: uniformityRef.current,
        crankCount: crankCountRef.current,
        sugarUsed: sugarUsedRef.current,
      });

      const nextSave = saveCardResult(
        taroRef.current,
        cardSaveRef.current,
        roundResult,
      );
      setCardSave(nextSave);
      setPressure(roundResult.pressure);
      pressureRef.current = roundResult.pressure;
      setBurstKind(roundResult.exploded || roundResult.titleId === "uneven" ? "smoke" : "gold");
      setBurstSeq((s) => s + 1);
      setResult(roundResult);
      setPhase("result");
      phaseRef.current = "result";

      audioRef.current.playClip(roundResult.sfx);
      if (roundResult.isLongVibrate) {
        audioRef.current.vibrateLong();
      } else {
        audioRef.current.vibrateShort();
      }
    },
    [clearScheduled, stopLoop],
  );

  const startLoop = useCallback(() => {
    stopLoop();
    tickTimerRef.current = setInterval(() => {
      if (!mountedRef.current || phaseRef.current !== "playing") {
        stopLoop();
        return;
      }
      const dtSec = TICK_MS / 1000;
      const ing = INGREDIENT_MAP[ingredientRef.current];
      const nextP = pressureRef.current + getPressureRate(ing, pressureRef.current) * dtSec;
      const nextU = Math.max(15, uniformityRef.current - 2.5 * dtSec);

      pressureRef.current = nextP;
      uniformityRef.current = nextU;
      setPressure(round1(nextP));
      setUniformity(Math.round(nextU));

      if (!warnPlayedRef.current && nextP >= WARN_PRESSURE && nextP < 100) {
        warnPlayedRef.current = true;
        showFloat("快捂耳！要响啦", "warn");
        audioRef.current.playClip("sfx_warn_voice");
      }

      if (nextP >= 100) {
        const overshoot = round1(Math.max(100.1, nextP));
        showFloat("轰隆！炸炉啦", "boom");
        finishRound(overshoot);
      }
    }, TICK_MS);
  }, [finishRound, showFloat, stopLoop]);

  const startRound = useCallback(
    (forcedIngredient?: IngredientId) => {
      stopLoop();
      clearScheduled();
      const targetIng = forcedIngredient ?? ingredientRef.current;
      ingredientRef.current = targetIng;
      pressureRef.current = 0;
      uniformityRef.current = 22;
      crankCountRef.current = 0;
      sugarUsedRef.current = false;
      warnPlayedRef.current = false;
      phaseRef.current = "playing";

      setIngredientId(targetIng);
      setPressure(0);
      setUniformity(22);
      setCrankCount(0);
      setSugarUsed(false);
      setCrankSeq(0);
      setSugarSeq(0);
      setFloatText("");
      setFloatKind("");
      setBurstKind("none");
      setResult(null);
      setPhase("playing");
      audioRef.current.stopAll();
      audioRef.current.playCrank();
      audioRef.current.vibrateShort();

      startLoop();
    },
    [clearScheduled, startLoop, stopLoop],
  );

  const handleReplayRandom = useCallback(() => {
    const nextIng = pickRandomIngredient(ingredientRef.current);
    startRound(nextIng);
  }, [startRound]);

  const handleSelectIngredient = useCallback((id: IngredientId) => {
    if (phaseRef.current === "playing") return;
    ingredientRef.current = id;
    setIngredientId(id);
  }, []);

  const handleCycleIngredient = useCallback(() => {
    if (phaseRef.current === "playing") return;
    const idx = INGREDIENT_LIST.findIndex((item) => item.id === ingredientRef.current);
    const next = INGREDIENT_LIST[(idx + 1) % INGREDIENT_LIST.length] ?? INGREDIENT_LIST[0];
    ingredientRef.current = next.id;
    setIngredientId(next.id);
  }, []);

  const handleCrank = useCallback(() => {
    if (phaseRef.current !== "playing") return;
    const nextP = pressureRef.current + CRANK_PRESSURE_STEP;
    const nextU = Math.min(100, uniformityRef.current + CRANK_UNIFORMITY_STEP);
    const nextCranks = crankCountRef.current + 1;

    pressureRef.current = nextP;
    uniformityRef.current = nextU;
    crankCountRef.current = nextCranks;

    setPressure(round1(nextP));
    setUniformity(Math.round(nextU));
    setCrankCount(nextCranks);
    setCrankSeq((s) => s + 1);
    audioRef.current.playCrank();
    audioRef.current.vibrateShort();

    if (!warnPlayedRef.current && nextP >= WARN_PRESSURE && nextP < 100) {
      warnPlayedRef.current = true;
      showFloat("快捂耳！要响啦", "warn");
      audioRef.current.playClip("sfx_warn_voice");
    } else if (nextP < 100) {
      showFloat(`猛摇 +${CRANK_PRESSURE_STEP}`, "crank");
    }

    if (nextP >= 100) {
      showFloat("轰隆！炸炉啦", "boom");
      finishRound(round1(nextP));
    }
  }, [finishRound, showFloat]);

  const handleAddSugar = useCallback(() => {
    if (phaseRef.current !== "playing") return;
    if (sugarUsedRef.current) {
      showFloat("本炉已撒过冰糖", "crank");
      return;
    }
    const p = pressureRef.current;
    if (p < SUGAR_MIN_PRESSURE || p > SUGAR_MAX_PRESSURE) {
      showFloat(`需气压 ${SUGAR_MIN_PRESSURE}–${SUGAR_MAX_PRESSURE}`, "warn");
      return;
    }
    sugarUsedRef.current = true;
    setSugarUsed(true);
    setSugarSeq((s) => s + 1);
    showFloat(`老冰糖 +${SUGAR_BONUS_SCORE}分`, "sugar");
    audioRef.current.playCrank();
    audioRef.current.vibrateShort();
  }, [showFloat]);

  const handleFirePop = useCallback(() => {
    if (phaseRef.current !== "playing") return;
    finishRound(round1(pressureRef.current));
  }, [finishRound]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      audioRef.current.setMuted(next);
      return next;
    });
  }, []);

  const handleOpenLanding = useCallback(() => {
    const taro = taroRef.current;
    if (!taro) return;
    let path = "pages/index/index?from=card";
    if (phase === "result" && result) {
      path = `pages/index/index?from=card&score=${encodeURIComponent(
        String(result.score),
      )}&title=${encodeURIComponent(result.titleId)}&pressure=${encodeURIComponent(
        result.pressure.toFixed(1),
      )}&ingredient=${encodeURIComponent(result.ingredientId)}`;
    }
    void navigateToMiniProgram(taro, { path });
  }, [phase, result]);

  useLoad((...args: unknown[]) => {
    const query = args[0] as Record<string, unknown> | undefined;
    const data = args[1] as OpenCardLoadData | undefined;
    loadDataRef.current = extractOpenCardLoadData(query, data);
    tryBootstrap();
  });

  useCardTaro((taro) => {
    taroRef.current = taro;
    audioRef.current.bindTaro(taro);
    tryBootstrap();
    Taro.nextTick(() => {
      measureBodyHeight();
    });
  });

  useReady(() => {
    measureBodyHeight();
  });

  useDidShow(() => {
    setShown(true);
    measureBodyHeight();
    if (phaseRef.current === "playing" && tickTimerRef.current === null) {
      startLoop();
    }
  });

  useDidHide(() => {
    setShown(false);
    stopLoop();
    audioRef.current.stopAll();
  });

  useUnload(() => {
    mountedRef.current = false;
    pageRef.current = null;
    stopLoop();
    clearScheduled();
    audioRef.current.destroy();
  });

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      mountedRef.current = false;
      stopLoop();
      clearScheduled();
      audio.destroy();
    };
  }, [clearScheduled, stopLoop]);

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
      // telemetry error never blocks gameplay
    }
  }, [shown, bodyHeight]);

  const isLargeLayout = bodyHeight >= 260;
  const isCompact = !isLargeLayout;
  const ing = INGREDIENT_MAP[ingredientId];
  const needleDeg = pressureToAngleDeg(pressure);
  const inSugarWindow =
    phase === "playing" &&
    !sugarUsed &&
    pressure >= SUGAR_MIN_PRESSURE &&
    pressure <= SUGAR_MAX_PRESSURE;
  const isDanger = phase === "playing" && pressure >= WARN_PRESSURE;
  const isGodZone = phase === "playing" && pressure >= ing.godMin && pressure < 100;
  const isGoldenZone =
    phase === "playing" && pressure >= ing.goldenMin && pressure < ing.godMin;

  const pressureZoneClass = isDanger
    ? "is-danger"
    : isGodZone
      ? "is-god"
      : isGoldenZone
        ? "is-golden"
        : "";

  const statusText =
    phase === "result"
      ? "本炉出锅结算"
      : isDanger
        ? "快捂耳！要响啦"
        : isGoldenZone
          ? "黄金区！可冲99"
          : phase === "playing"
            ? `${ing.hint}`
            : cardSave.bestScore > 0
              ? `最佳 ${cardSave.bestScore}分 · ${cardSave.bestPressure.toFixed(1)}`
              : "99极限气压挑战";

  const popperSrc = IMAGE_ASSETS["popper-stage"];
  const dialSrc = IMAGE_ASSETS["gauge-dial"];
  const crankIcon = IMAGE_ASSETS["icon-crank"];
  const sugarIcon = IMAGE_ASSETS["icon-sugar"];
  const basketSrc = result ? IMAGE_ASSETS[result.basketAsset] : IMAGE_ASSETS[ing.basketAsset];
  const charSrc = result ? IMAGE_ASSETS[result.neighborAsset] : "";

  const needleWrapStyle = {
    transform: `rotate(${needleDeg.toFixed(1)}deg)`,
  };
  const uniformityFillStyle = {
    width: `${Math.min(100, Math.max(0, uniformity))}%`,
  };
  const popperShakeClass =
    crankSeq > 0
      ? crankSeq % 2 === 1
        ? "popper-shake-a"
        : "popper-shake-b"
      : isDanger
        ? "popper-tremor-hard"
        : phase === "playing"
          ? "popper-tremor-soft"
          : "popper-idle-bob";

  const pressureHeadline = result
    ? result.exploded
      ? `本局定格气压：${result.pressure.toFixed(1)}（已爆炉超压 +${result.deltaFromBoom.toFixed(1)}）`
      : `本局定格气压：${result.pressure.toFixed(1)}（距炸炉仅差 ${result.deltaFromBoom.toFixed(1)}）`
    : "";

  return (
    <View className="widget-root">
      {/* Header HUD (no duplicated host title) */}
      <View className="widget-header">
        <View
          className={phase === "playing" ? "hud-ing-pill is-locked" : "hud-ing-pill"}
          ariaLabel="切换爆米花原料"
          onClick={handleCycleIngredient}
        >
          <View
            className="hud-ing-dot"
            style={{ backgroundColor: ing.accentColor }}
          />
          <Text className="hud-ing-text">{ing.name}</Text>
          {ing.bonusScore > 0 ? (
            <Text className="hud-ing-bonus">{`+${ing.bonusScore}`}</Text>
          ) : null}
        </View>

        <View className="hud-center">
          <Text
            className={
              isDanger ? "hud-status-text is-danger" : "hud-status-text"
            }
          >
            {statusText}
          </Text>
        </View>

        <View className="hud-right-group">
          <View
            className={muted ? "hud-mute-pill is-muted" : "hud-mute-pill"}
            ariaLabel={muted ? "开启音效" : "静音"}
            onClick={handleToggleMute}
          >
            <View className="speaker-icon">
              <View className="speaker-body" />
              <View className="speaker-cone" />
              {muted ? (
                <View className="speaker-slash" />
              ) : (
                <View className="speaker-wave" />
              )}
            </View>
          </View>

          {phase !== "result" ? (
            <View
              className="hud-landing-btn"
              ariaLabel="去小卖部经营"
              onClick={handleOpenLanding}
            >
              <Text className="hud-landing-text">去小卖部 ›</Text>
            </View>
          ) : (
            <Text className="hud-best-text">{`最佳 ${cardSave.bestScore}分`}</Text>
          )}
        </View>
      </View>

      {/* Main Body (Single Actual FMP Anchor) */}
      <View
        className="widget-body"
        __lynx_timing_flag="__lynx_timing_actual_fmp"
      >
        {phase !== "result" ? (
          <View className="stage-body-wrap">
            <View className={isCompact ? "popper-stage-compact" : "popper-stage"}>
              {/* Left: Cast-Iron Popper Over Glowing Coal Stove */}
              <View className="stove-col">
                <View
                  className={[
                    "coal-aura",
                    phase === "playing" ? "is-playing" : "",
                    isDanger ? "is-danger" : "",
                    isCompact ? "is-compact" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                />

                {floatSeq > 0 && floatText ? (
                  <View key={`fl-${floatSeq}`} className="stage-float-wrap">
                    <Text
                      className={`stage-float-text is-${floatKind || "crank"}`}
                    >
                      {floatText}
                    </Text>
                  </View>
                ) : null}

                {sugarSeq > 0 ? (
                  <View key={`sg-${sugarSeq}`} className="sugar-burst-layer">
                    {SUGAR_SPARKS.map((num) => (
                      <View
                        key={num}
                        className={`sugar-spark sugar-sp-${num}`}
                      />
                    ))}
                  </View>
                ) : null}

                <View
                  className="popper-img-wrap"
                  ariaLabel="点击摇炉受热"
                  onClick={() => {
                    if (phase === "idle") {
                      startRound();
                    } else {
                      handleCrank();
                    }
                  }}
                >
                  <View
                    className={`popper-motion-box ${popperShakeClass}`}
                  >
                    {popperSrc ? (
                      <Image
                        className="popper-img"
                        src={popperSrc}
                        mode="aspectFit"
                      />
                    ) : (
                      <View className="popper-fallback" />
                    )}
                  </View>
                </View>
              </View>

              {/* Right: Clean Brass Pressure Dial + Pure-CSS Rotating Red Needle */}
              <View className="gauge-col">
                <View
                  className={
                    isCompact ? "gauge-dial-box is-compact" : "gauge-dial-box"
                  }
                >
                  <View
                    className={[
                      "gauge-glow-ring",
                      isDanger ? "is-danger" : isGodZone ? "is-god" : isGoldenZone ? "is-golden" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  />
                  {dialSrc ? (
                    <Image
                      className="gauge-dial-img"
                      src={dialSrc}
                      mode="aspectFit"
                    />
                  ) : (
                    <View className="gauge-dial-fallback" />
                  )}

                  <View className="gauge-needle-pivot" style={needleWrapStyle}>
                    <View className="gauge-needle-blade" />
                    <View className="gauge-needle-tail" />
                  </View>
                  <View className="gauge-cap-rivet" />
                </View>

                <View className="gauge-readout-block">
                  <Text
                    className={`gauge-pressure-num ${pressureZoneClass}`}
                  >
                    {pressure.toFixed(1)}
                  </Text>
                  <Text className="gauge-pressure-unit">气压</Text>
                </View>

                <View className="gauge-zone-strip">
                  <Text className="gauge-zone-gold">{`黄${ing.goldenMin.toFixed(0)}-${Math.floor(ing.goldenMax)}`}</Text>
                  <Text className="gauge-zone-god">{`神${ing.godMin.toFixed(0)}-99.9`}</Text>
                </View>

                {phase === "playing" && !sugarUsed && inSugarWindow ? (
                  <View className="sugar-ready-tag">
                    <Text className="sugar-ready-text">冰糖窗口已开</Text>
                  </View>
                ) : null}
              </View>
            </View>

            {/* Full-width Bottom Strip: Ingredient Picker (idle) or Uniformity Meter (playing) */}
            {phase === "idle" ? (
              <View className={isCompact ? "ing-picker-compact" : "ing-picker"}>
                {INGREDIENT_LIST.map((item) => {
                  const active = item.id === ingredientId;
                  return (
                    <View
                      key={item.id}
                      className={active ? "ing-chip is-active" : "ing-chip"}
                      ariaLabel={`选择${item.name}`}
                      onClick={() => handleSelectIngredient(item.id)}
                    >
                      <Text
                        className={
                          active ? "ing-chip-text is-active" : "ing-chip-text"
                        }
                      >
                        {isCompact ? item.name : `${item.name} · ${item.shortTag}`}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ) : (
              <View className="uniformity-wrap">
                <View className="uniformity-label-row">
                  <Text className="uniformity-label">{`受热均匀 ${uniformity}%`}</Text>
                  <Text className="uniformity-cranks">{`摇炉 ${crankCount}次 · 满3次免黑锅`}</Text>
                </View>
                <View className="uniformity-track">
                  <View
                    className={
                      uniformity < 45
                        ? "uniformity-fill is-low"
                        : "uniformity-fill"
                    }
                    style={uniformityFillStyle}
                  />
                </View>
              </View>
            )}
          </View>
        ) : result ? (
          <View
            className={
              isCompact ? "result-stage is-compact" : "result-stage is-large"
            }
          >
            {/* Particle burst (gold popcorn or charcoal smoke) */}
            {burstSeq > 0 && burstKind === "gold" ? (
              <View key={`bg-${burstSeq}`} className="result-burst-layer">
                {POP_PARTICLES.map((num) => (
                  <View key={num} className={`pop-dot pop-d-${num}`} />
                ))}
              </View>
            ) : null}
            {burstSeq > 0 && burstKind === "smoke" ? (
              <View key={`bs-${burstSeq}`} className="result-burst-layer">
                {SMOKE_PUFFS.map((num) => (
                  <View key={num} className={`boom-puff boom-p-${num}`} />
                ))}
              </View>
            ) : null}

            {isLargeLayout ? (
              <View className="result-large-inner">
                <View className="result-hero-pair">
                  <View className="result-basket-wrap">
                    <View
                      className={
                        result.exploded || result.mood === "shocked"
                          ? "result-halo is-boom"
                          : "result-halo"
                      }
                    />
                    {basketSrc ? (
                      <Image
                        className="result-basket-img"
                        src={basketSrc}
                        mode="aspectFit"
                      />
                    ) : (
                      <View className="result-fallback-box" />
                    )}
                  </View>

                  <View
                    className={
                      result.exploded || result.mood === "shocked"
                        ? "result-char-badge is-boom"
                        : "result-char-badge"
                    }
                  >
                    {charSrc ? (
                      <Image
                        className="result-char-img"
                        src={charSrc}
                        mode="aspectFit"
                      />
                    ) : (
                      <View className="result-char-fallback" />
                    )}
                    <View className="result-char-fade" />
                  </View>
                </View>

                <View
                  className={
                    result.exploded
                      ? "result-pressure-banner is-boom"
                      : "result-pressure-banner"
                  }
                >
                  <Text className="result-pressure-text">{pressureHeadline}</Text>
                </View>

                <View className="result-title-banner">
                  <View className="result-title-line-l" />
                  <Text className="result-title-text">{result.titleName}</Text>
                  <View className="result-title-line-r" />
                </View>

                <View className="result-meta-row">
                  <Text className="result-score-pill">{`${result.score}分`}</Text>
                  <Text className="result-meta-text">{`${result.ingredientName} · 摇${result.crankCount}次 · 均匀${result.uniformity}%`}</Text>
                  {result.sugarUsed ? (
                    <Text className="result-sugar-pill">冰糖+8</Text>
                  ) : null}
                </View>

                <Text className="result-quote">{result.quote}</Text>
              </View>
            ) : (
              <View className="result-compact-inner">
                <View className="result-compact-visual">
                  {basketSrc ? (
                    <Image
                      className="result-basket-img"
                      src={basketSrc}
                      mode="aspectFit"
                    />
                  ) : (
                    <View className="result-fallback-box" />
                  )}
                  <View className="result-char-badge is-compact">
                    {charSrc ? (
                      <Image
                        className="result-char-img"
                        src={charSrc}
                        mode="aspectFit"
                      />
                    ) : (
                      <View className="result-char-fallback" />
                    )}
                  </View>
                </View>

                <View className="result-compact-info">
                  <View className="result-compact-head">
                    <Text className="result-score-num-sm">{`${result.score}分`}</Text>
                    <Text className="result-title-text is-compact">
                      {result.titleName}
                    </Text>
                  </View>
                  <View
                    className={
                      result.exploded
                        ? "result-pressure-banner-compact is-boom"
                        : "result-pressure-banner-compact"
                    }
                  >
                    <Text className="result-pressure-text is-compact">
                      {pressureHeadline}
                    </Text>
                  </View>
                  <Text className="result-quote is-compact">{result.quote}</Text>
                </View>
              </View>
            )}
          </View>
        ) : null}
      </View>

      {/* Footer 3-button Action Bar */}
      <View className="widget-footer">
        {phase === "idle" ? (
          <View className="footer-row">
            <View
              className={isCompact ? "btn-pop-cta is-compact" : "btn-pop-cta"}
              ariaLabel="点火开摇开始爆米花挑战"
              onClick={() => startRound()}
            >
              <Text className="btn-pop-cta-text">{`点火开摇 · ${ing.name}`}</Text>
            </View>
          </View>
        ) : phase === "playing" ? (
          <View className="footer-row">
            <View
              className={isCompact ? "btn-iron is-compact" : "btn-iron"}
              ariaLabel="猛摇受热提升气压和均匀度"
              onClick={handleCrank}
            >
              {crankIcon ? (
                <Image
                  className={isCompact ? "btn-icon is-compact" : "btn-icon"}
                  src={crankIcon}
                  mode="aspectFit"
                />
              ) : null}
              <Text className="btn-iron-text">猛摇受热</Text>
            </View>

            <View
              className={[
                "btn-iron",
                isCompact ? "is-compact" : "",
                inSugarWindow ? "is-sugar-ready" : "",
                sugarUsed ? "is-used" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              ariaLabel="撒老冰糖"
              onClick={handleAddSugar}
            >
              {sugarIcon ? (
                <Image
                  className={isCompact ? "btn-icon is-compact" : "btn-icon"}
                  src={sugarIcon}
                  mode="aspectFit"
                />
              ) : null}
              <Text
                className={
                  inSugarWindow
                    ? "btn-iron-text is-gold"
                    : "btn-iron-text"
                }
              >
                {sugarUsed ? "已撒冰糖" : "撒老冰糖"}
              </Text>
            </View>

            <View
              className={[
                "btn-pop-cta",
                isCompact ? "is-compact" : "",
                isDanger ? "is-urgent" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              ariaLabel="捂耳开炮"
              onClick={handleFirePop}
            >
              <Text className="btn-pop-cta-text is-sm">捂耳开炮！</Text>
            </View>
          </View>
        ) : (
          <View className="footer-row">
            <View
              className={isCompact ? "btn-iron is-compact" : "btn-iron"}
              ariaLabel="再来一炉"
              onClick={handleReplayRandom}
            >
              <Text className="btn-iron-text">再来一炉</Text>
            </View>

            <View
              className={isCompact ? "btn-pop-cta is-compact" : "btn-pop-cta"}
              ariaLabel="去小卖部经营"
              onClick={handleOpenLanding}
            >
              <Text className="btn-pop-cta-text is-sm">去小卖部经营</Text>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}
