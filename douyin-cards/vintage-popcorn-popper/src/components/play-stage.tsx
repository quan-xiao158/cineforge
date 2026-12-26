import { Text, View } from '@tarojs/components'
import { useDidHide, useDidShow, useUnload } from '@tarojs/taro'
import { Button } from '@open-dy/vibecoding-sdk-taro/ui/button'
import { Flame, RotateCw, Sparkles, Volume2, VolumeX, X } from '@open-dy/lucide-taro'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ASSETS } from '@/assets/manifest'
import { SafeImage } from '@/components/safe-image'
import type { ShiftSummary } from '@/components/settlement-view'
import { TitleBanner } from '@/components/title-banner'
import {
  COAL_ADD_STEP,
  CRANK_UNIFORMITY_STEP,
  FEVER_STREAK_TARGET,
  FIRE_DECAY_PER_SEC,
  INITIAL_FIRE_LEVEL,
  LOOP_TICK_MS,
  NEIGHBOR_MAP,
  POPCORN_MAP,
  POTS_PER_SHIFT,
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
  calcPotCoins,
  createPotQueue,
  getEffectiveGoldenMin,
  getFireLabel,
  getFirePressureTag,
  getFireTier,
  getPressureRate,
  getUniformityDecayPerSec,
  pressureToAngleDeg,
  rankTitlePriority,
  round1,
  type NeighborId,
  type PopResult,
  type SnackId,
  type TitleId,
} from '@/data/game-config'
import type { ShopAudioManager } from '@/lib/audio'
import type { ShopSave } from '@/lib/storage'

interface PlayStageProps {
  save: ShopSave
  audio: ShopAudioManager
  muted: boolean
  onToggleMute: () => void
  onFinishShift: (
    summary: ShiftSummary,
    newSnacks: SnackId[],
    newNeighbors: NeighborId[],
    earnedTitles: TitleId[],
  ) => void
  onExitEarly: () => void
}

interface PotRevealState {
  potIndex: number
  result: PopResult
  earnedCoins: number
  feverApplied: boolean
  feverUnlockedNow: boolean
}

const LOOP_DT_SEC = LOOP_TICK_MS / 1000

