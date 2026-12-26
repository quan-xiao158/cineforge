import { Text, View } from '@tarojs/components'
import { useDidHide, useDidShow, useUnload } from '@tarojs/taro'
import { Button } from '@open-dy/vibecoding-sdk-taro/ui/button'
import { Check, Flame, Volume2, VolumeX } from '@open-dy/lucide-taro'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ASSETS } from '@/assets/manifest'
import { SafeImage } from '@/components/safe-image'
import type { ShiftSummary } from '@/components/settlement-view'
import {
  NEIGHBOR_MAP,
  ORDER_ITEM_LABEL,
  POPCORN_INGREDIENTS,
  POPCORN_MAP,
  SHIFT_DURATION_SEC,
  SNACK_MAP,
  createOrderPool,
  evalPopInShop,
  pressureToAngleDeg,
  round1,
  type IngredientId,
  type NeighborId,
  type OrderItemKey,
  type SnackId,
  type TitleId,
} from '@/data/game-config'
import type { ShopAudioManager } from '@/lib/audio'
import type { ShopSave } from '@/lib/storage'

interface ActiveOrder {
  uid: number
  neighborId: NeighborId
  needs: OrderItemKey[]
  patienceLeft: number
  maxPatience: number
  status: 'waiting' | 'happy' | 'angry'
  statusTimer: number
  lastText: string
}

interface StockTray {
  corn: number
  rice: number
  ricecake: number
  sausage: number
  maltsugar: number
}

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

const TICK_MS = 100
const TICK_SEC = TICK_MS / 1000
const FEVER_TARGET = 5
const FEVER_DURATION = 8

