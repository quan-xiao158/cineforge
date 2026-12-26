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
import { CARD_ASSETS } from "@/assets/manifest";
import { ResultPanel } from "@/components/ResultPanel";
import { RiverStage } from "@/components/RiverStage";
import {
  BASE_NET_MAX,
  CUSTOMER_ANGRY_MS,
  DEFAULT_CARD_SAVE,
  MAX_OUTPUT_STACK,
  PROCESS_DURATION_MS,
  RECOIL_DURATION_MS,
  ROUND_DURATION_MS,
  STEAK_PRICE,
  TICK_MS,
  UPGRADED_NET_MAX,
  UPGRADE_COST,
  UPGRADE_FLASH_MS,
  advanceFish,
  buildLandingPath,
  calcCatchSteaks,
  calcRoundResult,
  createInitialFish,
  generateRoundId,
  loadCardSave,
  saveCardResult,
  type CardSave,
  type CastPhase,
  type Phase,
  type RoundResult,
  type SwimmingFish,
} from "@/game/fishing-data";
import {
  extractOpenCardLoadData,
  resolveCardData,
  type OpenCardLoadData,
} from "@/services/card-data";
import "./index.css";

type RectQueryResult = { height?: number; width?: number };
type MinimalSelectorQuery = {
  select: (selector: string) => { boundingClientRect: () => unknown };
  exec: (cb: (res: unknown[]) => void) => void;
};
type PageWithSetData = {
  setData?: (payload: Record<string, unknown>) => void;
};