export function PlayStage({
  save,
  audio,
  muted,
  onToggleMute,
  onFinishShift,
  onExitEarly,
}: PlayStageProps) {
  const megaphoneLevel = save.upgrades.megaphone
  const steelLevel = save.upgrades.steel_popper
  const candyLevel = save.upgrades.candy_tin
  const fireDecayMult = Math.max(0.7, 1 - megaphoneLevel * 0.1)

  const potQueueRef = useRef(createPotQueue(save.cardUnlocked))
  const activeRef = useRef(true)
  const finishedRef = useRef(false)
  const phaseRef = useRef<'playing' | 'reveal'>('playing')
  const potIndexRef = useRef(0)

  const [phase, setPhase] = useState<'playing' | 'reveal'>('playing')
  const [potIndex, setPotIndex] = useState(0)
  const [timeLeftMs, setTimeLeftMs] = useState(ROUND_DURATION_MS)
  const [pressure, setPressure] = useState(0)
  const [fireLevel, setFireLevel] = useState(INITIAL_FIRE_LEVEL)
  const [uniformity, setUniformity] = useState(100)
  const [crankCount, setCrankCount] = useState(0)
  const [coalCount, setCoalCount] = useState(0)
  const [spinFrame, setSpinFrame] = useState(0)
  const [isScorching, setIsScorching] = useState(false)
  const [sparkSeq, setSparkSeq] = useState(0)
  const [shakeSeq, setShakeSeq] = useState(0)
  const [coinBounceSeq, setCoinBounceSeq] = useState(0)
  const [roundCoins, setRoundCoins] = useState(0)
  const [goodStreak, setGoodStreak] = useState(0)
  const [feverArmed, setFeverArmed] = useState(false)
  const [revealState, setRevealState] = useState<PotRevealState | null>(null)
  const [toast, setToast] = useState<{ text: string; tone: 'gold' | 'red' } | null>(null)

  const timeLeftRef = useRef(ROUND_DURATION_MS)
  const pressureRef = useRef(0)
  const fireLevelRef = useRef(INITIAL_FIRE_LEVEL)
  const uniformityRef = useRef(100)
  const crankCountRef = useRef(0)
  const coalCountRef = useRef(0)
  const sinceCrankMsRef = useRef(0)
  const spinAngleRef = useRef(0)
  const spinVelRef = useRef(0)
  const spinFrameRef = useRef(0)
  const isScorchingRef = useRef(false)
  const warnPlayedRef = useRef(false)
  const scorchVoicePlayedRef = useRef(false)
  const revealOpenedAtRef = useRef(0)
  const goodStreakRef = useRef(0)
  const feverArmedRef = useRef(false)

  const statsRef = useRef({
    revenue: 0,
    completedPots: 0,
    goodPots: 0,
    maxGoodStreak: 0,
    peakPressure: 0,
    bestTitleId: 'shy' as TitleId,
    highlightNeighborId: 'grandpa' as NeighborId,
    highlightQuote: '放学铃响，巷口香飘三条街！',
    snacksSet: new Set<SnackId>(),
    neighborsSet: new Set<NeighborId>(),
    titlesSet: new Set<TitleId>(),
  })

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sparkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = useCallback((text: string, tone: 'gold' | 'red') => {
    if (toastTimerRef.current !== null) {
      clearTimeout(toastTimerRef.current)
    }
    setToast({ text, tone })
    toastTimerRef.current = setTimeout(() => {
      setToast(null)
      toastTimerRef.current = null
    }, 1100)
  }, [])

  const finishShift = useCallback(() => {
    if (finishedRef.current) return
    finishedRef.current = true
    if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current)
    if (sparkTimerRef.current !== null) clearTimeout(sparkTimerRef.current)

    const st = statsRef.current
    const earnedSnacks = Array.from(st.snacksSet)
    const earnedNeighbors = Array.from(st.neighborsSet)
    const earnedTitles = Array.from(st.titlesSet)
    const titleId = earnedTitles.length > 0 ? st.bestTitleId : 'shy'

    onFinishShift(
      {
        revenue: st.revenue,
        completedPots: st.completedPots,
        goodPots: st.goodPots,
        maxGoodStreak: st.maxGoodStreak,
        peakPressure: round1(st.peakPressure),
        bestTitleId: titleId,
        highlightNeighborId: st.highlightNeighborId,
        highlightQuote: st.highlightQuote,
        newSnacks: earnedSnacks.filter((id) => !save.codex.snacks.includes(id)),
        newNeighbors: earnedNeighbors.filter((id) => !save.codex.neighbors.includes(id)),
        isNewTitle: !save.titles.includes(titleId),
        isNewBest: st.revenue > save.bestRevenue && st.revenue > 0,
      },
      earnedSnacks,
      earnedNeighbors,
      earnedTitles,
    )
  }, [onFinishShift, save.bestRevenue, save.codex.neighbors, save.codex.snacks, save.titles])

  const concludeCurrentPot = useCallback(
    (finalPressure: number) => {
      if (phaseRef.current !== 'playing' || finishedRef.current) return
      revealOpenedAtRef.current = Date.now()
      phaseRef.current = 'reveal'
      setPhase('reveal')
      setIsScorching(false)
      isScorchingRef.current = false

      const idx = potIndexRef.current
      const pot = potQueueRef.current[idx]
      const res = calcPopResult({
        ingredientId: pot.ingredientId,
        pressure: round1(finalPressure),
        uniformity: uniformityRef.current,
        crankCount: crankCountRef.current,
        coalCount: coalCountRef.current,
        steelLevel,
      })

      const feverApplied = feverArmedRef.current
      const earnedCoins = calcPotCoins({
        result: res,
        pot,
        megaphoneLevel,
        candyLevel,
        feverActive: feverApplied,
      })

      let feverUnlockedNow = false
      if (feverApplied) {
        feverArmedRef.current = false
        setFeverArmed(false)
      }
      if (res.isGoodPot) {
        const nextStreak = goodStreakRef.current + 1
        statsRef.current.goodPots += 1
        statsRef.current.maxGoodStreak = Math.max(statsRef.current.maxGoodStreak, nextStreak)
        if (!feverApplied && nextStreak >= FEVER_STREAK_TARGET) {
          goodStreakRef.current = 0
          setGoodStreak(0)
          feverArmedRef.current = true
          setFeverArmed(true)
          feverUnlockedNow = true
        } else {
          goodStreakRef.current = Math.min(FEVER_STREAK_TARGET, nextStreak)
          setGoodStreak(goodStreakRef.current)
        }
      } else {
        goodStreakRef.current = 0
        setGoodStreak(0)
      }

      const st = statsRef.current
      st.completedPots += 1
      st.revenue += earnedCoins
      if (!res.exploded && res.pressure > st.peakPressure) {
        st.peakPressure = res.pressure
      }
      st.titlesSet.add(res.titleId)
      st.neighborsSet.add(pot.neighborId)
      if (!res.exploded && res.titleId !== 'early') {
        st.snacksSet.add(pot.codexSnackId)
      }
      if (rankTitlePriority(res.titleId) >= rankTitlePriority(st.bestTitleId) || st.completedPots === 1) {
        st.bestTitleId = res.titleId
        st.highlightNeighborId = pot.neighborId
        const nb = NEIGHBOR_MAP[pot.neighborId]
        st.highlightQuote = res.isGoodPot
          ? nb.praiseQuotes[st.completedPots % nb.praiseQuotes.length]
          : nb.angryQuotes[0]
      }

      setRoundCoins(st.revenue)
      if (earnedCoins > 0) {
        setCoinBounceSeq((n) => n + 1)
      }
      if (res.exploded) {
        setShakeSeq((n) => n + 1)
      }

      audio.playClip(res.sfx)
      if (res.isLongVibrate) {
        audio.vibrateLong()
      } else {
        audio.vibrateShort()
      }

      setRevealState({
        potIndex: idx,
        result: res,
        earnedCoins,
        feverApplied,
        feverUnlockedNow,
      })
    },
    [audio, candyLevel, megaphoneLevel, steelLevel],
  )

  useDidShow(() => {
    activeRef.current = true
  })
  useDidHide(() => {
    activeRef.current = false
    audio.stopAll()
  })
  useUnload(() => {
    activeRef.current = false
    if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current)
    if (sparkTimerRef.current !== null) clearTimeout(sparkTimerRef.current)
    audio.stopAll()
  })

  // Unified 33ms (~30fps) physics loop synced with outer OpenCard
  useEffect(() => {
    const timer = setInterval(() => {
      if (!activeRef.current || finishedRef.current || phaseRef.current !== 'playing') {
        return
      }

      // Spin inertia
      if (spinVelRef.current > 4) {
        spinAngleRef.current = (spinAngleRef.current + spinVelRef.current * LOOP_DT_SEC) % 360
        spinVelRef.current *= Math.exp(-SPIN_DAMPING_K * LOOP_DT_SEC)
        if (spinVelRef.current < 8) spinVelRef.current = 0
        const nf = angleToFrameIndex(spinAngleRef.current)
        if (nf !== spinFrameRef.current) {
          spinFrameRef.current = nf
          setSpinFrame(nf)
        }
      }

      // Time countdown
      const nextTimeMs = Math.max(0, timeLeftRef.current - LOOP_TICK_MS)
      timeLeftRef.current = nextTimeMs
      setTimeLeftMs(nextTimeMs)

      // Fire decay (buffed by megaphone)
      const nextFire = Math.max(0, fireLevelRef.current - FIRE_DECAY_PER_SEC * fireDecayMult * LOOP_DT_SEC)
      fireLevelRef.current = nextFire
      setFireLevel(nextFire)

      // Scorch timer & uniformity decay (buffed by steel_popper)
      sinceCrankMsRef.current += LOOP_TICK_MS
      const decay = getUniformityDecayPerSec(nextFire, steelLevel)
      const nextUni = Math.max(0, uniformityRef.current - decay * LOOP_DT_SEC)
      uniformityRef.current = nextUni
      setUniformity(nextUni)

      const scorchNow = nextFire >= SCORCH_FIRE_THRESHOLD && sinceCrankMsRef.current > SCORCH_IDLE_MS
      if (scorchNow !== isScorchingRef.current) {
        isScorchingRef.current = scorchNow
        setIsScorching(scorchNow)
      }

      // Pressure rise / cooling (purely controlled by fireLevel!)
      const pot = potQueueRef.current[potIndexRef.current]
      const ing = POPCORN_MAP[pot.ingredientId]
      const rate = getPressureRate(ing, nextFire, pressureRef.current, steelLevel)
      const nextP = Math.max(0, pressureRef.current + rate * LOOP_DT_SEC)
      pressureRef.current = nextP
      setPressure(round1(nextP))

      if (
        scorchNow &&
        !scorchVoicePlayedRef.current &&
        nextTimeMs > WARN_TIME_MS &&
        nextP < WARN_PRESSURE
      ) {
        scorchVoicePlayedRef.current = true
        audio.playClip('sfx_scorch_voice')
      }

      // Warning cue once
      if (!warnPlayedRef.current && (nextP >= WARN_PRESSURE || nextTimeMs <= WARN_TIME_MS)) {
        warnPlayedRef.current = true
        audio.playClip('sfx_warn_voice')
        showToast('快捂耳！要响啦！', 'red')
      }

      // Explosion check
      if (nextP >= 100) {
        concludeCurrentPot(round1(Math.max(100.2, nextP)))
        return
      }

      // 10s countdown auto-pop
      if (nextTimeMs <= 0) {
        concludeCurrentPot(round1(nextP))
      }
    }, LOOP_TICK_MS)

    return () => clearInterval(timer)
  }, [audio, concludeCurrentPot, fireDecayMult, showToast, steelLevel])

  const handleAddCoal = () => {
    if (phaseRef.current !== 'playing') return
    const nextFire = Math.min(100, fireLevelRef.current + COAL_ADD_STEP)
    fireLevelRef.current = nextFire
    setFireLevel(nextFire)
    const nextCoal = coalCountRef.current + 1
    coalCountRef.current = nextCoal
    setCoalCount(nextCoal)
    setSparkSeq((n) => n + 1)
    if (sparkTimerRef.current !== null) clearTimeout(sparkTimerRef.current)
    sparkTimerRef.current = setTimeout(() => {
      setSparkSeq(0)
      sparkTimerRef.current = null
    }, 680)
    audio.playCoal()
    audio.vibrateShort()
    const coalMsg =
      nextFire > 68
        ? `添炭 +${COAL_ADD_STEP} · 烈火飙压`
        : nextFire >= 30
          ? `添炭 +${COAL_ADD_STEP} · 旺火升压`
          : `添炭 +${COAL_ADD_STEP} · 升火回温`
    showToast(coalMsg, 'gold')
  }

  const handleCrank = () => {
    if (phaseRef.current !== 'playing') return
    spinVelRef.current = Math.min(SPIN_MAX_DEG_PER_SEC, spinVelRef.current + SPIN_IMPULSE_DEG_PER_SEC)
    spinAngleRef.current = (spinAngleRef.current + 22.5) % 360
    const nf = angleToFrameIndex(spinAngleRef.current)
    if (nf !== spinFrameRef.current) {
      spinFrameRef.current = nf
      setSpinFrame(nf)
    }

    const nextCranks = crankCountRef.current + 1
    crankCountRef.current = nextCranks
    setCrankCount(nextCranks)
    sinceCrankMsRef.current = 0
    if (isScorchingRef.current) {
      isScorchingRef.current = false
      setIsScorching(false)
    }

    const nextUni = Math.min(100, uniformityRef.current + CRANK_UNIFORMITY_STEP)
    uniformityRef.current = nextUni
    setUniformity(nextUni)

    audio.playCrank()
    audio.vibrateShort()
    showToast(`猛摇 360° · 均匀+${CRANK_UNIFORMITY_STEP}%`, 'gold')
  }

  const handleNextPot = () => {
    if (Date.now() - revealOpenedAtRef.current < 350) return
    const nextIdx = potIndexRef.current + 1
    if (nextIdx >= POTS_PER_SHIFT) {
      finishShift()
      return
    }
    potIndexRef.current = nextIdx
    setPotIndex(nextIdx)
    timeLeftRef.current = ROUND_DURATION_MS
    setTimeLeftMs(ROUND_DURATION_MS)
    pressureRef.current = 0
    setPressure(0)
    fireLevelRef.current = INITIAL_FIRE_LEVEL
    setFireLevel(INITIAL_FIRE_LEVEL)
    uniformityRef.current = 100
    setUniformity(100)
    crankCountRef.current = 0
    setCrankCount(0)
    coalCountRef.current = 0
    setCoalCount(0)
    sinceCrankMsRef.current = 0
    isScorchingRef.current = false
    setIsScorching(false)
    warnPlayedRef.current = false
    scorchVoicePlayedRef.current = false
    setSparkSeq(0)
    setToast(null)
    setRevealState(null)
    phaseRef.current = 'playing'
    setPhase('playing')
    audio.playCrank()
    audio.vibrateShort()
  }

  const currentPot = potQueueRef.current[potIndex]
  const currentNeighbor = NEIGHBOR_MAP[currentPot.neighborId]
  const currentIng = POPCORN_MAP[currentPot.ingredientId]
  const effGoldenMin = getEffectiveGoldenMin(currentIng, steelLevel)
  const fireTier = getFireTier(fireLevel)
  const fireLabel = getFireLabel(fireLevel)
  const firePressureTag = getFirePressureTag(fireLevel)
  const isCooling = fireLevel < 30 && pressure > 0
  const pressureArrow =
    fireLevel > 68 ? '↑↑' : fireLevel >= 30 ? '↑' : pressure > 0 ? '↓' : ''
  const pressureArrowColor = isCooling
    ? '#8DB6D8'
    : fireTier === 'high'
      ? '#FF6B52'
      : '#FFC65C'
  const timeSec = (timeLeftMs / 1000).toFixed(1)
  const isUrgent = timeLeftMs <= 3000 || pressure >= WARN_PRESSURE
  const needleDeg = pressureToAngleDeg(pressure)
  const spinSheetSrc = ASSETS['popper-spin-sheet']

  const auraClass = isScorching
    ? 'pop-coal-aura-scorch'
    : fireTier === 'high'
      ? 'pop-coal-aura-high'
      : fireTier === 'mid'
        ? 'pop-coal-aura-mid'
        : 'pop-coal-aura-low'

  const fireBarColor =
    fireTier === 'high' ? '#FF5A36' : fireTier === 'mid' ? '#FFA838' : '#7FA8C9'
  const uniInt = Math.round(uniformity)
  const uniBarColor = uniInt < 55 ? '#FF5A48' : uniInt < 80 ? '#FFC65C' : '#79D482'
  const coinAnim =
    coinBounceSeq === 0
      ? ''
      : coinBounceSeq % 2 === 1
        ? 'pop-anim-coin-a'
        : 'pop-anim-coin-b'

  const buffTags: string[] = []
  if (megaphoneLevel > 0) buffTags.push(`喇叭Lv.${megaphoneLevel}`)
  if (steelLevel > 0) buffTags.push(`精钢Lv.${steelLevel}`)
  if (candyLevel > 0) buffTags.push(`糖罐Lv.${candyLevel}`)

  return (
    <View className="relative flex w-full flex-1 flex-col justify-between overflow-hidden px-3 pb-3">
      {/* 1. 顶部 HUD (~42px) */}
      <View className="flex h-11 shrink-0 items-center justify-between border-b border-[#FFC65C]/20">
        <View className="flex items-center gap-2">
          <View
            className="pop-iron-btn flex h-7 items-center justify-center rounded-md px-2.5 active:opacity-80"
            onClick={() => {
              if (statsRef.current.completedPots > 0) {
                finishShift()
              } else {
                onExitEarly()
              }
            }}
          >
            <Text className="block text-xs font-medium leading-4 text-[#FFF4E0]">收摊</Text>
          </View>
          <View className="rounded bg-[#3B2618] px-2 py-0.5 border border-[#FFC65C]/30">
            <Text className="pop-font-num block text-xs font-bold leading-4 text-[#FFE08E]">
              第 {potIndex + 1}/{POTS_PER_SHIFT} 炉
            </Text>
          </View>
        </View>

        <View className={`flex items-center gap-1.5 ${coinAnim}`}>
          {feverArmed ? (
            <View className="pop-anim-fever flex items-center gap-0.5 rounded bg-[#FFC65C] px-1.5 py-0.5">
              <Sparkles size={11} color="#241208" strokeWidth={2.5} />
              <Text className="pop-font-num block text-xs font-bold leading-3 text-[#241208]">
                飘香×2
              </Text>
            </View>
          ) : null}
          <View className="h-4 w-4 shrink-0">
            <SafeImage assetId="icon-coin" mode="aspectFit" className="h-full w-full" />
          </View>
          <Text className="pop-font-num pop-brass-num block text-lg font-bold leading-5">
            {roundCoins}
          </Text>
        </View>

        <View
          className="flex h-7 w-7 items-center justify-center rounded-full border border-[#FFC65C]/35 bg-[#2F2016]"
          onClick={onToggleMute}
        >
          {muted ? (
            <VolumeX size={14} color="#FF7864" strokeWidth={2.2} />
          ) : (
            <Volume2 size={14} color="#FFE08E" strokeWidth={2.2} />
          )}
        </View>
      </View>

      {/* 2. 当前街坊点单条 (~58px) */}
      <View className="mt-1.5 flex shrink-0 items-center justify-between gap-2 border-b border-[#FFC65C]/15 pb-1.5">
        <View className="flex min-w-0 flex-1 items-center gap-2">
          <View
            className={`h-11 w-11 shrink-0 overflow-hidden rounded-full border bg-[#261810] ${
              isScorching ? 'border-[#FF6452]/80' : 'border-[#FFC65C]/50'
            }`}
          >
            <SafeImage
              assetId={isScorching ? currentNeighbor.shockedAsset : currentNeighbor.happyAsset}
              mode="aspectFit"
              className="h-full w-full"
              fallbackLabel={currentNeighbor.name}
            />
          </View>
          <View className="min-w-0 flex-1">
            <View className="flex items-center gap-1.5">
              <Text className="pop-font-brand block shrink-0 text-sm font-bold leading-4 text-[#FFF4E0]">
                {currentNeighbor.name}
              </Text>
              <View
                className={`shrink-0 rounded px-1.5 py-0.5 ${
                  currentPot.isCardSpecial
                    ? 'bg-[#FFC65C]/25 border border-[#FFC65C]/65'
                    : 'bg-[#3A271B] border border-[#FFC65C]/30'
                }`}
              >
                <Text className="block text-xs font-semibold leading-3 text-[#FFE08E]">
                  {currentPot.displayName}
                </Text>
              </View>
            </View>
            <Text className="mt-0.5 block truncate text-xs leading-4 text-[#FFE8C6]/72">
              {currentPot.requestQuote}
            </Text>
          </View>
        </View>

        {/* 3连好炉 -> 满巷飘香 Fever */}
        <View className="flex shrink-0 flex-col items-end">
          <Text className="block text-xs font-medium leading-3 text-[#FFE08E]/85">
            {feverArmed ? '本炉翻倍' : `连香 ${goodStreak}/${FEVER_STREAK_TARGET}`}
          </Text>
          <View className="mt-1.5 flex items-center gap-1">
            {[0, 1, 2].map((i) => (
              <View
                key={i}
                className={`h-2 w-4 rounded-full ${
                  feverArmed || goodStreak > i ? 'bg-[#FFC65C]' : 'bg-[#FFF4E0]/18'
                }`}
              />
            ))}
          </View>
        </View>
      </View>

      {/* 3. 上方遥测主行：左侧10秒巨字倒计时 + 右侧116px黄铜气压表 */}
      <View className="mt-1.5 flex shrink-0 items-center justify-between px-1">
        <View className="flex min-w-0 flex-1 flex-col justify-center pr-2">
          <Text className="block text-xs leading-4 text-[#FFE8C6]/62">
            距自动开炮
          </Text>
          <View className="mt-0.5 flex items-baseline gap-2">
            <Text
              className={`pop-font-num block text-4xl font-bold leading-none ${
                isUrgent ? 'pop-anim-warn text-[#FF6452]' : 'pop-brass-num'
              }`}
            >
              {timeSec}s
            </Text>
          </View>
          {isUrgent ? (
            <Text className="pop-anim-warn pop-font-brand mt-1 block text-xs font-bold leading-4 text-[#FF7662]">
              快捂耳！要响啦！
            </Text>
          ) : (
            <Text className="mt-1 block text-xs leading-4 text-[#FFC65C]/85">
              {currentIng.hint}
            </Text>
          )}
          <Text className="pop-font-num mt-0.5 block text-xs leading-4 text-[#FFE8C6]/62">
            黄 {effGoldenMin.toFixed(1)}–{currentIng.goldenMax.toFixed(1)} · 神 {currentIng.godMin.toFixed(1)}
          </Text>
        </View>

        <View className="flex shrink-0 flex-col items-center">
          <View className="relative h-[116px] w-[116px]">
            <SafeImage
              assetId="gauge-dial"
              mode="aspectFit"
              className="h-full w-full"
              fallbackLabel="表盘"
            />
            {/* 纯CSS旋转红针 */}
            <View
              className="pop-needle-pivot pointer-events-none absolute inset-0 flex items-center justify-center"
              style={{ transform: `rotate(${needleDeg.toFixed(1)}deg)` }}
            >
              <View className="pop-needle-shaft -translate-y-[22px]" />
            </View>
            <View className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <View className="h-3 w-3 rounded-full border border-[#FFE08E] bg-[#3B180C]" />
            </View>
          </View>
          <View className="-mt-1 flex items-baseline gap-1">
            <Text
              className={`pop-font-num block text-base font-bold leading-5 ${
                pressure >= WARN_PRESSURE
                  ? 'text-[#FF6452]'
                  : isCooling
                    ? 'text-[#8DB6D8]'
                    : 'text-[#FFE08E]'
              }`}
            >
              {pressure.toFixed(1)}
            </Text>
            {pressureArrow ? (
              <Text
                className="pop-font-num block text-sm font-bold leading-4"
                style={{ color: pressureArrowColor }}
              >
                {pressureArrow}
              </Text>
            ) : null}
            <Text className="block text-xs leading-4 text-[#FFE8C6]/68">气压</Text>
          </View>
        </View>
      </View>

      {/* 4. 正中巨型 3D 旋转黑铁葫芦炉主舞台 (228×228) */}
      <View
        className={`relative my-1 flex w-full flex-1 flex-col items-center justify-center overflow-hidden ${
          shakeSeq > 0 ? 'pop-anim-shake' : ''
        }`}
        onClick={handleCrank}
      >
        {/* 顶部轻提示 / 焦锅强警报 */}
        <View className="pointer-events-none absolute inset-x-0 top-1 z-30 flex flex-col items-center gap-1">
          {isScorching ? (
            <View className="pop-scorch-pill pop-anim-warn rounded-full px-3 py-1">
              <Text className="pop-font-brand block text-xs font-bold leading-4 text-[#FFF4E8]">
                锅底要焦！快摇炉！
              </Text>
            </View>
          ) : toast ? (
            <View
              className={`rounded-full border px-3 py-0.5 ${
                toast.tone === 'red'
                  ? 'border-[#FF7662]/70 bg-[#5C1A12]/88'
                  : 'border-[#FFC65C]/65 bg-[#3D2512]/88'
              }`}
            >
              <Text
                className={`pop-font-brand block text-xs font-bold leading-4 ${
                  toast.tone === 'red' ? 'text-[#FF9E90]' : 'text-[#FFE08E]'
                }`}
              >
                {toast.text}
              </Text>
            </View>
          ) : null}
        </View>

        {/* 炉底动态煤火光晕 */}
        <View
          className={`pointer-events-none absolute bottom-5 h-32 w-64 rounded-full ${auraClass} pop-anim-coal`}
        />

        {/* 高对比焦锅浓烟（深煤底上清晰可见） */}
        {isScorching ? (
          <View className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <View className="pop-scorch-puff pop-anim-smoke-a absolute -translate-x-10 -translate-y-4 h-12 w-12" />
            <View className="pop-scorch-puff-dark pop-anim-smoke-b absolute translate-x-6 -translate-y-6 h-14 w-14" />
            <View className="pop-scorch-puff pop-anim-smoke-c absolute -translate-x-2 -translate-y-12 h-11 w-11" />
            <View className="pop-scorch-puff-dark pop-anim-smoke-a absolute translate-x-12 translate-y-1 h-9 w-9" />
          </View>
        ) : null}

        {/* 添炭火花粒子 */}
        {sparkSeq > 0 ? (
          <View
            key={sparkSeq}
            className="pointer-events-none absolute bottom-14 z-20 flex items-center justify-center"
          >
            <View
              className="pop-ember-spark absolute h-2.5 w-2.5"
              style={{ animation: 'popSparkLeft 620ms ease-out forwards' }}
            />
            <View
              className="pop-ember-spark absolute h-3 w-3"
              style={{ animation: 'popSparkCenter 680ms ease-out forwards' }}
            />
            <View
              className="pop-ember-spark absolute h-2 w-2"
              style={{ animation: 'popSparkRight 600ms ease-out forwards' }}
            />
          </View>
        ) : null}

        {/* 16帧 Blender 3D 朝前摇把旋转精灵图 (228×228) */}
        <View
          className={`shop-popper-sprite relative z-10 h-[228px] w-[228px] shrink-0 spin-f${spinFrame}`}
          style={
            spinSheetSrc
              ? { backgroundImage: `url("${spinSheetSrc}")` }
              : undefined
          }
        />
      </View>

      {/* 5. 双进度条：炭火档位 + 受热均匀度 */}
      <View className="grid shrink-0 grid-cols-2 gap-3 pb-2">
        <View className="flex flex-col">
          <View className="flex items-center justify-between">
            <Text className="block text-xs font-semibold leading-4" style={{ color: fireBarColor }}>
              炭火 · {firePressureTag}
            </Text>
            <Text className="pop-font-num block text-xs font-bold leading-4" style={{ color: fireBarColor }}>
              {Math.round(fireLevel)}%
            </Text>
          </View>
          <View className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#FFF4E0]/14">
            <View
              className="h-full rounded-full"
              style={{
                width: `${Math.max(4, Math.min(100, Math.round(fireLevel)))}%`,
                backgroundColor: fireBarColor,
              }}
            />
          </View>
        </View>

        <View className="flex flex-col">
          <View className="flex items-center justify-between">
            <Text className="block text-xs font-semibold leading-4 text-[#FFE8C6]/82">
              受热均匀 · 摇{crankCount}次
            </Text>
            <Text className="pop-font-num block text-xs font-bold leading-4" style={{ color: uniBarColor }}>
              {uniInt}%
            </Text>
          </View>
          <View className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#FFF4E0]/14">
            <View
              className="h-full rounded-full"
              style={{
                width: `${Math.max(2, Math.min(100, uniInt))}%`,
                backgroundColor: uniBarColor,
              }}
            />
          </View>
        </View>
      </View>

      {/* 6. 极简双键操作栏（无手动开炮键） */}
      <View className="grid shrink-0 grid-cols-2 gap-2.5">
        <Button
          className="pop-iron-btn pop-font-brand flex h-14 items-center justify-center gap-1.5 rounded-xl py-0 active:opacity-80"
          onClick={handleAddCoal}
        >
          <Flame size={19} color={fireBarColor} strokeWidth={2.4} />
          <View className="flex flex-col items-start">
            <Text className="pop-font-brand block text-base font-bold leading-5 text-[#FFF4E0]">
              添炭加火
            </Text>
            <Text className="block text-xs leading-3" style={{ color: fireBarColor }}>
              当前{fireLabel}
            </Text>
          </View>
        </Button>

        <Button
          className="pop-cta-red pop-font-brand flex h-14 items-center justify-center gap-1.5 rounded-xl border-0 py-0 active:opacity-85"
          onClick={handleCrank}
        >
          <RotateCw size={19} color="#FFF7E8" strokeWidth={2.5} />
          <Text className="pop-font-brand block text-base font-bold leading-5 text-[#FFF7E8]">
            猛摇转炉
          </Text>
          {crankCount > 0 ? (
            <View className="rounded bg-[#241208]/45 px-1.5 py-0.5">
              <Text className="pop-font-num block text-xs font-bold leading-3 text-[#FFE8B8]">
                ×{crankCount}
              </Text>
            </View>
          ) : null}
        </Button>
      </View>

      {/* 7. 单行装备加成与操作提示条 */}
      <View className="mt-1.5 flex shrink-0 items-center justify-center gap-2">
        <Text className="block truncate text-xs leading-4 text-[#FFE8C6]/62">
          {buffTags.length > 0
            ? `${buffTags.join(' · ')} · 10秒到点自动开炮`
            : '点炉身或按钮都能转 · 10秒到点自动开炮'}
        </Text>
      </View>

      {/* ===== 每炉自动开炮 / 炸炉 结算揭晓浮层（仅右上角 × 可关闭，防底栏误触） ===== */}
      {phase === 'reveal' && revealState ? (
        <View className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-[#120C08]/94 px-4">
          <View className="pop-anim-reveal relative flex w-full max-w-[340px] flex-col items-center rounded-2xl border border-[#FFC65C]/45 bg-[#1D130D] px-4 pb-4 pt-5 shadow-2xl">
            <View
              className="absolute right-3 top-3 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-[#FFC65C]/70 bg-[#3B2618] active:opacity-80"
              ariaLabel="关闭结算卡片"
              onClick={handleNextPot}
            >
              <X size={18} color="#FFF4E0" strokeWidth={2.6} />
            </View>

            <View className="rounded-full border border-[#FFC65C]/35 bg-[#2B1D14] px-3 py-0.5">
              <Text className="pop-font-num block text-xs font-semibold leading-4 text-[#FFE08E]">
                第 {revealState.potIndex + 1}/{POTS_PER_SHIFT} 炉 · {potQueueRef.current[revealState.potIndex].displayName}
              </Text>
            </View>

            <View className="mt-3 flex items-center justify-center gap-3">
              <View className="h-28 w-28 shrink-0">
                <SafeImage
                  assetId={revealState.result.basketAsset}
                  mode="aspectFit"
                  className="h-full w-full"
                  fallbackLabel="结果竹匾"
                />
              </View>
              <View
                className={`relative h-24 w-24 shrink-0 overflow-hidden rounded-full border-2 bg-[#261810] ${
                  revealState.result.mood === 'happy'
                    ? 'border-[#FFC65C]/65'
                    : 'border-[#FF6B5B]/70'
                }`}
              >
                <SafeImage
                  assetId={revealState.result.neighborAsset}
                  mode="aspectFit"
                  className="h-full w-full"
                  fallbackLabel={currentNeighbor.name}
                />
              </View>
            </View>

            <View className="mt-2">
              <TitleBanner title={revealState.result.titleName} size="md" />
            </View>

            <View
              className={`mt-2.5 w-full rounded-lg border px-3 py-2 text-center ${
                revealState.result.exploded
                  ? 'border-[#FF6452]/55 bg-[#3D1510]/85'
                  : revealState.result.isGoodPot
                    ? 'border-[#FFC65C]/55 bg-[#362211]/85'
                    : 'border-[#FFC65C]/25 bg-[#261B14]/85'
              }`}
            >
              <Text className="pop-font-num block text-xs font-bold leading-5 text-[#FFE8C6]">
                {revealState.result.headline}
              </Text>
            </View>

            <View className="mt-2 flex flex-wrap items-center justify-center gap-2">
              <View className="rounded-full bg-[#FFC65C] px-2.5 py-0.5">
                <Text className="pop-font-num block text-xs font-bold leading-4 text-[#241208]">
                  {revealState.result.score}分
                </Text>
              </View>
              <View className="rounded-full border border-[#FFC65C]/40 bg-[#2C1E15] px-2.5 py-0.5">
                <Text className="pop-font-num block text-xs font-bold leading-4 text-[#FFE8B8]">
                  熟度 {revealState.result.donenessScore}/65 · 均匀 {revealState.result.uniformityScore}/35
                </Text>
              </View>
            </View>
            <Text className="mt-1 block text-xs leading-4 text-[#FFE8C6]/68">
              {revealState.result.donenessLabel} · {revealState.result.uniformityLabel}
            </Text>

            <View className="mt-2.5 flex items-center justify-center gap-2">
              <View className="h-5 w-5 shrink-0">
                <SafeImage assetId="icon-coin" mode="aspectFit" className="h-full w-full" />
              </View>
              <Text className="pop-font-num pop-brass-num block text-3xl font-bold leading-9">
                +{revealState.earnedCoins}
              </Text>
              <Text className="block text-sm leading-5 text-[#FFE8C6]/80">铝币</Text>
              {revealState.feverApplied ? (
                <View className="rounded bg-[#FFC65C] px-1.5 py-0.5">
                  <Text className="pop-font-num block text-xs font-bold leading-4 text-[#241208]">
                    满巷飘香×2
                  </Text>
                </View>
              ) : null}
            </View>

            {revealState.feverUnlockedNow ? (
              <Text className="mt-1 block text-xs font-bold leading-4 text-[#FFC65C]">
                连出3炉好锅！下一炉激活「满巷飘香」赏钱翻倍
              </Text>
            ) : null}

            <Text className="mt-2 block px-2 text-center text-xs leading-5 text-[#FFE8C6]/78">
              {revealState.result.quote}
            </Text>

            <View className="mt-4 w-full rounded-xl border border-[#FFC65C]/22 bg-[#2A1C13]/80 px-3 py-2.5 text-center">
              <Text className="block text-xs font-medium leading-4 text-[#FFE8C6]/78">
                {revealState.potIndex + 1 >= POTS_PER_SHIFT
                  ? '点击右上角 × 关闭卡片 · 查看本场收摊结算'
                  : `点击右上角 × 关闭卡片 · 进入第 ${revealState.potIndex + 2}/${POTS_PER_SHIFT} 炉`}
              </Text>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  )
}