export function PlayStage({
  save,
  audio,
  muted,
  onToggleMute,
  onFinishShift,
  onExitEarly,
}: PlayStageProps) {
  const megaphoneMult = 1 + save.upgrades.megaphone * 0.12
  const steelSurgeMult = Math.max(0.7, 1 - save.upgrades.steel_popper * 0.1)
  const candyCoinMult = 1 + save.upgrades.candy_tin * 0.15

  const poolRef = useRef(createOrderPool())
  const poolCursorRef = useRef(0)
  const uidRef = useRef(1)
  const activeRef = useRef(true)
  const finishedRef = useRef(false)
  const warnPlayedRef = useRef(false)

  const spawnOrder = useCallback((): ActiveOrder => {
    const pool = poolRef.current
    const bp = pool[poolCursorRef.current % pool.length]
    poolCursorRef.current += 1
    const def = NEIGHBOR_MAP[bp.neighborId]
    const maxPatience = Math.round(def.patience * megaphoneMult)
    return {
      uid: uidRef.current++,
      neighborId: bp.neighborId,
      needs: bp.needs,
      patienceLeft: maxPatience,
      maxPatience,
      status: 'waiting',
      statusTimer: 0,
      lastText: '',
    }
  }, [megaphoneMult])

  const [timeLeft, setTimeLeft] = useState(SHIFT_DURATION_SEC)
  const [roundCoins, setRoundCoins] = useState(0)
  const [coinBounceSeq, setCoinBounceSeq] = useState(0)
  const [combo, setCombo] = useState(0)
  const [feverStreak, setFeverStreak] = useState(0)
  const [feverLeft, setFeverLeft] = useState(0)
  const [banner, setBanner] = useState<{ text: string; tone: 'gold' | 'green' | 'red' } | null>(null)

  const [orders, setOrders] = useState<ActiveOrder[]>(() => [spawnOrder(), spawnOrder()])
  const [stock, setStock] = useState<StockTray>({
    corn: 0,
    rice: 0,
    ricecake: 0,
    sausage: 0,
    maltsugar: 0,
  })

  // Station 1: Popcorn Popper (3D 16-frame rotating stove + fire boost)
  const [ingredientId, setIngredientId] = useState<IngredientId>('corn')
  const [pressure, setPressure] = useState(0)
  const [crankCount, setCrankCount] = useState(0)
  const [coalBoost, setCoalBoost] = useState(0)
  const [spinFrame, setSpinFrame] = useState(0)

  // Station 2: Roller Sausage Machine (0..100, ready at 68..96)
  const [sausageRunning, setSausageRunning] = useState(false)
  const [sausageHeat, setSausageHeat] = useState(0)

  // Station 3: Malt-Sugar Jar (0..2 spins -> 3 completes 1 stick)
  const [maltSpins, setMaltSpins] = useState(0)

  const ordersRef = useRef(orders)
  const stockRef = useRef(stock)
  const ingredientRef = useRef(ingredientId)
  const pressureRef = useRef(0)
  const crankCountRef = useRef(0)
  const coalBoostRef = useRef(0)
  const spinAngleRef = useRef(0)
  const spinVelRef = useRef(0)
  const spinFrameRef = useRef(0)
  const sausageRunningRef = useRef(false)
  const sausageHeatRef = useRef(0)
  const feverLeftRef = useRef(0)
  const timeLeftRef = useRef(SHIFT_DURATION_SEC)
  const comboRef = useRef(0)
  const feverStreakRef = useRef(0)
  const maltSpinsRef = useRef(0)

  const statsRef = useRef({
    revenue: 0,
    servedCount: 0,
    missedCount: 0,
    maxCombo: 0,
    popCount: 0,
    peakPressure: 0,
    bestTitleId: 'shy' as TitleId,
    highlightNeighborId: 'grandpa' as NeighborId,
    highlightQuote: '放学铃响，巷口香飘三条街！',
    snacksSet: new Set<SnackId>(),
    neighborsSet: new Set<NeighborId>(),
    titlesSet: new Set<TitleId>(),
  })

  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const showBanner = useCallback((text: string, tone: 'gold' | 'green' | 'red') => {
    if (bannerTimerRef.current !== null) {
      clearTimeout(bannerTimerRef.current)
    }
    setBanner({ text, tone })
    bannerTimerRef.current = setTimeout(() => {
      setBanner(null)
      bannerTimerRef.current = null
    }, 1800)
  }, [])

  const finishShift = useCallback(() => {
    if (finishedRef.current) return
    finishedRef.current = true
    if (bannerTimerRef.current !== null) {
      clearTimeout(bannerTimerRef.current)
    }
    const st = statsRef.current
    const newSnacks = Array.from(st.snacksSet).filter((id) => !save.codex.snacks.includes(id))
    const newNeighbors = Array.from(st.neighborsSet).filter(
      (id) => !save.codex.neighbors.includes(id),
    )
    const earnedTitles = Array.from(st.titlesSet)
    const titleId = earnedTitles.length > 0 ? st.bestTitleId : 'shy'

    onFinishShift(
      {
        revenue: st.revenue,
        servedCount: st.servedCount,
        missedCount: st.missedCount,
        maxCombo: st.maxCombo,
        popCount: st.popCount,
        peakPressure: round1(st.peakPressure),
        bestTitleId: titleId,
        highlightNeighborId: st.highlightNeighborId,
        highlightQuote: st.highlightQuote,
        newSnacks,
        newNeighbors,
        isNewTitle: !save.titles.includes(titleId),
        isNewBest: st.revenue > save.bestRevenue && st.revenue > 0,
      },
      Array.from(st.snacksSet),
      Array.from(st.neighborsSet),
      earnedTitles,
    )
  }, [onFinishShift, save.bestRevenue, save.codex.neighbors, save.codex.snacks, save.titles])

  const rankTitlePriority = (id: TitleId): number => {
    const order: Record<TitleId, number> = {
      god: 6,
      master: 5,
      shy: 4,
      uneven: 3,
      early: 2,
      explode: 1,
    }
    return order[id]
  }

  const recordPop = useCallback(
    (ingId: IngredientId, finalP: number, cranks: number, withSugar: boolean) => {
      const ev = evalPopInShop({
        ingredientId: ingId,
        pressure: finalP,
        crankCount: cranks,
        sugarUsed: withSugar,
        steelLevel: save.upgrades.steel_popper,
      })

      const st = statsRef.current
      st.popCount += 1
      if (finalP < 100 && finalP > st.peakPressure) {
        st.peakPressure = finalP
      }
      st.titlesSet.add(ev.titleId)
      if (rankTitlePriority(ev.titleId) >= rankTitlePriority(st.bestTitleId)) {
        st.bestTitleId = ev.titleId
      }

      audio.playClip(ev.sfx)
      if (ev.longVibrate) {
        audio.vibrateLong()
      } else {
        audio.vibrateShort()
      }

      // Reset popper (keep Fever lock at 99!)
      warnPlayedRef.current = false
      crankCountRef.current = 0
      coalBoostRef.current = 0
      const resetP = feverLeftRef.current > 0 ? 99.0 : 0
      pressureRef.current = resetP
      setCrankCount(0)
      setCoalBoost(0)
      setPressure(resetP)

      if (ev.quality === 'bad') {
        showBanner(ev.label, 'red')
        if (ev.titleId === 'explode') {
          comboRef.current = 0
          feverStreakRef.current = 0
          setCombo(0)
          setFeverStreak(0)
        }
        return
      }

      st.snacksSet.add(ingId)
      const nextStock: StockTray = {
        ...stockRef.current,
        [ingId]: stockRef.current[ingId] + 1,
      }
      stockRef.current = nextStock
      setStock(nextStock)
      showBanner(`${ev.label} +1进盘`, ev.quality === 'god' ? 'gold' : 'green')
    },
    [audio, save.upgrades.steel_popper, showBanner],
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
    if (bannerTimerRef.current !== null) {
      clearTimeout(bannerTimerRef.current)
    }
    audio.stopAll()
  })

  // Main 100ms game loop
  useEffect(() => {
    const timer = setInterval(() => {
      if (!activeRef.current || finishedRef.current) return

      // Shift countdown
      const nextTime = Math.max(0, timeLeftRef.current - TICK_SEC)
      timeLeftRef.current = nextTime
      setTimeLeft(nextTime)
      if (nextTime <= 0) {
        finishShift()
        return
      }

      // Fever countdown
      const isFever = feverLeftRef.current > 0
      if (isFever) {
        const nf = Math.max(0, feverLeftRef.current - TICK_SEC)
        feverLeftRef.current = nf
        setFeverLeft(nf)
      }

      // Station 1: Smooth 3D crank inertia spin
      if (spinVelRef.current > 4) {
        spinAngleRef.current = (spinAngleRef.current + spinVelRef.current * TICK_SEC) % 360
        spinVelRef.current *= Math.exp(-1.5 * TICK_SEC)
        if (spinVelRef.current < 8) spinVelRef.current = 0
        const nf = ((Math.round(spinAngleRef.current / 22.5) % 16) + 16) % 16
        if (nf !== spinFrameRef.current) {
          spinFrameRef.current = nf
          setSpinFrame(nf)
        }
      }

      // Station 1: Pressure (accelerated by coal boost)
      if (coalBoostRef.current > 0) {
        const nextCoal = Math.max(0, coalBoostRef.current - 12 * TICK_SEC)
        coalBoostRef.current = nextCoal
        setCoalBoost(Math.round(nextCoal))
      }

      if (feverLeftRef.current > 0) {
        if (pressureRef.current !== 99.0) {
          pressureRef.current = 99.0
          setPressure(99.0)
        }
      } else {
        const ing = POPCORN_MAP[ingredientRef.current]
        const coalMult = 1 + (coalBoostRef.current / 100) * 0.75
        const rate =
          (pressureRef.current >= ing.surgeAt
            ? ing.rateFast * steelSurgeMult
            : ing.rateSlow) * coalMult
        const nextP = pressureRef.current + rate * TICK_SEC
        if (!warnPlayedRef.current && nextP >= 88 && nextP < 100) {
          warnPlayedRef.current = true
          audio.playClip('sfx_warn_voice')
          showBanner('快捂耳！要响啦！', 'red')
        }
        if (nextP >= 100) {
          recordPop(
            ingredientRef.current,
            round1(Math.max(100.2, nextP)),
            crankCountRef.current,
            coalBoostRef.current >= 25,
          )
        } else {
          pressureRef.current = nextP
          setPressure(round1(nextP))
        }
      }

      // Station 2: Roller Sausage
      if (sausageRunningRef.current) {
        const ns = sausageHeatRef.current + 26 * TICK_SEC
        if (ns >= 100) {
          sausageRunningRef.current = false
          sausageHeatRef.current = 0
          setSausageRunning(false)
          setSausageHeat(0)
          showBanner('烤肠糊啦，重新烤一根', 'red')
        } else {
          sausageHeatRef.current = ns
          setSausageHeat(Math.round(ns))
        }
      }

      // Queue patience
      const curOrders = ordersRef.current
      let updated = false
      const nextOrders: ActiveOrder[] = []
      for (const ord of curOrders) {
        if (ord.status === 'waiting') {
          const left = Math.max(0, ord.patienceLeft - TICK_SEC)
          if (left <= 0) {
            updated = true
            statsRef.current.missedCount += 1
            const nb = NEIGHBOR_MAP[ord.neighborId]
            statsRef.current.highlightNeighborId = ord.neighborId
            statsRef.current.highlightQuote = nb.angryQuotes[0]
            comboRef.current = 0
            feverStreakRef.current = 0
            setCombo(0)
            setFeverStreak(0)
            showBanner(`${nb.name}等不及先走啦`, 'red')
            nextOrders.push({
              ...ord,
              patienceLeft: 0,
              status: 'angry',
              statusTimer: 1.0,
              lastText: '等太久先走啦',
            })
          } else {
            updated = true
            nextOrders.push({ ...ord, patienceLeft: left })
          }
        } else {
          updated = true
          const timerLeft = ord.statusTimer - TICK_SEC
          if (timerLeft > 0) {
            nextOrders.push({ ...ord, statusTimer: timerLeft })
          } else {
            nextOrders.push(spawnOrder())
          }
        }
      }
      if (updated) {
        ordersRef.current = nextOrders
        setOrders(nextOrders)
      }
    }, TICK_MS)

    return () => clearInterval(timer)
  }, [audio, finishShift, recordPop, showBanner, spawnOrder, steelSurgeMult])

  // Actions
  const triggerSpin = () => {
    spinVelRef.current = Math.min(1200, spinVelRef.current + 520)
    spinAngleRef.current = (spinAngleRef.current + 22.5) % 360
    const nf = ((Math.round(spinAngleRef.current / 22.5) % 16) + 16) % 16
    if (nf !== spinFrameRef.current) {
      spinFrameRef.current = nf
      setSpinFrame(nf)
    }
  }

  const handleCrank = () => {
    triggerSpin()
    if (feverLeftRef.current > 0) {
      crankCountRef.current += 1
      setCrankCount(crankCountRef.current)
      audio.playCrank()
      audio.vibrateShort()
      return
    }
    const nextP = pressureRef.current + 5.5
    const nextCranks = crankCountRef.current + 1
    crankCountRef.current = nextCranks
    setCrankCount(nextCranks)
    audio.playCrank()
    audio.vibrateShort()
    if (!warnPlayedRef.current && nextP >= 88 && nextP < 100) {
      warnPlayedRef.current = true
      audio.playClip('sfx_warn_voice')
      showBanner('快捂耳！要响啦！', 'red')
    }
    if (nextP >= 100) {
      recordPop(ingredientRef.current, round1(nextP), nextCranks, coalBoostRef.current >= 25)
    } else {
      pressureRef.current = nextP
      setPressure(round1(nextP))
    }
  }

  const handleAddCoal = () => {
    const nextCoal = Math.min(100, coalBoostRef.current + 35)
    coalBoostRef.current = nextCoal
    setCoalBoost(Math.round(nextCoal))
    audio.playCoal()
    audio.vibrateShort()
    showBanner(nextCoal >= 70 ? '添炭烈火！气压狂飙' : '添炭加火 · 升温加快', 'gold')
  }

  const handlePop = () => {
    const effCranks = feverLeftRef.current > 0 ? Math.max(3, crankCountRef.current) : crankCountRef.current
    recordPop(ingredientRef.current, round1(pressureRef.current), effCranks, coalBoostRef.current >= 25)
  }

  const handleSwitchIngredient = (id: IngredientId) => {
    if (id === ingredientRef.current) return
    ingredientRef.current = id
    setIngredientId(id)
    if (feverLeftRef.current <= 0) {
      pressureRef.current = 0
      crankCountRef.current = 0
      coalBoostRef.current = 0
      setPressure(0)
      setCrankCount(0)
      setCoalBoost(0)
      warnPlayedRef.current = false
    }
  }

  const handleSausageAction = () => {
    if (!sausageRunningRef.current) {
      sausageRunningRef.current = true
      sausageHeatRef.current = 0
      setSausageRunning(true)
      setSausageHeat(0)
      audio.vibrateShort()
      return
    }
    if (sausageHeatRef.current >= 68) {
      sausageRunningRef.current = false
      sausageHeatRef.current = 0
      setSausageRunning(false)
      setSausageHeat(0)
      statsRef.current.snacksSet.add('sausage')
      const nextStock: StockTray = {
        ...stockRef.current,
        sausage: stockRef.current.sausage + 1,
      }
      stockRef.current = nextStock
      setStock(nextStock)
      audio.playCrank()
      audio.vibrateShort()
      showBanner('滚轮烤肠滋滋出炉 +1', 'green')
    } else {
      showBanner('再烤一会儿到 68% 更脆', 'gold')
    }
  }

  const handleMaltSpin = () => {
    audio.vibrateShort()
    const next = maltSpinsRef.current + 1
    if (next >= 3) {
      maltSpinsRef.current = 0
      setMaltSpins(0)
      statsRef.current.snacksSet.add('maltsugar')
      const nextStock: StockTray = {
        ...stockRef.current,
        maltsugar: stockRef.current.maltsugar + 1,
      }
      stockRef.current = nextStock
      setStock(nextStock)
      audio.playCrank()
      showBanner('麦芽糖缠好啦 +1', 'green')
    } else {
      maltSpinsRef.current = next
      setMaltSpins(next)
    }
  }

  const canServeOrder = (ord: ActiveOrder, tray: StockTray): boolean => {
    if (ord.status !== 'waiting') return false
    const needMap: Record<string, number> = {}
    for (const k of ord.needs) {
      needMap[k] = (needMap[k] || 0) + 1
    }
    return Object.entries(needMap).every(
      ([k, cnt]) => (tray[k as OrderItemKey] || 0) >= cnt,
    )
  }

  const handleServeOrder = (orderUid: number) => {
    const target = ordersRef.current.find((o) => o.uid === orderUid)
    if (!target || target.status !== 'waiting') return
    if (!canServeOrder(target, stockRef.current)) {
      showBanner('备餐盘还缺单里的零食哦', 'red')
      return
    }

    // Deduct stock
    const nextTray: StockTray = { ...stockRef.current }
    let baseSum = 0
    for (const k of target.needs) {
      nextTray[k] = Math.max(0, nextTray[k] - 1)
      baseSum += SNACK_MAP[k].price
    }
    stockRef.current = nextTray
    setStock(nextTray)

    // Unlock card bonus value silently on popcorn if unlocked
    if (save.cardUnlocked && target.needs.some((k) => k === 'corn' || k === 'ricecake')) {
      baseSum += 8
    }

    const nb = NEIGHBOR_MAP[target.neighborId]
    const feverMult = feverLeftRef.current > 0 ? 2 : 1
    const payout = Math.round(baseSum * (1 + nb.tipBonus) * candyCoinMult * feverMult)

    const st = statsRef.current
    st.revenue += payout
    st.servedCount += 1
    st.neighborsSet.add(target.neighborId)
    st.highlightNeighborId = target.neighborId
    st.highlightQuote = nb.praiseQuotes[st.servedCount % nb.praiseQuotes.length]

    const nextCombo = comboRef.current + 1
    comboRef.current = nextCombo
    st.maxCombo = Math.max(st.maxCombo, nextCombo)
    setCombo(nextCombo)
    setRoundCoins((c) => c + payout)
    setCoinBounceSeq((s) => s + 1)
    audio.vibrateShort()

    const nextStreak = feverStreakRef.current + 1
    if (feverLeftRef.current <= 0 && nextStreak >= FEVER_TARGET) {
      feverStreakRef.current = 0
      setFeverStreak(0)
      feverLeftRef.current = FEVER_DURATION
      setFeverLeft(FEVER_DURATION)
      pressureRef.current = 99.0
      setPressure(99.0)
      audio.vibrateLong()
      audio.playClip('sfx_pop_god')
      showBanner(`放学狂欢 FEVER！+${payout}币 · 锁99翻倍`, 'gold')
    } else {
      const updatedStreak = feverLeftRef.current > 0 ? 0 : nextStreak
      feverStreakRef.current = updatedStreak
      setFeverStreak(updatedStreak)
      showBanner(`${nb.name}超开心 +${payout}铝币`, 'green')
    }

    const nextOrders = ordersRef.current.map((o) =>
      o.uid === orderUid
        ? {
            ...o,
            status: 'happy' as const,
            statusTimer: 0.9,
            lastText: `真香！+${payout}币`,
          }
        : o,
    )
    ordersRef.current = nextOrders
    setOrders(nextOrders)
  }

  const isFever = feverLeft > 0
  const ing = POPCORN_MAP[ingredientId]
  const needleDeg = pressureToAngleDeg(pressure)
  const spinSheetSrc = ASSETS['popper-spin-sheet']
  const coinAnim =
    coinBounceSeq === 0
      ? ''
      : coinBounceSeq % 2 === 1
        ? 'pop-anim-coin-a'
        : 'pop-anim-coin-b'

  return (
    <View className="flex w-full flex-1 flex-col px-3 pb-4">
      {/* 顶部 HUD */}
      <View className="flex items-center justify-between border-b border-[#FFC65C]/20 py-2">
        <View className="flex items-center gap-2">
          <View
            className="pop-iron-btn flex h-7 items-center justify-center rounded-md px-2.5 active:opacity-80"
            onClick={() => {
              if (statsRef.current.servedCount > 0 || statsRef.current.popCount > 0) {
                finishShift()
              } else {
                onExitEarly()
              }
            }}
          >
            <Text className="block text-xs font-medium text-[#FFF4E0]">收摊</Text>
          </View>
          <Text
            className={`pop-font-num block text-base font-bold leading-5 ${
              timeLeft <= 10 ? 'text-[#FF6B5B]' : 'text-[#FFE08E]'
            }`}
          >
            {Math.ceil(timeLeft)}s
          </Text>
        </View>

        <View className={`flex items-center gap-1 ${coinAnim}`}>
          <View className="h-4 w-4 shrink-0">
            <SafeImage assetId="icon-coin" mode="aspectFit" className="h-full w-full" />
          </View>
          <Text className="pop-font-num pop-brass-num block text-lg font-bold leading-5">
            {roundCoins}
          </Text>
          {combo > 1 ? (
            <View className="ml-1 bg-[#D93022] px-1.5 py-0.5">
              <Text className="pop-font-num block text-xs font-bold leading-3 text-[#FFF4E0]">
                ×{combo}
              </Text>
            </View>
          ) : null}
        </View>

        <View className="flex items-center gap-2">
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
      </View>

      {/* Fever 狂欢进度条 / 反馈条 */}
      <View className="mt-1.5 flex items-center justify-between gap-2 border-b border-[#FFC65C]/15 pb-1.5">
        {isFever ? (
          <View className="flex items-center gap-1 rounded-sm bg-[#FFC65C] px-2 py-0.5">
            <Flame size={12} color="#241208" strokeWidth={2.5} />
            <Text className="pop-font-num block text-xs font-bold leading-4 text-[#241208]">
              放学狂欢 FEVER {feverLeft.toFixed(1)}s · 锁99双倍
            </Text>
          </View>
        ) : (
          <View className="flex items-center gap-1.5">
            <Text className="block text-xs leading-4 text-[#FFE8C6]/70">
              狂欢 {feverStreak}/{FEVER_TARGET}
            </Text>
            <View className="flex gap-1">
              {[0, 1, 2, 3, 4].map((idx) => (
                <View
                  key={idx}
                  className={`h-1.5 w-3 rounded-full ${
                    feverStreak > idx ? 'bg-[#FFC65C]' : 'bg-[#FFF4E0]/18'
                  }`}
                />
              ))}
            </View>
          </View>
        )}

        {banner ? (
          <Text
            className={`pop-font-brand block truncate text-xs font-bold leading-4 ${
              banner.tone === 'gold'
                ? 'text-[#FFE08E]'
                : banner.tone === 'green'
                  ? 'text-[#79D482]'
                  : 'text-[#FF6B5B]'
            }`}
          >
            {banner.text}
          </Text>
        ) : (
          <Text className="block truncate text-xs leading-4 text-[#FFE8C6]/55">
            凑齐单子点街坊出餐
          </Text>
        )}
      </View>

      {/* 街坊点单队列（最多 2 人并行） */}
      <View className="mt-2 grid grid-cols-2 gap-2">
        {orders.map((ord) => {
          const nb = NEIGHBOR_MAP[ord.neighborId]
          const ratio = ord.patienceLeft / Math.max(1, ord.maxPatience)
          const ready = canServeOrder(ord, stock)
          const isShocked = ord.status === 'angry' || (ord.status === 'waiting' && ratio < 0.28)
          const barColor = ratio > 0.5 ? '#79D482' : ratio > 0.25 ? '#FFC23D' : '#FF5542'
          const moodAnim =
            ord.status === 'happy'
              ? 'pop-anim-happy'
              : ord.status === 'angry'
                ? 'pop-anim-angry'
                : ''

          return (
            <View
              key={ord.uid}
              className={`border px-2 pb-1.5 pt-1.5 ${moodAnim} ${
                ready
                  ? 'border-[#79D482] bg-[#1E3320]/70'
                  : 'border-[#FFC65C]/25 bg-[#2A1D15]/75'
              }`}
              onClick={() => handleServeOrder(ord.uid)}
            >
              <View className="flex items-center gap-2">
                <View className="h-10 w-10 shrink-0">
                  <SafeImage
                    assetId={isShocked ? nb.shockedAsset : nb.happyAsset}
                    mode="aspectFit"
                    className="h-full w-full"
                    fallbackLabel={nb.name}
                  />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="pop-font-brand block truncate text-xs font-bold leading-4 text-[#FFF4E0]">
                    {nb.name}
                  </Text>
                  {ord.status === 'waiting' ? (
                    <View className="mt-0.5 flex flex-wrap gap-1">
                      {ord.needs.map((k, idx) => (
                        <View
                          key={`${ord.uid}-${idx}`}
                          className={`px-1 py-0.5 ${
                            stock[k] > 0
                              ? 'bg-[#79D482]/25 border border-[#79D482]/60'
                              : 'bg-[#3D2A1E] border border-[#FFC65C]/25'
                          }`}
                        >
                          <Text
                            className={`block text-xs leading-3 ${
                              stock[k] > 0 ? 'text-[#79D482]' : 'text-[#FFE8C6]'
                            }`}
                          >
                            {ORDER_ITEM_LABEL[k]}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : (
                    <Text
                      className={`mt-0.5 block text-xs font-bold leading-4 ${
                        ord.status === 'happy' ? 'text-[#79D482]' : 'text-[#FF6B5B]'
                      }`}
                    >
                      {ord.lastText}
                    </Text>
                  )}
                </View>
              </View>
              <View className="mt-1.5 flex items-center justify-between gap-2">
                <View className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#120C08]">
                  <View
                    className="h-full rounded-full"
                    style={{ width: `${Math.round(ratio * 100)}%`, backgroundColor: barColor }}
                  />
                </View>
                {ready ? (
                  <View className="flex shrink-0 items-center gap-0.5 bg-[#79D482] px-1.5 py-0.5">
                    <Check size={10} color="#122114" strokeWidth={3} />
                    <Text className="block text-xs font-bold leading-3 text-[#122114]">出餐</Text>
                  </View>
                ) : null}
              </View>
            </View>
          )
        })}
      </View>

      {/* 工位 1：1号爆米花转炉（含 3 种原料切换 + 旋转黄铜表针） */}
      <View
        className={`relative mt-2.5 overflow-hidden border p-2.5 ${
          isFever
            ? 'border-[#FFE08E] bg-[#362211]/88'
            : 'border-[#FFC65C]/30 bg-[#241912]/88'
        }`}
      >
        <View
          className={`pointer-events-none absolute -inset-4 rounded-full ${
            isFever ? 'pop-fever-radial pop-anim-fever' : 'pop-coal-radial pop-anim-coal'
          }`}
        />
        <View className="relative z-10 flex items-center justify-between">
          <Text className="pop-font-brand block text-sm font-bold leading-5 text-[#FFE08E]">
            1号 · 爆米花转炉
          </Text>
          <View className="flex gap-1">
            {POPCORN_INGREDIENTS.map((item) => (
              <View
                key={item.id}
                className={`rounded-full px-2 py-0.5 ${
                  item.id === ingredientId
                    ? 'bg-[#FFC65C]'
                    : 'border border-[#FFC65C]/30 bg-[#3B2A1E]'
                }`}
                onClick={() => handleSwitchIngredient(item.id)}
              >
                <Text
                  className={`block text-xs leading-4 ${
                    item.id === ingredientId
                      ? 'font-bold text-[#241208]'
                      : 'text-[#FFE8C6]/85'
                  }`}
                >
                  {item.shortName}
                </Text>
              </View>
            ))}
          </View>
        </View>

        <View className="relative z-10 mt-2 flex items-center gap-3">
          <View className="flex h-28 flex-1 items-center justify-center" onClick={handleCrank}>
            {spinSheetSrc ? (
              <View
                className={`shop-popper-sprite h-28 w-28 spin-f${spinFrame}`}
                style={{ backgroundImage: `url(${spinSheetSrc})` }}
              />
            ) : (
              <SafeImage
                assetId="popper-stage"
                mode="aspectFit"
                className="h-full w-full"
                fallbackLabel="葫芦炉"
              />
            )}
          </View>

          <View className="flex flex-col items-center">
            <View className="relative h-24 w-24">
              <SafeImage
                assetId="gauge-dial"
                mode="aspectFit"
                className="h-full w-full"
                fallbackLabel="气压"
              />
              <View
                className="pop-needle-pivot absolute left-1/2 top-1/2 h-[90%] w-1 -ml-0.5 -mt-[45%]"
                style={{ transform: `rotate(${needleDeg.toFixed(1)}deg)` }}
              >
                <View className="absolute left-0 top-[10%] h-[41%] w-1 rounded-full bg-[#D92B21]" />
                <View className="absolute left-0 top-[50%] h-[11%] w-1 rounded-full bg-[#3D2818]" />
              </View>
              <View className="absolute left-1/2 top-1/2 h-3 w-3 -ml-1.5 -mt-1.5 rounded-full border border-[#593310] bg-[#FFC65C]" />
            </View>
            <Text
              className={`pop-font-num -mt-1 block text-base font-bold leading-5 ${
                pressure >= 88 ? 'text-[#FF6B5B]' : 'text-[#FFE08E]'
              }`}
            >
              {pressure.toFixed(1)}
            </Text>
          </View>
        </View>

        <View className="relative z-10 mt-2 grid grid-cols-3 gap-2">
          <Button
            className={`flex h-9 items-center justify-center rounded-lg px-1 py-0 ${
              coalBoost >= 50 ? 'pop-iron-btn-active' : 'pop-iron-btn'
            }`}
            onClick={handleAddCoal}
          >
            <Text className="pop-font-brand block text-xs font-bold text-[#FFE08E]">
              {coalBoost >= 60 ? '添炭·烈火' : '添炭加火'}
            </Text>
          </Button>
          <Button
            className="pop-iron-btn flex h-9 items-center justify-center rounded-lg px-1 py-0"
            onClick={handleCrank}
          >
            <Text className="pop-font-brand block text-xs font-bold text-[#FFF4E0]">
              猛摇转炉 ({crankCount})
            </Text>
          </Button>
          <Button
            className="pop-cta-red flex h-9 items-center justify-center rounded-lg border-0 px-1 py-0"
            onClick={handlePop}
          >
            <Text className="pop-font-brand block text-xs font-bold text-[#FFF7E8]">
              捂耳开炮
            </Text>
          </Button>
        </View>

        <Text className="relative z-10 mt-1 block text-center text-xs leading-4 text-[#FFE8C6]/60">
          {ing.hint} · 当前已备：玉米{stock.corn} 米花{stock.rice} 年糕{stock.ricecake}
        </Text>
      </View>

      {/* 工位 2 & 工位 3 并排 */}
      <View className="mt-2.5 grid grid-cols-2 gap-2">
        {/* 2号：滚轮烤肠机 */}
        <View className="border border-[#FFC65C]/25 bg-[#241912]/88 p-3">
          <View className="flex items-center justify-between">
            <Text className="pop-font-brand block text-xs font-bold leading-4 text-[#FFE08E]">
              2号 · 滚轮烤肠机
            </Text>
            <Text className="pop-font-num block text-xs font-bold text-[#79D482]">
              备{stock.sausage}
            </Text>
          </View>
          <View className="my-2.5 flex items-center gap-2">
            <View className="h-14 w-14 shrink-0">
              <SafeImage assetId="icon-sausage" mode="aspectFit" className="h-full w-full" fallbackLabel="肠" />
            </View>
            <View className="flex-1">
              <View className="h-2 w-full overflow-hidden rounded-full bg-[#120C08]">
                <View
                  className="h-full rounded-full"
                  style={{
                    width: `${sausageHeat}%`,
                    backgroundColor: sausageHeat >= 68 ? '#79D482' : '#FFC65C',
                  }}
                />
              </View>
              <Text className="mt-1 block text-xs leading-3 text-[#FFE8C6]/70">
                {!sausageRunning
                  ? '待上肠'
                  : sausageHeat >= 68
                    ? `焦香 ${sausageHeat}% 快出肠`
                    : `滚烤中 ${sausageHeat}%`}
              </Text>
            </View>
          </View>
          <Button
            className={`flex h-9 w-full items-center justify-center rounded-lg px-2 py-0 ${
              sausageRunning && sausageHeat >= 68
                ? 'pop-cta-brass border-0'
                : 'pop-iron-btn'
            }`}
            onClick={handleSausageAction}
          >
            <Text
              className={`pop-font-brand block text-xs font-bold ${
                sausageRunning && sausageHeat >= 68 ? 'text-[#241208]' : 'text-[#FFF4E0]'
              }`}
            >
              {!sausageRunning ? '放一根烤肠' : sausageHeat >= 68 ? '出肠进盘' : '继续加热'}
            </Text>
          </Button>
        </View>

        {/* 3号：搅麦芽糖罐 */}
        <View className="border border-[#FFC65C]/25 bg-[#241912]/88 p-3">
          <View className="flex items-center justify-between">
            <Text className="pop-font-brand block text-xs font-bold leading-4 text-[#FFE08E]">
              3号 · 搅麦芽糖罐
            </Text>
            <Text className="pop-font-num block text-xs font-bold text-[#79D482]">
              备{stock.maltsugar}
            </Text>
          </View>
          <View className="my-2.5 flex items-center gap-2">
            <View className="h-14 w-14 shrink-0">
              <SafeImage assetId="icon-maltsugar" mode="aspectFit" className="h-full w-full" fallbackLabel="糖" />
            </View>
            <View className="flex-1">
              <View className="flex gap-1.5">
                {[0, 1, 2].map((step) => (
                  <View
                    key={step}
                    className={`h-2 flex-1 rounded-full ${
                      maltSpins > step ? 'bg-[#FFC65C]' : 'bg-[#FFF4E0]/16'
                    }`}
                  />
                ))}
              </View>
              <Text className="mt-1 block text-xs leading-3 text-[#FFE8C6]/70">
                已缠 {maltSpins}/3 圈
              </Text>
            </View>
          </View>
          <Button
            className="pop-iron-btn flex h-9 w-full items-center justify-center rounded-lg px-2 py-0"
            onClick={handleMaltSpin}
          >
            <Text className="pop-font-brand block text-xs font-bold text-[#FFE08E]">
              {maltSpins === 2 ? '最后1圈出糖' : '点我搅糖'}
            </Text>
          </Button>
        </View>
      </View>

      {/* 底部放学小卖部备餐贴士，自然承接 812px 视口底部 */}
      <View className="mt-3 flex flex-col gap-1 border-t border-[#FFC65C]/15 px-1 pt-2.5">
        <View className="flex items-center justify-between gap-3">
          <Text className="block text-xs leading-4 text-[#FFE8C6]/70">
            黄金区开炮稳进盘 · 5连出餐触发 Fever 锁死 99
          </Text>
          <Text className="pop-font-num shrink-0 block text-xs font-bold text-[#FFC65C]">
            升级防爆炉更稳
          </Text>
        </View>
      </View>
    </View>
  )
}