const miniAppPreloadAppList = [APP_ID].filter((id) => id.length > 0);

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
  const [bodyWidth, setBodyWidth] = useState(0);
  const [bodyHeight, setBodyHeight] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [castPhase, setCastPhase] = useState<CastPhase>("ready_to_cast");
  const [timeLeftMs, setTimeLeftMs] = useState(ROUND_DURATION_MS);
  const [segments, setSegments] = useState(0);
  const [netUpgraded, setNetUpgraded] = useState(false);
  const [recoilTriggered, setRecoilTriggered] = useState(false);
  const [cash, setCash] = useState(0);
  const [earnedCash, setEarnedCash] = useState(0);
  const [outputSteaks, setOutputSteaks] = useState(0);
  const [servedSteaks, setServedSteaks] = useState(0);
  const [waitMs, setWaitMs] = useState(0);
  const [fishList, setFishList] = useState<SwimmingFish[]>(() =>
    createInitialFish(),
  );
  const [toastText, setToastText] = useState("");
  const [toastKind, setToastKind] = useState<"info" | "warn" | "good">("info");
  const [toastSeq, setToastSeq] = useState(0);
  const [cashBurstAmount, setCashBurstAmount] = useState(0);
  const [cashBurstSeq, setCashBurstSeq] = useState(0);
  const [justServedActive, setJustServedActive] = useState(false);
  const [lastServedGain, setLastServedGain] = useState(0);
  const [upgradeFlashActive, setUpgradeFlashActive] = useState(false);
  const [result, setResult] = useState<RoundResult | null>(null);
  const [cardSave, setCardSave] = useState<CardSave>(DEFAULT_CARD_SAVE);

  const phaseRef = useRef<Phase>("idle");
  const castPhaseRef = useRef<CastPhase>("ready_to_cast");
  const timeLeftMsRef = useRef(ROUND_DURATION_MS);
  const segmentsRef = useRef(0);
  const netUpgradedRef = useRef(false);
  const recoilTriggeredRef = useRef(false);
  const cashRef = useRef(0);
  const earnedCashRef = useRef(0);
  const outputSteaksRef = useRef(0);
  const servedSteaksRef = useRef(0);
  const waitMsRef = useRef(0);
  const roundIdRef = useRef(generateRoundId());
  const toastSeqRef = useRef(0);
  const burstSeqRef = useRef(0);
  const cardSaveRef = useRef<CardSave>(DEFAULT_CARD_SAVE);
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeTimeoutsRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  phaseRef.current = phase;
  castPhaseRef.current = castPhase;
  segmentsRef.current = segments;
  netUpgradedRef.current = netUpgraded;
  recoilTriggeredRef.current = recoilTriggered;
  cashRef.current = cash;
  earnedCashRef.current = earnedCash;
  outputSteaksRef.current = outputSteaks;
  servedSteaksRef.current = servedSteaks;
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
      if (mountedRef.current) fn();
    }, delayMs);
    activeTimeoutsRef.current.push(id);
  }, []);

  const stopTickLoop = useCallback(() => {
    if (tickTimerRef.current !== null) {
      clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
  }, []);

  const showToast = useCallback(
    (text: string, kind: "info" | "warn" | "good", durationMs = 1200) => {
      const nextSeq = toastSeqRef.current + 1;
      toastSeqRef.current = nextSeq;
      setToastText(text);
      setToastKind(kind);
      setToastSeq(nextSeq);
      scheduleTimeout(() => {
        if (toastSeqRef.current === nextSeq) setToastText("");
      }, durationMs);
    },
    [scheduleTimeout],
  );

  const measureBodyHeight = useCallback(() => {
    const taro = taroRef.current;
    if (!taro || typeof taro.createSelectorQuery !== "function") return;
    try {
      const query = taro.createSelectorQuery() as unknown as MinimalSelectorQuery;
      query.select(".widget-body").boundingClientRect();
      query.exec((res) => {
        if (!mountedRef.current || !Array.isArray(res)) return;
        const rect = res[0] as RectQueryResult | null | undefined;
        if (rect && typeof rect.height === "number" && rect.height > 0) {
          const measuredH = rect.height;
          setBodyHeight((prev) =>
            Math.abs(prev - measuredH) >= 2 ? measuredH : prev,
          );
        }
        if (rect && typeof rect.width === "number" && rect.width > 0) {
          const measuredW = rect.width;
          setBodyWidth((prev) =>
            Math.abs(prev - measuredW) >= 2 ? measuredW : prev,
          );
        }
      });
    } catch {
      // keep compact fallback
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
    if (!taro || miniAppPreloadAppList.length === 0) return;
    miniAppPreloadAttemptedRef.current = true;
    if (typeof taro.preloadMiniApp !== "function") return;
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
    if (!taro) return;
    const loadedSave = loadCardSave(taro);
    if (mountedRef.current) setCardSave(loadedSave);
    try {
      await resolveCardData(taro, loadDataRef.current);
    } catch {
      // no-server client mode
    }
    if (mountedRef.current) {
      Taro.nextTick(() => measureBodyHeight());
      scheduleTimeout(() => measureBodyHeight(), 150);
    }
  }, [measureBodyHeight, scheduleTimeout]);

  const tryBootstrapCardData = useCallback(() => {
    if (bootstrappedRef.current || !taroRef.current) return;
    bootstrappedRef.current = true;
    void bootstrapCardData();
  }, [bootstrapCardData]);

  const finishRound = useCallback(() => {
    stopTickLoop();
    clearScheduledTimeouts();
    const roundResult = calcRoundResult(
      earnedCashRef.current,
      servedSteaksRef.current,
      netUpgradedRef.current,
      recoilTriggeredRef.current,
    );
    const nextSave = saveCardResult(
      taroRef.current,
      cardSaveRef.current,
      roundResult.cash,
      roundResult.steaks,
      roundResult.badgeName,
    );
    phaseRef.current = "result";
    setCardSave(nextSave);
    setResult(roundResult);
    setPhase("result");
  }, [clearScheduledTimeouts, stopTickLoop]);

  const startTickLoop = useCallback(() => {
    stopTickLoop();
    tickTimerRef.current = setInterval(() => {
      if (!mountedRef.current || phaseRef.current === "result") {
        stopTickLoop();
        return;
      }
      const dtSec = TICK_MS / 1000;
      setFishList((prev) => advanceFish(prev, dtSec));

      if (phaseRef.current !== "playing") return;

      if (outputSteaksRef.current > 0) {
        waitMsRef.current += TICK_MS;
        setWaitMs(waitMsRef.current);
      } else if (waitMsRef.current !== 0) {
        waitMsRef.current = 0;
        setWaitMs(0);
      }

      const nextMs = Math.max(0, timeLeftMsRef.current - TICK_MS);
      timeLeftMsRef.current = nextMs;
      setTimeLeftMs(nextMs);
      if (nextMs <= 0) {
        finishRound();
      }
    }, TICK_MS);
  }, [finishRound, stopTickLoop]);

  const startRound = useCallback(
    (initialSegment = 0) => {
      stopTickLoop();
      clearScheduledTimeouts();
      roundIdRef.current = generateRoundId();
      timeLeftMsRef.current = ROUND_DURATION_MS;
      phaseRef.current = "playing";
      const nextCast: CastPhase =
        initialSegment > 0 ? "casting" : "ready_to_cast";
      castPhaseRef.current = nextCast;
      segmentsRef.current = initialSegment;
      netUpgradedRef.current = false;
      recoilTriggeredRef.current = false;
      cashRef.current = 0;
      earnedCashRef.current = 0;
      outputSteaksRef.current = 0;
      servedSteaksRef.current = 0;
      waitMsRef.current = 0;

      setPhase("playing");
      setCastPhase(nextCast);
      setTimeLeftMs(ROUND_DURATION_MS);
      setSegments(initialSegment);
      setNetUpgraded(false);
      setRecoilTriggered(false);
      setCash(0);
      setEarnedCash(0);
      setOutputSteaks(0);
      setServedSteaks(0);
      setWaitMs(0);
      setCashBurstAmount(0);
      setJustServedActive(false);
      setLastServedGain(0);
      setUpgradeFlashActive(false);
      setResult(null);
      setToastText("");

      startTickLoop();
    },
    [clearScheduledTimeouts, startTickLoop, stopTickLoop],
  );

  const handleWaypointClick = useCallback(
    (wpIndex: number) => {
      if (phaseRef.current === "idle") {
        if (wpIndex === 1) startRound(1);
        return;
      }
      if (phaseRef.current !== "playing") return;
      if (
        castPhaseRef.current !== "ready_to_cast" &&
        castPhaseRef.current !== "casting"
      ) {
        return;
      }
      const curSeg = segmentsRef.current;
      if (wpIndex !== curSeg + 1) return;

      const limit = netUpgradedRef.current ? UPGRADED_NET_MAX : BASE_NET_MAX;
      if (wpIndex > limit) {
        castPhaseRef.current = "reeling_back";
        recoilTriggeredRef.current = true;
        setCastPhase("reeling_back");
        setRecoilTriggered(true);
        showToast("网太短被拉回来了!", "warn", 1100);
        scheduleTimeout(() => {
          if (phaseRef.current !== "playing") return;
          segmentsRef.current = 0;
          castPhaseRef.current = "ready_to_cast";
          setSegments(0);
          setCastPhase("ready_to_cast");
        }, RECOIL_DURATION_MS);
        return;
      }

      segmentsRef.current = wpIndex;
      castPhaseRef.current = "casting";
      setSegments(wpIndex);
      setCastPhase("casting");

      if (!netUpgradedRef.current && wpIndex === BASE_NET_MAX) {
        showToast("网绷紧了! 点右桩收网", "warn", 1400);
      } else if (netUpgradedRef.current && wpIndex === UPGRADED_NET_MAX) {
        showToast("满网大丰收! 点右桩收网", "good", 1200);
      }
    },
    [scheduleTimeout, showToast, startRound],
  );

  const handleCloseNet = useCallback(() => {
    if (
      phaseRef.current !== "playing" ||
      castPhaseRef.current !== "casting" ||
      segmentsRef.current < 1
    ) {
      return;
    }
    const caught = calcCatchSteaks(
      segmentsRef.current,
      netUpgradedRef.current,
    );
    segmentsRef.current = 0;
    castPhaseRef.current = "processing";
    setSegments(0);
    setCastPhase("processing");

    scheduleTimeout(() => {
      if (phaseRef.current !== "playing") return;
      const prevPad = outputSteaksRef.current;
      const nextPad = Math.min(MAX_OUTPUT_STACK, prevPad + caught);
      const added = nextPad - prevPad;
      outputSteaksRef.current = nextPad;
      castPhaseRef.current = "ready_to_cast";
      setOutputSteaks(nextPad);
      setCastPhase("ready_to_cast");

      if (nextPad >= MAX_OUTPUT_STACK) {
        showToast("出料台满仓! 点交付台送餐", "warn", 1300);
      } else if (added > 0) {
        showToast(`+${added} 鲜鱼排落盘!`, "good", 900);
      }
    }, PROCESS_DURATION_MS);
  }, [scheduleTimeout, showToast]);

  const handleDeliver = useCallback(() => {
    if (phaseRef.current !== "playing" || outputSteaksRef.current <= 0) return;
    const count = outputSteaksRef.current;
    const gain = count * STEAK_PRICE;
    outputSteaksRef.current = 0;
    waitMsRef.current = 0;
    cashRef.current += gain;
    earnedCashRef.current += gain;
    servedSteaksRef.current += count;

    setOutputSteaks(0);
    setWaitMs(0);
    setCash(cashRef.current);
    setEarnedCash(earnedCashRef.current);
    setServedSteaks(servedSteaksRef.current);

    const nextBurst = burstSeqRef.current + 1;
    burstSeqRef.current = nextBurst;
    setCashBurstAmount(gain);
    setCashBurstSeq(nextBurst);
    setJustServedActive(true);
    setLastServedGain(gain);
    showToast(`上餐大赚 +${gain} 绿钞!`, "good", 1600);
    scheduleTimeout(() => {
      if (burstSeqRef.current === nextBurst) setCashBurstAmount(0);
    }, 1100);
    scheduleTimeout(() => {
      if (burstSeqRef.current === nextBurst) setJustServedActive(false);
    }, 4500);
  }, [scheduleTimeout, showToast]);

  const handleUpgradeNet = useCallback(() => {
    if (
      phaseRef.current !== "playing" ||
      netUpgradedRef.current ||
      cashRef.current < UPGRADE_COST
    ) {
      return;
    }
    cashRef.current -= UPGRADE_COST;
    netUpgradedRef.current = true;
    setCash(cashRef.current);
    setNetUpgraded(true);
    setUpgradeFlashActive(true);
    showToast("亮黄大网已装备! 可连4号浮标", "good", 1300);
    scheduleTimeout(() => setUpgradeFlashActive(false), UPGRADE_FLASH_MS);
  }, [scheduleTimeout, showToast]);

  const handleOpenLanding = useCallback(() => {
    const taro = taroRef.current;
    if (!taro) return;
    const path = buildLandingPath({
      phase: phaseRef.current,
      cash: earnedCashRef.current,
      steaks: servedSteaksRef.current,
      netUpgraded: netUpgradedRef.current,
      recoilTriggered: recoilTriggeredRef.current,
      roundId: roundIdRef.current,
    });
    void navigateToMiniProgram(taro, { path });
  }, []);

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
    Taro.nextTick(() => measureBodyHeight());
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
    if (phaseRef.current !== "result" && tickTimerRef.current === null) {
      startTickLoop();
    }
  });

  useDidHide(() => {
    setShown(false);
    stopTickLoop();
    clearScheduledTimeouts();
    if (
      castPhaseRef.current === "reeling_back" ||
      castPhaseRef.current === "processing"
    ) {
      segmentsRef.current = 0;
      castPhaseRef.current = "ready_to_cast";
      setSegments(0);
      setCastPhase("ready_to_cast");
    }
    setUpgradeFlashActive(false);
    setCashBurstAmount(0);
    setJustServedActive(false);
    setToastText("");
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
      // ignore telemetry error
    }
  }, [shown, bodyHeight]);

  const isLargeLayout = bodyHeight >= 260;
  const isCompact = !isLargeLayout;
  const riverAspect =
    bodyWidth > 0 && bodyHeight > 30
      ? (bodyHeight - 18) / (bodyWidth * 0.56)
      : isCompact
        ? 1.0
        : 1.66;
  const maxSegments = netUpgraded ? UPGRADED_NET_MAX : BASE_NET_MAX;
  const isUrgent = phase === "playing" && timeLeftMs <= 4000;
  const canUpgrade =
    phase === "playing" && !netUpgraded && cash >= UPGRADE_COST;
  const customerAngry =
    phase === "playing" && outputSteaks > 0 && waitMs >= CUSTOMER_ANGRY_MS;
  const timerLabel =
    phase === "idle" ? "20秒试玩" : `${(timeLeftMs / 1000).toFixed(1)}s`;
  const cashIcon = CARD_ASSETS["prop-cash-stack"];
  const steakIcon = CARD_ASSETS["prop-food-steak"];

  return (
    <View className={isCompact ? "widget-root is-compact" : "widget-root"}>
      {/* Header HUD */}
      <View className="widget-header">
        {phase === "result" ? (
          <View className="hud-result-pill">
            <Text className="hud-result-pill-text">试玩结算</Text>
          </View>
        ) : (
          <View className="hud-left">
            <View
              className={isUrgent ? "hud-dot is-urgent" : "hud-dot"}
            />
            <Text
              className={
                phase === "idle"
                  ? "hud-timer-label"
                  : isUrgent
                    ? "hud-timer-num is-urgent"
                    : "hud-timer-num"
              }
            >
              {timerLabel}
            </Text>
          </View>
        )}

        <View className="hud-pills">
          <View className="hud-pill hud-pill-cash">
            {cashIcon ? (
              <Image className="hud-pill-icon" src={cashIcon} mode="aspectFit" />
            ) : (
              <View className="hud-pill-dot-cash" />
            )}
            <Text className="hud-cash-val">{`${cash}`}</Text>
          </View>

          <View className="hud-pill hud-pill-stock">
            {steakIcon ? (
              <Image
                className="hud-pill-icon"
                src={steakIcon}
                mode="aspectFit"
              />
            ) : (
              <View className="hud-pill-dot-steak" />
            )}
            <Text className="hud-stock-val">{`${outputSteaks}`}</Text>
          </View>
        </View>

        {phase !== "result" ? (
          <View
            className="hud-landing-capsule"
            ariaLabel="去完整极地渔场"
            onClick={handleOpenLanding}
          >
            <Text className="hud-landing-text">去渔场 ›</Text>
          </View>
        ) : (
          <Text className="hud-best-badge">{`最佳 ${cardSave.bestCash}`}</Text>
        )}
      </View>

      {/* Main Body (Single Actual FMP Anchor) */}
      <View
        className="widget-body"
        __lynx_timing_flag="__lynx_timing_actual_fmp"
      >
        {phase !== "result" || !result ? (
          <RiverStage
            phase={phase}
            castPhase={castPhase}
            isCompact={isCompact}
            riverAspect={riverAspect}
            segments={segments}
            maxSegments={maxSegments}
            netUpgraded={netUpgraded}
            fishList={fishList}
            outputSteaks={outputSteaks}
            earnedCash={earnedCash}
            customerAngry={customerAngry}
            justServedActive={justServedActive}
            lastServedGain={lastServedGain}
            toastText={toastText}
            toastKind={toastKind}
            toastSeq={toastSeq}
            cashBurstAmount={cashBurstAmount}
            cashBurstSeq={cashBurstSeq}
            upgradeFlashActive={upgradeFlashActive}
            onWaypointClick={handleWaypointClick}
            onCloseNet={handleCloseNet}
            onDeliver={handleDeliver}
          />
        ) : (
          <ResultPanel
            result={result}
            cardSave={cardSave}
            isCompact={isCompact}
          />
        )}
      </View>

      {/* Footer Actions */}
      <View className="widget-footer">
        {phase === "idle" ? (
          <View
            className="footer-primary-cta"
            ariaLabel="下水拉网开捕"
            onClick={() => startRound(0)}
          >
            <Text className="footer-primary-text">下水拉网开捕</Text>
          </View>
        ) : null}

        {phase === "playing" ? (
          <View className="footer-split">
            <View
              className={[
                "footer-upgrade-btn",
                canUpgrade ? "is-ready" : "",
                netUpgraded ? "is-done" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              ariaLabel="加长渔网升级"
              onClick={handleUpgradeNet}
            >
              <Text
                className={
                  netUpgraded
                    ? "footer-upgrade-text is-done"
                    : canUpgrade
                      ? "footer-upgrade-text is-ready"
                      : "footer-upgrade-text"
                }
              >
                {netUpgraded ? "亮黄大网已装备" : `加长渔网 (${UPGRADE_COST})`}
              </Text>
            </View>

            <View
              className="footer-end-btn"
              ariaLabel="提前收工结算"
              onClick={finishRound}
            >
              <Text className="footer-end-text">提前收工</Text>
            </View>
          </View>
        ) : null}

        {phase === "result" ? (
          <View className="footer-split">
            <View
              className="footer-retry-btn"
              ariaLabel="再捕一局"
              onClick={() => startRound(0)}
            >
              <Text className="footer-retry-text">再捕一局</Text>
            </View>

            <View
              className="footer-landing-cta"
              ariaLabel="带钱去开渔场进入完整游戏"
              onClick={handleOpenLanding}
            >
              <Text className="footer-landing-cta-text">带钱去开渔场</Text>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}
