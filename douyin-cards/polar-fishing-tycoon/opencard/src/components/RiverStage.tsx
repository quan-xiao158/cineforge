import { Image, Text, View } from "@tarojs/components";
import { CARD_ASSETS } from "@/assets/manifest";
import {
  BASE_NET_MAX,
  HERO_IDLE_POS,
  LEFT_STAKE_POS,
  MAX_OUTPUT_STACK,
  WAYPOINTS,
  computeNetRibbons,
  type CastPhase,
  type Phase,
  type SwimmingFish,
} from "@/game/fishing-data";
import "./RiverStage.css";
import "./WorkZone.css";

export type RiverStageProps = {
  phase: Phase;
  castPhase: CastPhase;
  isCompact: boolean;
  riverAspect: number;
  segments: number;
  maxSegments: number;
  netUpgraded: boolean;
  fishList: SwimmingFish[];
  outputSteaks: number;
  earnedCash: number;
  customerAngry: boolean;
  justServedActive: boolean;
  lastServedGain: number;
  toastText: string;
  toastKind: "info" | "warn" | "good";
  toastSeq: number;
  cashBurstAmount: number;
  cashBurstSeq: number;
  upgradeFlashActive: boolean;
  onWaypointClick: (wpIndex: number) => void;
  onCloseNet: () => void;
  onDeliver: () => void;
};

