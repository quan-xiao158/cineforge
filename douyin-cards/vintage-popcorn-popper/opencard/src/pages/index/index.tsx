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
  COAL_ADD_STEP,
  CRANK_UNIFORMITY_STEP,
  DEFAULT_CARD_SAVE,
  FIRE_DECAY_PER_SEC,
  INGREDIENT_LIST,
  INGREDIENT_MAP,
  INITIAL_FIRE_LEVEL,
  LOOP_TICK_MS,
  ROUND_DURATION_MS,
  SCORCH_FIRE_THRESHOLD,
  SCORCH_IDLE_MS,
  SPIN_DAMPING_K,
  SPIN_IMPULSE_DEG_PER_SEC,
  SPIN_MAX_DEG_PER_SEC,
  WARN_PRESSURE,
  WARN_TIME_MS,
  angleToFrameIndex,
  calcPopResult,
  getFireLabel,
  getFirePressureTag,
  getFireTier,
  getPressureRate,
  getUniformityDecayPerSec,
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
const COAL_SPARKS = [1, 2, 3, 4, 5, 6];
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
  const [timeLeftMs, setTimeLeftMs] = useState(ROUND_DURATION_MS);
  const [pressure, setPressure] = useState(0);
  const [fireLevel, setFireLevel] = useState(INITIAL_FIRE_LEVEL);
  const [uniformity, setUniformity] = useState(50);
  const [crankCount, setCrankCount] = useState(0);
  const [spinFrame, setSpinFrame] = useState(0);
  const [isScorching, setIsScorching] = useState(false);
  const [coalFlareSeq, setCoalFlareSeq] = useState(0);
  const [floatText, setFloatText] = useState("");
  const [floatKind, setFloatKind] = useState<"crank" | "coal" | "warn" | "boom" | "">("");
  const [floatSeq, setFloatSeq] = useState(0);
  const [burstKind, setBurstKind] = useState<"none" | "gold" | "smoke">("none");
  const [burstSeq, setBurstSeq] = useState(0);
  const [result, setResult] = useState<RoundResult | null>(null);
  const [cardSave, setCardSave] = useState<CardSave>(DEFAULT_CARD_SAVE);

  const phaseRef = useRef<Phase>("idle");
  const ingredientRef = useRef<IngredientId>(ingredientId);
  const timeLeftMsRef = useRef(ROUND_DURATION_MS);
  const pressureRef = useRef(0);
  const fireLevelRef = useRef(INITIAL_FIRE_LEVEL);
  const uniformityRef = useRef(50);
  const crankCountRef = useRef(0);
  const coalCountRef = useRef(0);
  const sinceCrankMsRef = useRef(0);
  const scorchingRef = useRef(false);
  const spinAngleRef = useRef(0);
  const spinVelocityRef = useRef(0);
  const spinFrameRef = useRef(0);
  const hudSyncTickRef = useRef(0);
  const warnPlayedRef = useRef(false);
  const scorchVoicePlayedRef = useRef(false);
  const resultOpenedAtRef = useRef(0);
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
    (text: string, kind: "crank" | "coal" | "warn" | "boom") => {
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
        coalCount: coalCountRef.current,
      });

      const nextSave = saveCardResult(
        taroRef.current,
        cardSaveRef.current,
        roundResult,
      );
      setCardSave(nextSave);
      setPressure(roundResult.pressure);
      pressureRef.current = roundResult.pressure;
      scorchingRef.current = false;
      setIsScorching(false);
      setBurstKind(
        roundResult.exploded || roundResult.titleId === "uneven" ? "smoke" : "gold",
      );
      setBurstSeq((s) => s + 1);
      setResult(roundResult);
      resultOpenedAtRef.current = Date.now();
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
      const dtSec = LOOP_TICK_MS / 1000;

      // 1. Smooth 3D crank rotation physics (~30fps)
      if (spinVelocityRef.current > 2) {
        spinAngleRef.current = (spinAngleRef.current + spinVelocityRef.current * dtSec) % 360;
        spinVelocityRef.current *= Math.exp(-SPIN_DAMPING_K * dtSec);
        if (spinVelocityRef.current < 4) {
          spinVelocityRef.current = 0;
        }
        const nextFrame = angleToFrameIndex(spinAngleRef.current);
        if (nextFrame !== spinFrameRef.current) {
          spinFrameRef.current = nextFrame;
          setSpinFrame(nextFrame);
        }
      }

      // 2. Countdown, natural coal decay, pressure climb & uniformity decay
      const nextTime = Math.max(0, timeLeftMsRef.current - LOOP_TICK_MS);
      timeLeftMsRef.current = nextTime;

      const nextFire = Math.max(0, fireLevelRef.current - FIRE_DECAY_PER_SEC * dtSec);
      fireLevelRef.current = nextFire;

      const ing = INGREDIENT_MAP[ingredientRef.current];
      const rate = getPressureRate(ing, nextFire, pressureRef.current);
      const nextP = Math.max(0, pressureRef.current + rate * dtSec);
      pressureRef.current = nextP;

      const uDecay = getUniformityDecayPerSec(nextFire);
      const nextU = Math.max(0, uniformityRef.current - uDecay * dtSec);
      uniformityRef.current = nextU;

      sinceCrankMsRef.current += LOOP_TICK_MS;
      const nowScorching =
        nextFire >= SCORCH_FIRE_THRESHOLD && sinceCrankMsRef.current > SCORCH_IDLE_MS;
      if (nowScorching !== scorchingRef.current) {
        scorchingRef.current = nowScorching;
        setIsScorching(nowScorching);
      }
      if (
        nowScorching &&
        !scorchVoicePlayedRef.current &&
        nextTime > WARN_TIME_MS &&
        nextP < WARN_PRESSURE
      ) {
        scorchVoicePlayedRef.current = true;
        audioRef.current.playClip("sfx_scorch_voice");
      }

      // 3. Urgent voice warning once when <= 2.8s or >= 88 pressure
      if (
        !warnPlayedRef.current &&
        nextP < 100 &&
        (nextTime <= WARN_TIME_MS || nextP >= WARN_PRESSURE)
      ) {
        warnPlayedRef.current = true;
        showFloat("快捂耳！要响啦！", "warn");
        audioRef.current.playClip("sfx_warn_voice");
      }

      // 4. Mid-round explosion >= 100.0
      if (nextP >= 100) {
        const overshoot = round1(Math.max(100.1, nextP));
        showFloat("轰隆！提前崩飞！", "boom");
        finishRound(overshoot);
        return;
      }

      // 5. Countdown hits 0.0s -> automatic 「嘭！」 settlement
      if (nextTime <= 0) {
        setTimeLeftMs(0);
        showFloat("嘭！到点开炉！", "crank");
        finishRound(round1(nextP));
        return;
      }

      // Sync numeric HUD every 2 ticks (~66ms) to stay lean & smooth
      hudSyncTickRef.current += 1;
      if (hudSyncTickRef.current % 2 === 0) {
        setTimeLeftMs(nextTime);
        setFireLevel(Math.round(nextFire));
        setPressure(round1(nextP));
        setUniformity(Math.round(nextU));
      }
    }, LOOP_TICK_MS);
  }, [finishRound, showFloat, stopLoop]);

  const applyCrankImpulse = useCallback(() => {
    const nextU = Math.min(100, uniformityRef.current + CRANK_UNIFORMITY_STEP);
    const nextCranks = crankCountRef.current + 1;

    uniformityRef.current = nextU;
    crankCountRef.current = nextCranks;
    sinceCrankMsRef.current = 0;
    if (scorchingRef.current) {
      scorchingRef.current = false;
      setIsScorching(false);
    }

    spinVelocityRef.current = Math.min(
      SPIN_MAX_DEG_PER_SEC,
      spinVelocityRef.current + SPIN_IMPULSE_DEG_PER_SEC,
    );
    // Advance immediately by 1 step on tap so even an instant snapshot sees crank angle shift!
    spinAngleRef.current = (spinAngleRef.current + 22.5) % 360;
    const immediateFrame = angleToFrameIndex(spinAngleRef.current);
    if (immediateFrame !== spinFrameRef.current) {
      spinFrameRef.current = immediateFrame;
      setSpinFrame(immediateFrame);
    }

    setUniformity(Math.round(nextU));
    setCrankCount(nextCranks);
    audioRef.current.playCrank();
    audioRef.current.vibrateShort();

    showFloat(`猛摇 360° · 均匀+${CRANK_UNIFORMITY_STEP}%`, "crank");
  }, [showFloat]);

  const startRound = useCallback(
    (forcedIngredient?: IngredientId, withOpeningSpin = false) => {
      stopLoop();
      clearScheduled();
      const targetIng = forcedIngredient ?? ingredientRef.current;
      ingredientRef.current = targetIng;
      timeLeftMsRef.current = ROUND_DURATION_MS;
      pressureRef.current = 0;
      fireLevelRef.current = INITIAL_FIRE_LEVEL;
      uniformityRef.current = 50;
      crankCountRef.current = 0;
      coalCountRef.current = 0;
      sinceCrankMsRef.current = 0;
      scorchingRef.current = false;
      spinAngleRef.current = 0;
      spinVelocityRef.current = withOpeningSpin ? SPIN_IMPULSE_DEG_PER_SEC : 180;
      spinFrameRef.current = withOpeningSpin ? 1 : 0;
      hudSyncTickRef.current = 0;
      warnPlayedRef.current = false;
      scorchVoicePlayedRef.current = false;
      phaseRef.current = "playing";

      setIngredientId(targetIng);
      setTimeLeftMs(ROUND_DURATION_MS);
      setPressure(0);
      setFireLevel(INITIAL_FIRE_LEVEL);
      setUniformity(50);
      setCrankCount(0);
      setSpinFrame(spinFrameRef.current);
      setIsScorching(false);
      setCoalFlareSeq(0);
      setFloatText("");
      setFloatKind("");
      setBurstKind("none");
      setResult(null);
      setPhase("playing");
      audioRef.current.stopAll();
      audioRef.current.playCrank();
      audioRef.current.vibrateShort();

      if (withOpeningSpin) {
        crankCountRef.current = 1;
        setCrankCount(1);
        showFloat("开摇！盯紧10秒倒计时", "crank");
      }

      startLoop();
    },
    [clearScheduled, showFloat, startLoop, stopLoop],
  );

  const handleCloseResult = useCallback(() => {
    if (Date.now() - resultOpenedAtRef.current < 350) return;
    audioRef.current.stopAll();
    const nextIng = pickRandomIngredient(ingredientRef.current);
    ingredientRef.current = nextIng;
    timeLeftMsRef.current = ROUND_DURATION_MS;
    pressureRef.current = 0;
    fireLevelRef.current = INITIAL_FIRE_LEVEL;
    uniformityRef.current = 50;
    crankCountRef.current = 0;
    coalCountRef.current = 0;
    sinceCrankMsRef.current = 0;
    scorchingRef.current = false;
    spinAngleRef.current = 0;
    spinVelocityRef.current = 0;
    spinFrameRef.current = 0;
    warnPlayedRef.current = false;
    scorchVoicePlayedRef.current = false;
    phaseRef.current = "idle";

    setIngredientId(nextIng);
    setTimeLeftMs(ROUND_DURATION_MS);
    setPressure(0);
    setFireLevel(INITIAL_FIRE_LEVEL);
    setUniformity(50);
    setCrankCount(0);
    setSpinFrame(0);
    setIsScorching(false);
    setCoalFlareSeq(0);
    setFloatText("");
    setFloatKind("");
    setBurstKind("none");
    setResult(null);
    setPhase("idle");
  }, []);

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
    if (phaseRef.current === "idle") {
      startRound(undefined, true);
      return;
    }
    if (phaseRef.current !== "playing") return;
    applyCrankImpulse();
  }, [applyCrankImpulse, startRound]);

  const handleAddCoal = useCallback(() => {
    if (phaseRef.current !== "playing") return;
    const nextFire = Math.min(100, fireLevelRef.current + COAL_ADD_STEP);
    fireLevelRef.current = nextFire;
    coalCountRef.current += 1;
    setFireLevel(Math.round(nextFire));
    setCoalFlareSeq((s) => s + 1);
    audioRef.current.playCoal();
    audioRef.current.vibrateShort();
    const coalMsg =
      nextFire > 68
        ? `添炭 +${COAL_ADD_STEP} · 烈火飙压`
        : nextFire >= 30
          ? `添炭 +${COAL_ADD_STEP} · 旺火升压`
          : `添炭 +${COAL_ADD_STEP} · 升火回温`;
    showFloat(coalMsg, "coal");
  }, [showFloat]);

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
  const fireTier = getFireTier(fireLevel);
  const fireLabel = getFireLabel(fireLevel);
  const firePressureTag = getFirePressureTag(fireLevel);
  const pressureArrow =
    phase !== "playing"
      ? ""
      : fireLevel > 68
        ? "↑↑"
        : fireLevel >= 30
          ? "↑"
          : pressure > 0
            ? "↓"
            : "";
  const isCooling = phase === "playing" && fireLevel < 30 && pressure > 0;
  const isFinalCountdown = phase === "playing" && timeLeftMs <= 3000;
  const isDanger = phase === "playing" && (pressure >= WARN_PRESSURE || isFinalCountdown);
  const isGodZone = phase === "playing" && pressure >= ing.godMin && pressure < 100;
  const isGoldenZone =
    phase === "playing" && pressure >= ing.goldenMin && pressure < ing.godMin;

  const pressureZoneClass =
    pressure >= WARN_PRESSURE
      ? "is-danger"
      : isGodZone
        ? "is-god"
        : isGoldenZone
          ? "is-golden"
          : "";

  const timerText = `${(timeLeftMs / 1000).toFixed(1)}s`;
  const spinSheetSrc = IMAGE_ASSETS["popper-spin-sheet"];
  const fallbackStoveSrc = IMAGE_ASSETS["popper-stage"];
  const dialSrc = IMAGE_ASSETS["gauge-dial"];
  const crankIcon = IMAGE_ASSETS["icon-crank"];
  const basketSrc = result ? IMAGE_ASSETS[result.basketAsset] : IMAGE_ASSETS[ing.basketAsset];
  const charSrc = result ? IMAGE_ASSETS[result.neighborAsset] : "";

  const needleWrapStyle = {
    transform: `rotate(${needleDeg.toFixed(1)}deg)`,
  };
  const fireFillStyle = {
    width: `${Math.min(100, Math.max(0, fireLevel))}%`,
  };
  const uniformityFillStyle = {
    width: `${Math.min(100, Math.max(0, uniformity))}%`,
  };
  const spriteBgStyle = spinSheetSrc
    ? { backgroundImage: `url(${spinSheetSrc})` }
    : undefined;

  return (
    <View className="widget-root">
      {/* Header HUD: Ingredient | 10.0s Countdown | Mute + Single Landing Entry */}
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
          {phase === "result" ? (
            <Text className="hud-status-text">
              {cardSave.bestScore > 0 ? `本炉结算 · 最佳${cardSave.bestScore}分` : "本炉出锅结算"}
            </Text>
          ) : (
            <View className="hud-timer-box">
              <Text
                className={
                  isFinalCountdown ? "hud-timer-num is-urgent" : "hud-timer-num"
                }
              >
                {timerText}
              </Text>
              {isFinalCountdown ? (
                <Text className="hud-warn-tag">快捂耳！</Text>
              ) : phase === "idle" && cardSave.bestScore > 0 ? (
                <Text className="hud-sub-best">{`最佳${cardSave.bestScore}分`}</Text>
              ) : null}
            </View>
          )}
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

          <View
            className="hud-landing-btn"
            ariaLabel="去小卖部经营"
            onClick={handleOpenLanding}
          >
            <Text className="hud-landing-text">去小卖部 ›</Text>
          </View>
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
              {/* Left: Interactive 16-Frame 3D Rotating Stove + Dynamic Coal Aura + Live Scorch */}
              <View className="stove-col">
                <View
                  className={[
                    "coal-aura",
                    `is-fire-${fireTier}`,
                    isScorching ? "is-scorch" : "",
                    isCompact ? "is-compact" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                />

                {coalFlareSeq > 0 ? (
                  <View key={`cf-${coalFlareSeq}`} className="coal-sparks-layer">
                    {COAL_SPARKS.map((num) => (
                      <View
                        key={num}
                        className={`coal-spark coal-sp-${num}`}
                      />
                    ))}
                  </View>
                ) : null}

                {isScorching ? (
                  <View className="scorch-smoke-layer">
                    <View className="scorch-wisp scorch-w-1" />
                    <View className="scorch-wisp scorch-w-2" />
                    <View className="scorch-wisp scorch-w-3" />
                  </View>
                ) : null}

                {isScorching ? (
                  <View className="scorch-warn-wrap">
                    <View className="scorch-warn-pill">
                      <Text className="scorch-warn-text">锅底要焦！快摇炉！</Text>
                    </View>
                  </View>
                ) : floatSeq > 0 && floatText ? (
                  <View key={`fl-${floatSeq}`} className="stage-float-wrap">
                    <Text
                      className={`stage-float-text is-${floatKind || "crank"}`}
                    >
                      {floatText}
                    </Text>
                  </View>
                ) : null}

                <View
                  className="popper-tap-zone"
                  ariaLabel="点击炉子猛摇转圈"
                  onClick={handleCrank}
                >
                  {spinSheetSrc ? (
                    <View
                      className={[
                        isCompact ? "popper-sprite-compact" : "popper-sprite",
                        `spin-f${spinFrame}`,
                      ].join(" ")}
                      style={spriteBgStyle}
                    />
                  ) : fallbackStoveSrc ? (
                    <Image
                      className="popper-img"
                      src={fallbackStoveSrc}
                      mode="aspectFit"
                    />
                  ) : (
                    <View className="popper-fallback" />
                  )}
                </View>

                {phase === "idle" && isLargeLayout ? (
                  <Text className="stove-idle-hint">点炉子或按钮开摇 · 10秒自动开炮</Text>
                ) : null}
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
                      isDanger
                        ? "is-danger"
                        : isGodZone
                          ? "is-god"
                          : isGoldenZone
                            ? "is-golden"
                            : "",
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
                  <Text className={`gauge-pressure-num ${pressureZoneClass}`}>
                    {pressure.toFixed(1)}
                  </Text>
                  {pressureArrow ? (
                    <Text
                      className={
                        isCooling
                          ? "gauge-pressure-arrow is-cool"
                          : fireTier === "high"
                            ? "gauge-pressure-arrow is-high"
                            : "gauge-pressure-arrow is-mid"
                      }
                    >
                      {pressureArrow}
                    </Text>
                  ) : null}
                  <Text className="gauge-pressure-unit">气压</Text>
                </View>

                <View className="gauge-zone-strip">
                  <Text className="gauge-zone-gold">{`黄${ing.goldenMin.toFixed(0)}-${Math.floor(ing.goldenMax)}`}</Text>
                  <Text className="gauge-zone-god">{`神${ing.godMin.toFixed(0)}-99.9`}</Text>
                </View>
              </View>
            </View>

            {/* Full-width Bottom Strip: Ingredient Picker (idle) or Dual Fire + Uniformity Meters (playing) */}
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
              <View className="meters-row">
                <View className="meter-half">
                  <View className="meter-label-row">
                    <Text className={`meter-label is-fire-${fireTier}`}>{`炭火 · ${firePressureTag}`}</Text>
                    <Text className="meter-val">{`${fireLevel}%`}</Text>
                  </View>
                  <View className="meter-track">
                    <View
                      className={`meter-fill-fire is-fire-${fireTier}`}
                      style={fireFillStyle}
                    />
                  </View>
                </View>

                <View className="meter-half">
                  <View className="meter-label-row">
                    <Text
                      className={
                        uniformity < 55 ? "meter-label is-low" : "meter-label"
                      }
                    >
                      {`受热均匀 ${uniformity}%`}
                    </Text>
                    <Text className="meter-val">{`摇${crankCount}次`}</Text>
                  </View>
                  <View className="meter-track">
                    <View
                      className={
                        uniformity < 55
                          ? "meter-fill-uni is-low"
                          : "meter-fill-uni"
                      }
                      style={uniformityFillStyle}
                    />
                  </View>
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
            <View
              className={
                isCompact ? "result-close-btn result-close-btn-compact" : "result-close-btn"
              }
              ariaLabel="关闭结果卡片"
              onClick={handleCloseResult}
            >
              <View className="result-close-bar-a" />
              <View className="result-close-bar-b" />
            </View>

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
                    result.exploded || result.titleId === "uneven"
                      ? "result-pressure-banner is-boom"
                      : "result-pressure-banner"
                  }
                >
                  <Text className="result-pressure-text">{result.headline}</Text>
                </View>

                <View className="result-title-banner">
                  <View className="result-title-line-l" />
                  <Text className="result-title-text">{result.titleName}</Text>
                  <View className="result-title-line-r" />
                </View>

                <View className="result-meta-row">
                  <Text className="result-score-pill">{`${result.score}分`}</Text>
                  <Text className="result-axis-pill">{`熟度${result.donenessScore}/65 · 均匀${result.uniformityScore}/35`}</Text>
                </View>
                <Text className="result-meta-text">{`${result.ingredientName} · ${result.donenessLabel} · ${result.uniformityLabel}`}</Text>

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
                  <View
                    className={
                      result.exploded || result.mood === "shocked"
                        ? "result-char-badge is-compact is-boom"
                        : "result-char-badge is-compact"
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

                <View className="result-compact-info">
                  <View className="result-compact-head">
                    <Text className="result-score-num-sm">{`${result.score}分`}</Text>
                    <Text className="result-title-text is-compact">
                      {result.titleName}
                    </Text>
                  </View>
                  <Text className="result-axis-pill-sm">{`熟度${result.donenessScore}/65 · 均匀${result.uniformityScore}/35`}</Text>
                  <View
                    className={
                      result.exploded || result.titleId === "uneven"
                        ? "result-pressure-banner-compact is-boom"
                        : "result-pressure-banner-compact"
                    }
                  >
                    <Text className="result-pressure-text is-compact">
                      {result.headline}
                    </Text>
                  </View>
                  <Text className="result-quote is-compact">{result.quote}</Text>
                </View>
              </View>
            )}
          </View>
        ) : null}
      </View>

      {/* Footer Clean 2-Button Action Bar */}
      <View className="widget-footer">
        {phase === "idle" ? (
          <View className="footer-row">
            <View
              className={isCompact ? "btn-pop-cta is-compact" : "btn-pop-cta"}
              ariaLabel="点火开摇开始十秒挑战"
              onClick={() => startRound(undefined, true)}
            >
              <Text className="btn-pop-cta-text">{`点火开摇 · ${ing.name}`}</Text>
            </View>
          </View>
        ) : phase === "playing" ? (
          <View className="footer-row">
            <View
              className={[
                "btn-coal",
                isCompact ? "is-compact" : "",
                fireTier === "high" ? "is-blazing" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              ariaLabel="添炭加火"
              onClick={handleAddCoal}
            >
              <View className="coal-dot-icon" />
              <Text className="btn-coal-text">添炭加火</Text>
              <Text className="btn-coal-sub">{fireLabel}</Text>
            </View>

            <View
              className={[
                "btn-crank-cta",
                isCompact ? "is-compact" : "",
                isScorching ? "is-urgent" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              ariaLabel="猛摇转炉"
              onClick={handleCrank}
            >
              {crankIcon ? (
                <Image
                  className={isCompact ? "btn-icon is-compact" : "btn-icon"}
                  src={crankIcon}
                  mode="aspectFit"
                />
              ) : null}
              <Text className="btn-crank-text">猛摇转炉</Text>
              <Text className="btn-crank-badge">{`×${crankCount}`}</Text>
            </View>
          </View>
        ) : (
          <View className="result-footer-hint">
            <Text className="result-footer-hint-text">
              点击右上角 × 关闭结果卡片，继续摇下一炉
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}
