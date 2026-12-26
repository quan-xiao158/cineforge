import { Image, Text, View } from "@tarojs/components";
import { CARD_ASSETS } from "@/assets/manifest";
import type { CardSave, RoundResult } from "@/game/fishing-data";

export type ResultPanelProps = {
  result: RoundResult;
  cardSave: CardSave;
  isCompact: boolean;
};

export function ResultPanel({ result, cardSave, isCompact }: ResultPanelProps) {
  const heroImg = CARD_ASSETS["fisherman-hero"];
  const cashImg = CARD_ASSETS["prop-cash-stack"];
  const steakImg = CARD_ASSETS["prop-food-steak"];

  return (
    <View
      className={isCompact ? "result-panel is-compact" : "result-panel"}
    >
      <View
        className={isCompact ? "result-hero-box is-compact" : "result-hero-box"}
      >
        <View className="result-avatar-ring">
          {heroImg ? (
            <Image className="result-hero-img" src={heroImg} mode="aspectFit" />
          ) : (
            <View className="result-hero-fallback">
              <Text className="result-hero-fallback-text">极地渔夫</Text>
            </View>
          )}
        </View>
        <View className="result-badge-pill">
          <Text className="result-badge-text">{result.badgeName}</Text>
        </View>
      </View>

      <View
        className={isCompact ? "result-info-box is-compact" : "result-info-box"}
      >
        <View className="result-metrics-row">
          <View className="result-metric">
            <View className="result-metric-head">
              {cashImg ? (
                <Image
                  className="result-icon"
                  src={cashImg}
                  mode="aspectFit"
                />
              ) : null}
              <Text className="result-metric-label">本局绿钞</Text>
            </View>
            <Text className="result-cash-num">{`${result.cash}`}</Text>
          </View>

          <View className="result-metric-divider" />

          <View className="result-metric">
            <View className="result-metric-head">
              {steakImg ? (
                <Image
                  className="result-icon"
                  src={steakImg}
                  mode="aspectFit"
                />
              ) : null}
              <Text className="result-metric-label">交付鱼排</Text>
            </View>
            <Text className="result-steak-num">{`${result.steaks}份`}</Text>
          </View>
        </View>

        <View className="result-tags-row">
          <Text className="result-record-text">
            {`最高纪录 ${cardSave.bestCash}`}
          </Text>
          {result.netUpgraded ? (
            <Text className="result-tag-up">已升大网</Text>
          ) : null}
          {result.recoilTriggered ? (
            <Text className="result-tag-recoil">体验回卷</Text>
          ) : null}
        </View>

        <Text className="result-teaser-text">{result.teaser}</Text>
      </View>
    </View>
  );
}