export function RiverStage(props: RiverStageProps) {
  const {
    phase,
    castPhase,
    isCompact,
    riverAspect,
    segments,
    maxSegments,
    netUpgraded,
    fishList,
    outputSteaks,
    earnedCash,
    customerAngry,
    justServedActive,
    lastServedGain,
    toastText,
    toastKind,
    toastSeq,
    cashBurstAmount,
    cashBurstSeq,
    upgradeFlashActive,
    onWaypointClick,
    onCloseNet,
    onDeliver,
  } = props;

  const stageBg = CARD_ASSETS["card-river-stage"];
  const fishermanImg = CARD_ASSETS["fisherman-hero"];
  const stakeImg = CARD_ASSETS["prop-net-stake"];
  const fishImg = CARD_ASSETS["fish-silver"];
  const grinderImg = CARD_ASSETS["prop-grinder"];
  const steakImg = CARD_ASSETS["prop-food-steak"];
  const citizenImg = CARD_ASSETS["citizen-yellow"];
  const cashImg = CARD_ASSETS["prop-cash-stack"];

  const isRecoiling = castPhase === "reeling_back";
  const isProcessing = castPhase === "processing";
  const isAtDangerLimit = !netUpgraded && segments >= BASE_NET_MAX;
  const canCloseNet =
    phase === "playing" && segments >= 1 && castPhase === "casting";
  const canDeliver = phase === "playing" && outputSteaks > 0;
  const isPadFull = outputSteaks >= MAX_OUTPUT_STACK;

  const heroPos =
    segments > 0 && !isRecoiling
      ? WAYPOINTS[Math.min(segments, WAYPOINTS.length) - 1]
      : HERO_IDLE_POS;
  const netRibbons = computeNetRibbons(riverAspect);
  const tensionRatio = Math.min(100, Math.round((segments / maxSegments) * 100));
  const customerSlots = isCompact ? [0, 1] : [0, 1, 2];
  const visibleSteakLayers = Math.min(outputSteaks, isCompact ? 4 : 6);
  const stackIndices: number[] = [];
  for (let i = 0; i < visibleSteakLayers; i += 1) {
    stackIndices.push(i);
  }
  const cashPileCount = Math.min(3, Math.floor(earnedCash / 20) + (earnedCash > 0 ? 1 : 0));
  const cashPileIndices: number[] = [];
  for (let i = 0; i < cashPileCount; i += 1) {
    cashPileIndices.push(i);
  }

  return (
    <View className={isCompact ? "river-stage is-compact" : "river-stage"}>
      {/* Edge-to-edge painted 2.5D polar river & wooden pier */}
      <View className="stage-bg-layer">
        {stageBg ? (
          <Image className="stage-bg-img" src={stageBg} mode="aspectFill" />
        ) : (
          <View className="stage-bg-fallback" />
        )}
        <View className="stage-bg-scrim" />
      </View>

      {/* Sleek floating top tension strip */}
      <View className="tension-bar-row">
        <Text className="tension-label">
          {netUpgraded ? "亮黄大网" : "网长张力"}
        </Text>
        <View className="tension-track">
          <View
            className={[
              "tension-fill",
              netUpgraded ? "is-upgraded" : "",
              isAtDangerLimit || isRecoiling ? "is-danger" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            style={{ width: `${tensionRatio}%` }}
          />
        </View>
        <Text
          className={
            isAtDangerLimit || isRecoiling
              ? "tension-val is-danger"
              : "tension-val"
          }
        >
          {`${segments}/${maxSegments}`}
        </Text>
      </View>

      {/* Seamless unified 2.5D world columns (ZERO dark wireframe boxes!) */}
      <View className="stage-columns">
        {/* Left 56%: River & Waterfall Zone */}
        <View className="river-zone">
          <View className="waterfall-mist" />

          {/* Swimming silver fish */}
          {fishList.map((fish) => (
            <View
              key={fish.id}
              className="swim-fish"
              style={{
                left: `${fish.xPct}%`,
                top: `${fish.yPct}%`,
                transform: `scale(${fish.scale})`,
              }}
            >
              {fishImg ? (
                <Image
                  className="swim-fish-img"
                  src={fishImg}
                  mode="aspectFit"
                />
              ) : (
                <View className="swim-fish-fallback" />
              )}
            </View>
          ))}

          {/* Braided glowing fishing net ribbons + cork buoy beads */}
          {netRibbons.map((ribbon) => {
            if (ribbon.index > segments) return null;
            return (
              <View
                key={ribbon.index}
                className={[
                  "net-ribbon",
                  netUpgraded ? "is-upgraded" : "",
                  isAtDangerLimit || isRecoiling ? "is-danger" : "",
                  isRecoiling ? "is-recoiling" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={{
                  left: `${ribbon.leftPct}%`,
                  top: `${ribbon.topPct}%`,
                  width: `${ribbon.widthPct}%`,
                  transform: `rotate(${ribbon.angleDeg}deg)`,
                }}
              >
                <View className="net-cork net-cork-a" />
                <View className="net-cork net-cork-b" />
              </View>
            );
          })}

          {/* Trapped shimmering silver fish inside active net arc */}
          {segments >= 1 && !isRecoiling ? (
            <View className="trapped-fish-cluster">
              {fishImg ? (
                <Image
                  className="trapped-fish-img"
                  src={fishImg}
                  mode="aspectFit"
                />
              ) : (
                <View className="swim-fish-fallback" />
              )}
              <View className="net-splash-ring" />
            </View>
          ) : null}

          {/* Left Stake Crank Post on snowbank */}
          <View
            className={[
              "left-stake",
              netUpgraded ? "is-upgraded" : "",
              isRecoiling ? "is-recoiling" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            style={{
              left: `${LEFT_STAKE_POS.xPct}%`,
              top: `${LEFT_STAKE_POS.yPct}%`,
            }}
          >
            <Text className="stake-tag">{netUpgraded ? "大网桩" : "左桩"}</Text>
            <View className="ground-shadow stake-shadow" />
            {stakeImg ? (
              <Image className="stake-img" src={stakeImg} mode="aspectFit" />
            ) : (
              <View className="stake-fallback" />
            )}
          </View>

          {/* Fisherman Hero */}
          <View
            className={
              isRecoiling
                ? "hero-wrap is-recoiling"
                : isCompact
                  ? "hero-wrap is-compact"
                  : "hero-wrap"
            }
            style={{
              left: `${heroPos.xPct}%`,
              top: `${heroPos.yPct}%`,
            }}
          >
            <View className="ground-shadow hero-shadow" />
            {fishermanImg ? (
              <Image
                className="hero-img"
                src={fishermanImg}
                mode="aspectFit"
              />
            ) : (
              <View className="hero-fallback">
                <Text className="hero-fallback-text">渔夫</Text>
              </View>
            )}
          </View>

          {/* Diegetic glowing floating water buoys (1 -> 4, ZERO W1-W4 labels!) */}
          {WAYPOINTS.map((wp) => {
            const isVisited = wp.index <= segments;
            const isNext =
              (phase === "idle" && wp.index === 1) ||
              (phase === "playing" &&
                (castPhase === "ready_to_cast" || castPhase === "casting") &&
                wp.index === segments + 1);
            const isGreedyOverload =
              isNext && wp.index === 4 && !netUpgraded;
            const isLocked = !isVisited && !isNext;

            return (
              <View
                key={wp.index}
                className={[
                  "wp-hit",
                  isCompact ? "is-compact" : "",
                  isNext ? "is-next" : "",
                  isGreedyOverload ? "is-overload" : "",
                  isVisited ? "is-visited" : "",
                  isLocked ? "is-locked" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={{ left: `${wp.xPct}%`, top: `${wp.yPct}%` }}
                ariaLabel={`拉网浮标${wp.label}`}
                onClick={() => onWaypointClick(wp.index)}
              >
                {isNext ? <View className="wp-ripple-outer" /> : null}
                <View className="wp-buoy">
                  <View className="wp-buoy-glint" />
                  <Text className="wp-label">{wp.label}</Text>
                </View>
              </View>
            );
          })}
        </View>

        {/* Right 44%: Seamless Wooden Pier Workstations (NO dark overlay boxes!) */}
        <View className="work-zone">
          {/* Upper Pier: Right Stake + Grinder & Wooden Fillet Platter */}
          <View className="work-top">
            <View
              className={[
                "grinder-hotzone",
                canCloseNet ? "is-ready" : "",
                isProcessing ? "is-spinning" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              ariaLabel="右桩收网并粉碎鱼排"
              onClick={onCloseNet}
            >
              <View className="pier-halo-ring" />
              <View className="grinder-icons">
                {stakeImg ? (
                  <Image
                    className="mini-stake-img"
                    src={stakeImg}
                    mode="aspectFit"
                  />
                ) : (
                  <View className="mini-stake-fallback" />
                )}
                {grinderImg ? (
                  <Image
                    className={
                      isProcessing ? "grinder-img is-spin" : "grinder-img"
                    }
                    src={grinderImg}
                    mode="aspectFit"
                  />
                ) : (
                  <View
                    className={
                      isProcessing
                        ? "grinder-fallback is-spin"
                        : "grinder-fallback"
                    }
                  />
                )}
              </View>
              <View
                className={
                  canCloseNet
                    ? "pier-pill is-ready"
                    : "pier-pill"
                }
              >
                <Text className="hotzone-caption">
                  {isProcessing
                    ? "绞鱼排中"
                    : canCloseNet
                      ? "点右桩收网"
                      : "右桩粉碎"}
                </Text>
              </View>
            </View>

            {/* Warm wooden-rimmed fillet platter directly on pier */}
            <View
              className={[
                "output-pad",
                canDeliver ? "is-clickable" : "",
                isPadFull ? "is-full" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              ariaLabel="点击鱼排盘交付"
              onClick={onDeliver}
            >
              <View className="platter-rim">
                {stackIndices.map((idx) => (
                  <View
                    key={idx}
                    className="pad-steak-item"
                    style={{ bottom: `${5 + idx * 5}px` }}
                  >
                    {steakImg ? (
                      <Image
                        className="pad-steak-img"
                        src={steakImg}
                        mode="aspectFit"
                      />
                    ) : (
                      <View className="pad-steak-fallback" />
                    )}
                  </View>
                ))}
                {outputSteaks === 0 ? (
                  <Text className="pad-empty-text">鱼排盘</Text>
                ) : null}
              </View>
              <View className="pad-count-pill">
                <Text className="pad-count-text">
                  {`${outputSteaks}/${MAX_OUTPUT_STACK}`}
                </Text>
              </View>
              {isPadFull ? (
                <View className="pad-full-badge">
                  <Text className="pad-full-mark">!</Text>
                </View>
              ) : null}
            </View>
          </View>

          {/* Lower Pier: Wooden Serving Counter + Stacked Cash + Large Yellow Citizens */}
          <View
            className={[
              "delivery-desk",
              canDeliver ? "is-clickable" : "",
              justServedActive ? "is-served" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            ariaLabel="点击交付台给顾客送鱼排收绿钞"
            onClick={onDeliver}
          >
            {/* 2.5D wooden serving counter with real cash piles & garnished steak */}
            <View className="desk-counter-wrap">
              <View className="desk-props-row">
                {cashPileIndices.map((idx) => (
                  <View key={idx} className="desk-cash-stack">
                    {cashImg ? (
                      <Image
                        className="desk-cash-img"
                        src={cashImg}
                        mode="aspectFit"
                      />
                    ) : (
                      <View className="desk-cash-fallback" />
                    )}
                  </View>
                ))}
                {justServedActive && steakImg ? (
                  <Image
                    className="desk-served-steak"
                    src={steakImg}
                    mode="aspectFit"
                  />
                ) : null}
              </View>

              <View
                className={
                  canDeliver
                    ? "desk-wood-bar is-ready"
                    : "desk-wood-bar"
                }
              >
                <Text className="desk-bar-text">
                  {canDeliver
                    ? "点此上鱼排收钞"
                    : justServedActive && lastServedGain > 0
                      ? `已收绿钞 +${lastServedGain}`
                      : "木质交付台"}
                </Text>
              </View>
            </View>

            {/* Vibrant larger yellow-parka citizens tightly under counter */}
            <View className="citizens-row">
              {customerSlots.map((slot) => (
                <View key={slot} className="citizen-slot">
                  <View
                    className={[
                      "order-bubble",
                      customerAngry ? "is-angry" : "",
                      justServedActive && !customerAngry ? "is-happy" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {customerAngry ? (
                      <Text className="bubble-angry-text">快点!</Text>
                    ) : justServedActive ? (
                      <Text className="bubble-happy-text">真香!</Text>
                    ) : steakImg ? (
                      <Image
                        className="bubble-steak-img"
                        src={steakImg}
                        mode="aspectFit"
                      />
                    ) : (
                      <Text className="bubble-steak-text">鱼排</Text>
                    )}
                  </View>
                  <View className="citizen-figure">
                    <View className="ground-shadow citizen-shadow" />
                    {citizenImg ? (
                      <Image
                        className="citizen-img"
                        src={citizenImg}
                        mode="aspectFit"
                      />
                    ) : (
                      <View className="citizen-fallback" />
                    )}
                  </View>
                </View>
              ))}
            </View>

            {cashBurstAmount > 0 ? (
              <View key={cashBurstSeq} className="cash-burst">
                <Text className="cash-burst-text">{`+${cashBurstAmount}`}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>

      {/* Stage toast overlay */}
      {toastText ? (
        <View
          key={toastSeq}
          className={`stage-toast is-${toastKind}`}
        >
          <Text className="stage-toast-text">{toastText}</Text>
        </View>
      ) : null}

      {/* Golden pillar upgrade flash */}
      {upgradeFlashActive ? (
        <View className="gold-pillar-overlay">
          <View className="gold-pillar-beam" />
          <Text className="gold-pillar-text">亮黄大网已解锁!</Text>
        </View>
      ) : null}
    </View>
  );
}
