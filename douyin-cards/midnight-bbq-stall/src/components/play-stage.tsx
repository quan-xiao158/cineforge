import { Text, View } from '@tarojs/components'
import Taro, { useDidHide, useDidShow, useUnload } from '@tarojs/taro'
import { Button } from '@open-dy/vibecoding-sdk-taro/ui/button'
import { Check, Flame, RotateCcw, X } from '@open-dy/lucide-taro'
import type { CSSProperties } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SafeImage } from '@/components/safe-image'
import type { ShiftSummary } from '@/components/settlement-view'
import {
  CUSTOMER_MAP,
  INGREDIENTS,
  INGREDIENT_MAP,
  buildShiftWaves,
  evaluateOrder,
  getHeatBarColor,
  getHeatMultiplier,
  getHeatStage,
  getHeatStageLabel,
  getSkewerBackHeat,
  getSkewerDisplayHeat,
  getSlotCount,
  isSkewerBurnt,
  resolveRoundTitle,
  type CustomerId,
  type IngredientId,
  type SkewerState,
} from '@/data/game-config'
import type { StallSave } from '@/lib/storage'

type ActiveTool = 'flip' | 'cumin' | 'chili' | 'sauce'

interface ActiveCustomer {
  uid: number
  customerId: CustomerId
  items: IngredientId[]
  patienceLeft: number
  maxPatience: number
  status: 'waiting' | 'happy' | 'angry'
  statusTimer: number
  lastQuote: string
  lastCoins: number
}

interface FloatingBanner {
  id: number
  tone: 'perfect' | 'normal' | 'bad' | 'info' | 'fever'
  title: string
  detail: string
}

interface ServeEffectState {
  token: number
  coins: number
  grade: 'perfect' | 'normal'
}

interface PlayStageProps {
  save: StallSave
  onFinishShift: (
    summary: ShiftSummary,
    cookedIngredients: IngredientId[],
    metCustomers: CustomerId[],
  ) => void
  onExitEarly: () => void
}

const TICK_MS = 120
const TICK_SEC = TICK_MS / 1000
const FEVER_DURATION = 8
const FEVER_TARGET = 5

const TOOL_GUIDE_TEXT: Record<ActiveTool, string> = {
  flip: '手持【翻面】· 点烤串翻面控双面火候（70–89 黄金区）',
  cumin: '手持【孜然罐】· 点烤串精准撒孜然（不翻面 · 再点切回）',
  chili: '手持【辣椒罐】· 点烤串精准撒辣椒（不翻面 · 再点切回）',
  sauce: '手持【秘制酱刷】· 点烤串精准刷酱（不翻面 · 再点切回）',
}

// 调料倾泻 15 颗多尺寸粒子轨迹（纯 transform 变量，零布局抖动）
const SPICE_GRAINS: Array<{
  px1: string
  px2: string
  py2: string
  delay: string
  sizeClass: string
  tint: 'a' | 'b' | 'c'
}> = [
  { px1: '-14px', px2: '-22px', py2: '54px', delay: '20ms', sizeClass: 'h-1.5 w-1.5', tint: 'a' },
  { px1: '-9px', px2: '-15px', py2: '68px', delay: '60ms', sizeClass: 'h-1 w-1.5', tint: 'b' },
  { px1: '-4px', px2: '-8px', py2: '60px', delay: '10ms', sizeClass: 'h-1.5 w-1', tint: 'c' },
  { px1: '1px', px2: '-2px', py2: '74px', delay: '90ms', sizeClass: 'h-1.5 w-1.5', tint: 'a' },
  { px1: '5px', px2: '4px', py2: '58px', delay: '40ms', sizeClass: 'h-1 w-1', tint: 'b' },
  { px1: '10px', px2: '14px', py2: '70px', delay: '110ms', sizeClass: 'h-1.5 w-1.5', tint: 'c' },
  { px1: '15px', px2: '22px', py2: '52px', delay: '50ms', sizeClass: 'h-1 w-1.5', tint: 'a' },
  { px1: '-12px', px2: '-18px', py2: '42px', delay: '130ms', sizeClass: 'h-1 w-1', tint: 'b' },
  { px1: '-6px', px2: '-10px', py2: '78px', delay: '80ms', sizeClass: 'h-1.5 w-1.5', tint: 'a' },
  { px1: '0px', px2: '2px', py2: '46px', delay: '150ms', sizeClass: 'h-1 w-1.5', tint: 'c' },
  { px1: '7px', px2: '10px', py2: '64px', delay: '30ms', sizeClass: 'h-1.5 w-1', tint: 'a' },
  { px1: '13px', px2: '18px', py2: '76px', delay: '140ms', sizeClass: 'h-1.5 w-1.5', tint: 'b' },
  { px1: '-16px', px2: '-24px', py2: '66px', delay: '100ms', sizeClass: 'h-1 w-1', tint: 'c' },
  { px1: '3px', px2: '8px', py2: '50px', delay: '170ms', sizeClass: 'h-1.5 w-1.5', tint: 'a' },
  { px1: '-2px', px2: '-6px', py2: '62px', delay: '120ms', sizeClass: 'h-1 w-1', tint: 'b' },
]

// 刷酱 6 颗琥珀液滴飞溅轨迹
const SAUCE_DROPS: Array<{
  dx1: string
  dy1: string
  dx2: string
  dy2: string
  delay: string
  topPct: string
}> = [
  { dx1: '-12px', dy1: '-6px', dx2: '-22px', dy2: '12px', delay: '60ms', topPct: '26%' },
  { dx1: '14px', dy1: '-4px', dx2: '24px', dy2: '14px', delay: '110ms', topPct: '34%' },
  { dx1: '-10px', dy1: '4px', dx2: '-20px', dy2: '24px', delay: '170ms', topPct: '48%' },
  { dx1: '12px', dy1: '2px', dx2: '22px', dy2: '22px', delay: '220ms', topPct: '56%' },
  { dx1: '-14px', dy1: '-8px', dx2: '-24px', dy2: '8px', delay: '280ms', topPct: '38%' },
  { dx1: '10px', dy1: '-6px', dx2: '20px', dy2: '18px', delay: '320ms', topPct: '62%' },
]

// 翻面 8 颗双向油星轨迹
const FLIP_SPARKS: Array<{
  sx1: string
  sy1: string
  sx2: string
  sy2: string
  delay: string
  color: string
}> = [
  { sx1: '-10px', sy1: '-10px', sx2: '-24px', sy2: '-26px', delay: '0ms', color: '#FFC46B' },
  { sx1: '10px', sy1: '-10px', sx2: '24px', sy2: '-26px', delay: '20ms', color: '#FF9436' },
  { sx1: '-14px', sy1: '-2px', sx2: '-28px', sy2: '-12px', delay: '40ms', color: '#FFE8A6' },
  { sx1: '14px', sy1: '-2px', sx2: '28px', sy2: '-12px', delay: '50ms', color: '#FFC46B' },
  { sx1: '-6px', sy1: '-14px', sx2: '-16px', sy2: '-34px', delay: '30ms', color: '#FF7A1A' },
  { sx1: '6px', sy1: '-14px', sx2: '16px', sy2: '-34px', delay: '60ms', color: '#FFE8A6' },
  { sx1: '-12px', sy1: '6px', sx2: '-22px', sy2: '12px', delay: '70ms', color: '#FFC46B' },
  { sx1: '12px', sy1: '6px', sx2: '22px', sy2: '12px', delay: '80ms', color: '#FF9436' },
]

// 串面常驻撒料粒坐标（按份数渐增密度）
const SURFACE_CUMIN_SPECKS: Array<{ left: string; top: string }> = [
  { left: '42%', top: '20%' },
  { left: '56%', top: '28%' },
  { left: '44%', top: '40%' },
  { left: '54%', top: '52%' },
  { left: '48%', top: '24%' },
  { left: '40%', top: '34%' },
  { left: '58%', top: '44%' },
  { left: '46%', top: '58%' },
  { left: '52%', top: '18%' },
  { left: '38%', top: '48%' },
  { left: '56%', top: '36%' },
  { left: '48%', top: '46%' },
]

const SURFACE_CHILI_SPECKS: Array<{ left: string; top: string }> = [
  { left: '52%', top: '22%' },
  { left: '42%', top: '32%' },
  { left: '56%', top: '42%' },
  { left: '44%', top: '54%' },
  { left: '46%', top: '26%' },
  { left: '58%', top: '34%' },
  { left: '40%', top: '44%' },
  { left: '52%', top: '58%' },
  { left: '48%', top: '18%' },
  { left: '54%', top: '48%' },
  { left: '42%', top: '38%' },
  { left: '50%', top: '30%' },
]

const SURFACE_GLAZE_GLEAMS: Array<{ left: string; top: string; delay: string }> = [
  { left: '44%', top: '23%', delay: '0ms' },
  { left: '54%', top: '36%', delay: '320ms' },
  { left: '45%', top: '49%', delay: '680ms' },
  { left: '53%', top: '60%', delay: '1020ms' },
]

// 出餐 5 枚飞向顶部金币栏的铜钱轨迹
const SERVE_COINS: Array<{ cx0: string; cx1: string; cx2: string; delay: string }> = [
  { cx0: '-26px', cx1: '-34px', cx2: '-6px', delay: '0ms' },
  { cx0: '-12px', cx1: '-18px', cx2: '-2px', delay: '45ms' },
  { cx0: '0px', cx1: '4px', cx2: '0px', delay: '90ms' },
  { cx0: '14px', cx1: '20px', cx2: '4px', delay: '130ms' },
  { cx0: '28px', cx1: '34px', cx2: '8px', delay: '175ms' },
]

function showToastSafe(title: string, duration = 1200) {
  Taro.showToast({
    title,
    icon: 'none',
    duration,
    fail: (err) => console.warn('[PlayStage] showToast failed:', err),
  })
}

function createSkewer(
  uid: number,
  ingredientId: IngredientId,
  initialHeat = 0,
  withDropAnim = false,
): SkewerState {
  return {
    uid,
    ingredientId,
    sideA: initialHeat,
    sideB: 0,
    activeSide: 'A',
    cuminCount: 0,
    chiliCount: 0,
    sauceCount: 0,
    placeToken: withDropAnim ? 1 : 0,
    flipToken: 0,
    burnShakeToken: 0,
    goldenRingToken: 0,
    fxType: withDropAnim ? 'place' : 'none',
    fxToken: withDropAnim ? 1 : 0,
  }
}

export function PlayStage({ save, onFinishShift, onExitEarly }: PlayStageProps) {
  const slotCount = getSlotCount(save.upgrades.stove)
  const lanternMult = 1 + save.upgrades.lantern * 0.1
  const unlockedGizzard = save.codex.ingredients.includes('gizzard')

  const availableIngredients = useMemo(
    () => INGREDIENTS.filter((item) => !item.cardExclusive || unlockedGizzard),
    [unlockedGizzard],
  )

  const wavesRef = useRef(buildShiftWaves(unlockedGizzard, slotCount))
  const uidRef = useRef(1)
  const activeRef = useRef(true)
  const finishedRef = useRef(false)
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const spawnWave = useCallback(
    (waveIndex: number): ActiveCustomer[] => {
      const wave = wavesRef.current[waveIndex] || []
      return wave.map((bp) => {
        const def = CUSTOMER_MAP[bp.customerId]
        const maxPatience = Math.round(def.patience * lanternMult)
        return {
          uid: uidRef.current++,
          customerId: bp.customerId,
          items: bp.items,
          patienceLeft: maxPatience,
          maxPatience,
          status: 'waiting',
          statusTimer: 0,
          lastQuote: '',
          lastCoins: 0,
        }
      })
    },
    [lanternMult],
  )

  const [waveIndex, setWaveIndex] = useState(0)
  const [customers, setCustomers] = useState<ActiveCustomer[]>(() => spawnWave(0))
  const [targetCustomerUid, setTargetCustomerUid] = useState<number>(0)
  const [activeTool, setActiveTool] = useState<ActiveTool>('flip')

  // 开场预放第 1 波前 2 串在炉上（从 0 火候起烤，首帧即有滋滋串景且反应充裕）
  const [slots, setSlots] = useState<Array<SkewerState | null>>(() => {
    const initial: Array<SkewerState | null> = Array.from({ length: slotCount }, () => null)
    const firstOrder = wavesRef.current[0]?.[0]?.items ?? ['pork', 'ricecake']
    if (firstOrder[0]) {
      initial[0] = createSkewer(uidRef.current++, firstOrder[0], 0, false)
    }
    if (firstOrder[1]) {
      initial[1] = createSkewer(uidRef.current++, firstOrder[1], 0, false)
    }
    return initial
  })

  const slotsRef = useRef(slots)
  slotsRef.current = slots
  const customersRef = useRef(customers)
  customersRef.current = customers

  const [roundCoins, setRoundCoins] = useState(0)
  const [coinBounceToken, setCoinBounceToken] = useState(0)
  const [emberFlashToken, setEmberFlashToken] = useState(0)
  const [serveFx, setServeFx] = useState<ServeEffectState | null>(null)
  const [combo, setCombo] = useState(0)
  const [perfectStreak, setPerfectStreak] = useState(0)
  const [feverLeft, setFeverLeft] = useState(0)
  const [banner, setBanner] = useState<FloatingBanner | null>(null)

  const statsRef = useRef({
    revenue: 0,
    servedCount: 0,
    perfectCount: 0,
    normalCount: 0,
    badCount: 0,
    maxCombo: 0,
    totalSkewersServed: 0,
    totalBurntSkewers: 0,
    highlightCustomerId: (wavesRef.current[0]?.[0]?.customerId ?? 'driver') as CustomerId,
    highlightQuote: '炭火刚起，今晚生意兴隆！',
    cookedSet: new Set<IngredientId>(
      (wavesRef.current[0]?.[0]?.items ?? ['pork', 'ricecake']).slice(0, 2),
    ),
    metSet: new Set<CustomerId>(
      (wavesRef.current[0] ?? []).map((b) => b.customerId),
    ),
  })

  const clearBannerTimer = useCallback(() => {
    if (bannerTimerRef.current !== null) {
      clearTimeout(bannerTimerRef.current)
      bannerTimerRef.current = null
    }
  }, [])

  const showBanner = useCallback(
    (tone: FloatingBanner['tone'], title: string, detail: string) => {
      clearBannerTimer()
      setBanner({ id: uidRef.current++, tone, title, detail })
      bannerTimerRef.current = setTimeout(() => {
        setBanner(null)
        bannerTimerRef.current = null
      }, 2400)
    },
    [clearBannerTimer],
  )

  useEffect(() => () => clearBannerTimer(), [clearBannerTimer])

  const completeShift = useCallback(() => {
    if (finishedRef.current) return
    finishedRef.current = true
    clearBannerTimer()
    const st = statsRef.current
    const { titleId, score } = resolveRoundTitle(
      st.perfectCount,
      st.normalCount,
      st.badCount,
      st.totalSkewersServed,
      st.totalBurntSkewers,
    )

    const cookedList = Array.from(st.cookedSet)
    const metList = Array.from(st.metSet)
    const newIngredients = cookedList.filter((id) => !save.codex.ingredients.includes(id))
    const newCustomers = metList.filter((id) => !save.codex.customers.includes(id))

    const summary: ShiftSummary = {
      revenue: st.revenue,
      servedCount: st.servedCount,
      perfectCount: st.perfectCount,
      normalCount: st.normalCount,
      badCount: st.badCount,
      maxCombo: st.maxCombo,
      score,
      titleId,
      highlightCustomerId: st.highlightCustomerId,
      highlightQuote: st.highlightQuote,
      newIngredients,
      newCustomers,
      isNewTitle: !save.titles.includes(titleId),
      isNewBest: st.revenue > save.bestRevenue && st.revenue > 0,
    }
    onFinishShift(summary, cookedList, metList)
  }, [
    clearBannerTimer,
    onFinishShift,
    save.bestRevenue,
    save.codex.customers,
    save.codex.ingredients,
    save.titles,
  ])

  // 页面隐藏暂停循环，避免后台空转
  useDidShow(() => {
    activeRef.current = true
  })
  useDidHide(() => {
    activeRef.current = false
  })
  useUnload(() => {
    activeRef.current = false
    clearBannerTimer()
  })

  const waitingCustomers = useMemo(
    () => customers.filter((c) => c.status === 'waiting'),
    [customers],
  )

  const activeTarget = useMemo(() => {
    const found = waitingCustomers.find((c) => c.uid === targetCustomerUid)
    return found || waitingCustomers[0] || customers[0] || null
  }, [customers, targetCustomerUid, waitingCustomers])

  const isFever = feverLeft > 0
  const feverRef = useRef(isFever)
  feverRef.current = isFever

  // 核心 120ms 游戏循环：火候累积、初进黄金区闪环、食客耐心倒计时、Fever 计时
  useEffect(() => {
    const timer = setInterval(() => {
      if (!activeRef.current || finishedRef.current) return

      const heatMult = getHeatMultiplier(save.upgrades.stove, feverRef.current)

      // 1) 更新烤炉火候
      const prevSlots = slotsRef.current
      let slotsChanged = false
      const nextSlots = prevSlots.map((skewer) => {
        if (!skewer) return null
        const def = INGREDIENT_MAP[skewer.ingredientId]
        const delta = def.speed * heatMult * TICK_SEC
        const wasBurnt = isSkewerBurnt(skewer)

        let sideA = skewer.sideA
        let sideB = skewer.sideB
        let itemChanged = false
        let enteredGolden = false

        if (def.singleSide || skewer.activeSide === 'A') {
          if (sideA < 100) {
            const nextA = Math.min(100, sideA + delta)
            if (sideA < 70 && nextA >= 70) enteredGolden = true
            sideA = nextA
            itemChanged = true
          }
        } else if (sideB < 100) {
          const nextB = Math.min(100, sideB + delta)
          if (sideB < 70 && nextB >= 70) enteredGolden = true
          sideB = nextB
          itemChanged = true
        }

        if (!itemChanged) return skewer
        slotsChanged = true
        const nowBurnt = def.singleSide ? sideA >= 90 : sideA >= 90 || sideB >= 90
        return {
          ...skewer,
          sideA,
          sideB,
          burnShakeToken: !wasBurnt && nowBurnt ? skewer.burnShakeToken + 1 : skewer.burnShakeToken,
          goldenRingToken:
            enteredGolden && !nowBurnt ? skewer.goldenRingToken + 1 : skewer.goldenRingToken,
        }
      })
      if (slotsChanged) {
        slotsRef.current = nextSlots
        setSlots(nextSlots)
      }

      // 2) Fever 倒计时
      setFeverLeft((prev) => (prev > 0 ? Math.max(0, Number((prev - TICK_SEC).toFixed(2))) : 0))

      // 3) 食客耐心倒计时与离场反馈
      const prevCustomers = customersRef.current
      if (prevCustomers.length > 0) {
        const nextList: ActiveCustomer[] = []
        let timedOutName: string | null = null
        let timedOutQuote = ''

        for (const c of prevCustomers) {
          if (c.status === 'waiting') {
            const left = Math.max(0, c.patienceLeft - TICK_SEC)
            if (left <= 0) {
              const def = CUSTOMER_MAP[c.customerId]
              const quote = def.angryQuotes[def.angryQuotes.length - 1]
              statsRef.current.badCount += 1
              statsRef.current.highlightCustomerId = c.customerId
              statsRef.current.highlightQuote = quote
              timedOutName = def.name
              timedOutQuote = quote
              nextList.push({
                ...c,
                patienceLeft: 0,
                status: 'angry',
                statusTimer: 1.3,
                lastQuote: quote,
                lastCoins: 0,
              })
            } else {
              nextList.push({ ...c, patienceLeft: left })
            }
          } else {
            const leftTimer = c.statusTimer - TICK_SEC
            if (leftTimer > 0) {
              nextList.push({ ...c, statusTimer: leftTimer })
            }
          }
        }

        customersRef.current = nextList
        setCustomers(nextList)

        if (timedOutName) {
          setCombo(0)
          setPerfectStreak(0)
          showBanner('bad', `${timedOutName}等不及离开了`, timedOutQuote)
        }
      }
    }, TICK_MS)

    return () => clearInterval(timer)
  }, [save.upgrades.stove, showBanner])

  // 当当前波次全部食客离场后，自动进入下一波或结束营业
  useEffect(() => {
    if (customers.length > 0 || finishedRef.current) return
    const nextWave = waveIndex + 1
    if (nextWave >= wavesRef.current.length) {
      completeShift()
      return
    }
    const spawned = spawnWave(nextWave)
    for (const c of spawned) {
      statsRef.current.metSet.add(c.customerId)
    }
    customersRef.current = spawned
    setWaveIndex(nextWave)
    setCustomers(spawned)
    if (spawned[0]) {
      setTargetCustomerUid(spawned[0].uid)
    }
    showBanner('info', `第 ${nextWave + 1} 波食客到摊`, '看清偏好再翻面撒料')
  }, [completeShift, customers.length, showBanner, spawnWave, waveIndex])

  const matchedOrderIndices = useMemo(() => {
    if (!activeTarget || activeTarget.status !== 'waiting') return new Set<number>()
    const usedSlots = new Set<number>()
    const matched = new Set<number>()
    activeTarget.items.forEach((ingId, orderIdx) => {
      const slotIdx = slots.findIndex(
        (s, idx) => s !== null && !usedSlots.has(idx) && s.ingredientId === ingId && !isSkewerBurnt(s),
      )
      if (slotIdx !== -1) {
        usedSlots.add(slotIdx)
        matched.add(orderIdx)
      }
    })
    return matched
  }, [activeTarget, slots])

  // 切换手持工具：再次点击已激活的调料可一键切回「翻面」
  const handleSelectTool = useCallback(
    (tool: ActiveTool) => {
      clearBannerTimer()
      setBanner(null)
      setActiveTool((prev) => {
        if (tool === 'flip') return 'flip'
        return prev === tool ? 'flip' : tool
      })
    },
    [clearBannerTimer],
  )

  // 放串上炉（带轻落微弹 + 一缕白烟）
  const handlePlaceIngredient = useCallback(
    (ingredientId: IngredientId, preferredSlotIdx?: number) => {
      const prev = slotsRef.current
      const targetIdx =
        preferredSlotIdx !== undefined && prev[preferredSlotIdx] === null
          ? preferredSlotIdx
          : prev.findIndex((s) => s === null)

      if (targetIdx === -1) {
        showToastSafe('烤位已满，先出餐或清焦串')
        return
      }

      const next = [...prev]
      next[targetIdx] = createSkewer(uidRef.current++, ingredientId, 0, true)
      statsRef.current.cookedSet.add(ingredientId)
      slotsRef.current = next
      setSlots(next)
    },
    [],
  )

  const handleTapEmptySlot = useCallback(
    (slotIdx: number) => {
      let nextIng: IngredientId = 'pork'
      if (activeTarget && activeTarget.status === 'waiting') {
        const missingIdx = activeTarget.items.findIndex((_, idx) => !matchedOrderIndices.has(idx))
        if (missingIdx !== -1) {
          nextIng = activeTarget.items[missingIdx]
        } else if (activeTarget.items[0]) {
          nextIng = activeTarget.items[0]
        }
      }
      handlePlaceIngredient(nextIng, slotIdx)
    },
    [activeTarget, handlePlaceIngredient, matchedOrderIndices],
  )

  // 点击烤串行为：焦串一律清理；未焦串严格按手持工具执行翻面或精准调味（绝不误翻）
  const handleTapSkewer = useCallback(
    (slotIdx: number) => {
      const prev = slotsRef.current
      const target = prev[slotIdx]
      if (!target) return

      if (isSkewerBurnt(target)) {
        statsRef.current.totalBurntSkewers += 1
        const next = [...prev]
        next[slotIdx] = null
        slotsRef.current = next
        setSlots(next)
        showBanner('bad', '已清理焦糊串', '空出烤位赶紧补烤一串')
        return
      }

      const next = [...prev]

      if (activeTool === 'flip') {
        const def = INGREDIENT_MAP[target.ingredientId]
        next[slotIdx] = {
          ...target,
          activeSide: def.singleSide ? 'A' : target.activeSide === 'A' ? 'B' : 'A',
          flipToken: target.flipToken + 1,
          fxType: 'flip',
          fxToken: target.fxToken + 1,
        }
        slotsRef.current = next
        setSlots(next)
        setEmberFlashToken((t) => t + 1)
        return
      }

      // 手持调料工具：仅给当前点中这串上料，绝不切 activeSide、绝不触发翻面
      next[slotIdx] = {
        ...target,
        cuminCount: activeTool === 'cumin' ? target.cuminCount + 1 : target.cuminCount,
        chiliCount: activeTool === 'chili' ? target.chiliCount + 1 : target.chiliCount,
        sauceCount: activeTool === 'sauce' ? target.sauceCount + 1 : target.sauceCount,
        fxType: activeTool,
        fxToken: target.fxToken + 1,
      }
      slotsRef.current = next
      setSlots(next)
    },
    [activeTool, showBanner],
  )

  const handleDiscardSkewer = useCallback((slotIdx: number) => {
    const prev = slotsRef.current
    const target = prev[slotIdx]
    if (!target) return
    if (isSkewerBurnt(target)) {
      statsRef.current.totalBurntSkewers += 1
    }
    const next = [...prev]
    next[slotIdx] = null
    slotsRef.current = next
    setSlots(next)
  }, [])

  // 一键装盘出餐：搪瓷铁盘收串闪效 + 5 铜钱飞顶 + 顶部金币弹跳 + 食客情绪反馈
  const handleServe = useCallback(() => {
    if (!activeTarget || activeTarget.status !== 'waiting') return
    const customerDef = CUSTOMER_MAP[activeTarget.customerId]
    const currentSlots = slotsRef.current

    const pickedSlotIndices: number[] = []
    const usedSet = new Set<number>()
    const missingNames: string[] = []

    for (const neededId of activeTarget.items) {
      let bestIdx = -1
      let bestScore = -1
      currentSlots.forEach((s, idx) => {
        if (!s || usedSet.has(idx) || s.ingredientId !== neededId) return
        const burntPenalty = isSkewerBurnt(s) ? -100 : 0
        const avgHeat = INGREDIENT_MAP[s.ingredientId].singleSide
          ? s.sideA
          : (s.sideA + s.sideB) / 2
        const proximity = 100 - Math.abs(80 - avgHeat) + burntPenalty
        if (proximity > bestScore) {
          bestScore = proximity
          bestIdx = idx
        }
      })

      if (bestIdx === -1) {
        missingNames.push(INGREDIENT_MAP[neededId].shortName)
      } else {
        usedSet.add(bestIdx)
        pickedSlotIndices.push(bestIdx)
      }
    }

    if (missingNames.length > 0) {
      showBanner(
        'info',
        `还缺 ${missingNames.join('、')}`,
        '点击下方食材盘或空烤位立即上炉',
      )
      return
    }

    const servedSkewers = pickedSlotIndices.map((idx) => currentSlots[idx]!)
    const patienceRatio = activeTarget.patienceLeft / Math.max(1, activeTarget.maxPatience)
    const result = evaluateOrder(
      customerDef,
      servedSkewers,
      patienceRatio,
      save.upgrades.sauce,
      feverRef.current,
    )

    const clearedSlots = currentSlots.map((s, idx) => (usedSet.has(idx) ? null : s))
    slotsRef.current = clearedSlots
    setSlots(clearedSlots)

    const st = statsRef.current
    st.revenue += result.coins
    st.servedCount += 1
    st.totalSkewersServed += servedSkewers.length
    st.totalBurntSkewers += result.burntCount
    st.highlightCustomerId = activeTarget.customerId
    st.highlightQuote = result.quote

    if (result.grade === 'perfect') {
      st.perfectCount += 1
      const nextCombo = combo + 1
      st.maxCombo = Math.max(st.maxCombo, nextCombo)
      setCombo(nextCombo)
      setRoundCoins((c) => c + result.coins)
      setCoinBounceToken((t) => t + 1)
      setServeFx({ token: uidRef.current++, coins: result.coins, grade: 'perfect' })

      const nextStreak = perfectStreak + 1
      if (nextStreak >= FEVER_TARGET) {
        setPerfectStreak(0)
        setFeverLeft(FEVER_DURATION)
        showBanner(
          'fever',
          `FEVER 爆燃时刻！+${result.coins} 金币`,
          '炭火猛升 · 8 秒内全场出餐金币翻倍！',
        )
      } else {
        setPerfectStreak(nextStreak)
        showBanner(
          'perfect',
          `完美出餐 +${result.coins} 金币`,
          `${customerDef.name}：「${result.quote}」`,
        )
      }
    } else if (result.grade === 'normal') {
      st.normalCount += 1
      setPerfectStreak(0)
      setRoundCoins((c) => c + result.coins)
      setCoinBounceToken((t) => t + 1)
      setServeFx({ token: uidRef.current++, coins: result.coins, grade: 'normal' })
      showBanner(
        'normal',
        `顺利出餐 +${result.coins} 金币`,
        `${customerDef.name}：「${result.quote}」`,
      )
    } else {
      st.badCount += 1
      setCombo(0)
      setPerfectStreak(0)
      showBanner(
        'bad',
        '差评退单 · 0 金币',
        `${customerDef.name}：「${result.quote}」`,
      )
    }

    const updatedCustomers = customersRef.current.map((c) =>
      c.uid === activeTarget.uid
        ? {
            ...c,
            status: (result.grade === 'bad' ? 'angry' : 'happy') as 'angry' | 'happy',
            statusTimer: 1.25,
            lastQuote: result.quote,
            lastCoins: result.coins,
          }
        : c,
    )
    customersRef.current = updatedCustomers
    setCustomers(updatedCustomers)
  }, [activeTarget, combo, perfectStreak, save.upgrades.sauce, showBanner])

  const handlePressEnd = useCallback(() => {
    if (statsRef.current.servedCount > 0 || statsRef.current.badCount > 0) {
      completeShift()
    } else {
      onExitEarly()
    }
  }, [completeShift, onExitEarly])

  const grillGridCols =
    slotCount === 6 ? 'grid-cols-6' : slotCount === 5 ? 'grid-cols-5' : 'grid-cols-4'
  const ingredientGridCols =
    availableIngredients.length >= 7 ? 'grid-cols-7' : 'grid-cols-6'

  const allNeededOnGrill =
    activeTarget !== null &&
    activeTarget.status === 'waiting' &&
    matchedOrderIndices.size === activeTarget.items.length

  const isSeasoningMode = activeTool !== 'flip'

  const coinBounceClass =
    coinBounceToken === 0
      ? ''
      : coinBounceToken % 2 === 1
        ? 'bbq-anim-coin-pop-a'
        : 'bbq-anim-coin-pop-b'

  const emberFlareClass =
    emberFlashToken === 0
      ? ''
      : emberFlashToken % 2 === 1
        ? 'bbq-anim-flare-a'
        : 'bbq-anim-flare-b'

  return (
    <View className="flex w-full flex-1 flex-col overflow-x-hidden">
      {/* 顶部营业 HUD：波次 / 金币（带出餐弹跳） / 连击 / Fever 爆燃槽 */}
      <View className="flex items-center justify-between border-b border-[#FFAA5A]/20 px-3 py-1.5">
        <View className="flex items-center gap-2">
          <View
            className="bbq-wood-btn flex h-7 items-center justify-center rounded-md px-2.5 active:opacity-80"
            onClick={handlePressEnd}
          >
            <Text className="block text-xs font-medium leading-4 text-[#FFF4E2]">收摊</Text>
          </View>
          <View>
            <Text className="bbq-font-brand block text-xs font-bold leading-4 text-[#FFC46B]">
              第 {waveIndex + 1}/{wavesRef.current.length} 波
            </Text>
            <Text className="block text-xs leading-3 text-[#FFE2C4]/55">深夜营业中</Text>
          </View>
        </View>

        <View className="flex items-center gap-2">
          <View className={`flex items-center gap-1 ${coinBounceClass}`}>
            <View className="h-4 w-4 shrink-0">
              <SafeImage assetId="icon-coin" mode="aspectFit" className="h-full w-full" />
            </View>
            <Text className="bbq-font-num bbq-ember-num block text-lg font-bold leading-5">
              {roundCoins}
            </Text>
          </View>
          {combo > 0 ? (
            <View className="bg-[#D7262E] px-1.5 py-0.5">
              <Text className="bbq-font-num block text-xs font-bold leading-4 text-[#FFF4E2]">
                ×{combo}
              </Text>
            </View>
          ) : null}
        </View>

        <View className="flex flex-col items-end">
          {isFever ? (
            <View className="flex items-center gap-1 rounded-sm bg-[#FF7A1A] px-2 py-0.5">
              <Flame size={12} color="#2A1206" strokeWidth={2.5} />
              <Text className="bbq-font-num block text-xs font-bold leading-4 text-[#2A1206]">
                FEVER {feverLeft.toFixed(1)}s
              </Text>
            </View>
          ) : (
            <View className="flex flex-col items-end">
              <Text className="block text-xs leading-3 text-[#FFE2C4]/65">
                爆燃 {perfectStreak}/{FEVER_TARGET}
              </Text>
              <View className="mt-1 flex gap-1">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <View
                    key={idx}
                    className={`h-1.5 w-2.5 rounded-full ${
                      perfectStreak > idx ? 'bg-[#FF8A2A]' : 'bg-[#FFF4E2]/15'
                    }`}
                  />
                ))}
              </View>
            </View>
          )}
        </View>
      </View>

      {/* 中部食客点单区（带满意开心微弹 / 差评不满微抖） */}
      <View className="px-3 pt-1.5">
        <View className={`grid gap-2 ${customers.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {customers.map((c) => {
            const def = CUSTOMER_MAP[c.customerId]
            const ratio = c.patienceLeft / Math.max(1, c.maxPatience)
            const isTarget = activeTarget?.uid === c.uid && c.status === 'waiting'
            const isMoodAngry = c.status === 'angry' || (c.status === 'waiting' && ratio < 0.28)
            const barColor = ratio > 0.5 ? '#7BD88F' : ratio > 0.25 ? '#FFC23D' : '#FF4D3D'
            const emotionAnimClass =
              c.status === 'happy'
                ? 'bbq-anim-cust-happy'
                : c.status === 'angry'
                  ? 'bbq-anim-cust-angry'
                  : ''

            return (
              <View
                key={c.uid}
                className={`relative border-b px-2 pb-1.5 pt-1.5 ${emotionAnimClass} ${
                  isTarget
                    ? 'border-[#FF8A2A] bg-[#2C1814]/55'
                    : 'border-[#FFAA5A]/15 bg-[#191C3B]/45 opacity-85'
                }`}
                onClick={() => {
                  if (c.status === 'waiting') setTargetCustomerUid(c.uid)
                }}
              >
                <View className="flex items-start gap-2">
                  <View className="h-11 w-11 shrink-0">
                    <SafeImage
                      assetId={isMoodAngry ? def.angryAsset : def.happyAsset}
                      mode="aspectFit"
                      className="h-full w-full"
                      fallbackLabel={def.name}
                    />
                  </View>

                  <View className="min-w-0 flex-1">
                    <View className="flex items-center justify-between gap-1">
                      <Text className="bbq-font-brand block truncate text-sm font-bold leading-4 text-[#FFF4E2]">
                        {def.name}
                      </Text>
                      <View className="shrink-0 bg-[#FF8A2A]/25 px-1.5 py-0.5">
                        <Text className="block text-xs font-semibold leading-3 text-[#FFC46B]">
                          {def.preferTitle}
                        </Text>
                      </View>
                    </View>

                    <Text className="mt-0.5 block text-xs leading-4 text-[#FFE2C4]/75">
                      {c.status === 'waiting' ? def.preferRule : c.lastQuote}
                    </Text>
                  </View>
                </View>

                {c.status === 'waiting' ? (
                  <View className="mt-1 flex flex-wrap items-center gap-1">
                    {c.items.map((ingId, idx) => {
                      const readyOnGrill = isTarget && matchedOrderIndices.has(idx)
                      return (
                        <View
                          key={`${c.uid}-${idx}`}
                          className={`flex items-center gap-0.5 px-1.5 py-0.5 ${
                            readyOnGrill
                              ? 'border border-[#7BD88F]/60 bg-[#7BD88F]/20'
                              : 'border border-[#FFAA5A]/25 bg-[#3A2014]/70'
                          }`}
                        >
                          {readyOnGrill ? (
                            <Check size={10} color="#7BD88F" strokeWidth={3} />
                          ) : null}
                          <Text
                            className={`block text-xs leading-3 ${
                              readyOnGrill ? 'text-[#7BD88F]' : 'text-[#FFF4E2]/90'
                            }`}
                          >
                            {INGREDIENT_MAP[ingId].shortName}
                          </Text>
                        </View>
                      )
                    })}
                  </View>
                ) : (
                  <View className="mt-1 flex items-center justify-between">
                    <Text
                      className={`block text-xs font-bold leading-4 ${
                        c.status === 'happy' ? 'text-[#7BD88F]' : 'text-[#FF4D3D]'
                      }`}
                    >
                      {c.status === 'happy' ? `满意离场 +${c.lastCoins}金` : '差评离场'}
                    </Text>
                  </View>
                )}

                <View className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#FFF4E2]/15">
                  <View
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.round(ratio * 100)}%`,
                      backgroundColor: barColor,
                    }}
                  />
                </View>
              </View>
            )
          })}
        </View>

        {/* 动态手持工具引导条 / 短瞬出餐反馈条 */}
        <View
          className={`mt-1 flex h-7 items-center justify-between border-b px-1 ${
            isSeasoningMode && !banner
              ? 'border-[#FF8A2A]/60 bg-[#3A2014]/45'
              : 'border-[#FFAA5A]/15'
          }`}
        >
          {banner ? (
            <View className="flex w-full items-center justify-between gap-2">
              <Text
                className={`bbq-font-brand block shrink-0 text-xs font-bold leading-4 ${
                  banner.tone === 'fever'
                    ? 'text-[#FFC46B]'
                    : banner.tone === 'perfect'
                      ? 'text-[#7BD88F]'
                      : banner.tone === 'bad'
                        ? 'text-[#FF4D3D]'
                        : 'text-[#FFC46B]'
                }`}
              >
                {banner.title}
              </Text>
              <Text className="block truncate text-xs leading-4 text-[#FFE2C4]/75">
                {banner.detail}
              </Text>
            </View>
          ) : (
            <Text
              className={`block truncate text-xs leading-4 ${
                isSeasoningMode ? 'font-semibold text-[#FFC46B]' : 'text-[#FFE2C4]/75'
              }`}
            >
              {TOOL_GUIDE_TEXT[activeTool]}
            </Text>
          )}
        </View>
      </View>

      {/* 核心炭火烤炉舞台：道具与粒子层置于无裁切 z-30 浮层 */}
      <View className="relative flex flex-1 flex-col justify-center overflow-visible px-2 py-1">
        {/* 炭火常驻呼吸 / Fever 脉冲光晕 */}
        <View
          className={`pointer-events-none absolute inset-x-1 bottom-1 top-1 rounded-full ${
            isFever ? 'bbq-fever-radial bbq-anim-fever' : 'bbq-ember-radial bbq-anim-ember'
          }`}
        />

        {/* 翻面瞬燃炭火微闪 */}
        {emberFlashToken > 0 ? (
          <View
            className={`bbq-charcoal-flare pointer-events-none absolute inset-x-4 bottom-3 top-4 rounded-full ${emberFlareClass}`}
          />
        ) : null}

        {/* 上升微烟氛围 */}
        <View className="pointer-events-none absolute inset-x-10 top-5 z-0 flex justify-around">
          <View className="bbq-anim-smoke-1 h-7 w-7 rounded-full bg-[#FFEAD2]/20 blur-sm" />
          <View className="bbq-anim-smoke-2 h-8 w-8 rounded-full bg-[#FFEAD2]/16 blur-sm" />
          <View className="bbq-anim-smoke-3 h-6 w-6 rounded-full bg-[#FFEAD2]/20 blur-sm" />
        </View>

        {/* 铸铁炭火烤炉底座 */}
        <View className="pointer-events-none absolute inset-x-1 bottom-2 top-2 flex items-center justify-center">
          <SafeImage
            assetId="grill-stage"
            mode="aspectFit"
            className="h-full w-full"
            fallbackLabel="炭火烤炉"
          />
        </View>

        {/* 4–6 串烤位网格 */}
        <View className={`relative z-10 grid ${grillGridCols} gap-1 overflow-visible px-2`}>
          {slots.map((skewer, idx) => {
            if (!skewer) {
              return (
                <View
                  key={`empty-${idx}`}
                  className="flex h-48 flex-col items-center justify-center rounded-lg border border-dashed border-[#FFAA5A]/30 active:opacity-80"
                  onClick={() => handleTapEmptySlot(idx)}
                >
                  <Text className="bbq-font-num block text-lg leading-5 text-[#FFC46B]/85">
                    +
                  </Text>
                  <Text className="mt-1 block text-xs leading-4 text-[#FFE2C4]/70">放串</Text>
                </View>
              )
            }

            const def = INGREDIENT_MAP[skewer.ingredientId]
            const activeHeat = getSkewerDisplayHeat(skewer)
            const backHeat = getSkewerBackHeat(skewer)
            const stage = getHeatStage(activeHeat)
            const backStage = getHeatStage(backHeat)
            const burnt = isSkewerBurnt(skewer)
            const showGoldenSprite = activeHeat >= 70
            const showTenderTint = !burnt && activeHeat >= 40 && activeHeat < 70
            const isLiveSizzling = !burnt && activeHeat >= 40
            const isSeasonTarget = isSeasoningMode && !burnt

            const motionClass =
              skewer.flipToken > 0
                ? skewer.flipToken % 2 === 1
                  ? 'bbq-anim-flip-a'
                  : 'bbq-anim-flip-b'
                : skewer.placeToken > 0
                  ? 'bbq-anim-drop'
                  : ''

            const goldRingClass =
              skewer.goldenRingToken === 0
                ? ''
                : skewer.goldenRingToken % 2 === 1
                  ? 'bbq-anim-gold-ring-a'
                  : 'bbq-anim-gold-ring-b'

            const cuminSpeckCount = Math.min(SURFACE_CUMIN_SPECKS.length, skewer.cuminCount * 4)
            const chiliSpeckCount = Math.min(SURFACE_CHILI_SPECKS.length, skewer.chiliCount * 4)

            return (
              <View
                key={skewer.uid}
                className="relative flex h-48 flex-col items-center justify-between overflow-visible px-0.5 pb-1 pt-0.5"
                onClick={() => handleTapSkewer(idx)}
              >
                {/* 手持调料工具时，炉上所有未焦烤串呈现柔和可点目标光晕 */}
                {isSeasonTarget ? (
                  <View className="bbq-skewer-target-glow pointer-events-none absolute inset-0 rounded-full" />
                ) : null}

                {burnt ? (
                  <View
                    className="absolute right-0.5 top-0.5 z-20 flex h-5 w-5 items-center justify-center rounded-full bg-[#FF4D3D]"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleDiscardSkewer(idx)
                    }}
                  >
                    <X size={11} color="#FFF4E2" strokeWidth={2.8} />
                  </View>
                ) : null}

                {/* 顶部调料计数器 */}
                <View className="relative z-10 flex h-4 w-full items-center justify-center gap-0.5 overflow-hidden">
                  {skewer.cuminCount > 0 ? (
                    <Text className="bbq-font-num block bg-[#FFC46B]/30 px-1 text-xs leading-3 text-[#FFC46B]">
                      孜{skewer.cuminCount}
                    </Text>
                  ) : null}
                  {skewer.chiliCount > 0 ? (
                    <Text className="bbq-font-num block bg-[#D7262E]/80 px-1 text-xs leading-3 text-[#FFF4E2]">
                      辣{skewer.chiliCount}
                    </Text>
                  ) : null}
                  {skewer.sauceCount > 0 ? (
                    <Text className="bbq-font-num block bg-[#FF7A1A]/45 px-1 text-xs leading-3 text-[#FFEAD2]">
                      酱
                    </Text>
                  ) : null}
                </View>

                {/* 烤串贴图主体（双层 raw/golden 叠合零闪烁 + 无 overflow-hidden 裁切） */}
                <View
                  className={`relative z-10 flex h-32 w-full items-center justify-center overflow-visible ${
                    skewer.burnShakeToken > 0 && burnt ? 'bbq-anim-burn' : ''
                  }`}
                >
                  {/* 初进黄金区扩张金环闪效 */}
                  {skewer.goldenRingToken > 0 && !burnt ? (
                    <View
                      className={`pointer-events-none absolute inset-x-1 top-2 h-24 rounded-full border-2 border-[#FFC46B] ${goldRingClass}`}
                    />
                  ) : null}

                  <View
                    className={`relative h-full w-full ${motionClass} ${
                      burnt ? 'bbq-skewer-burnt' : showTenderTint ? 'bbq-skewer-tender' : ''
                    }`}
                  >
                    <View
                      className={`absolute inset-0 ${
                        showGoldenSprite ? 'opacity-0' : 'opacity-100'
                      }`}
                    >
                      <SafeImage
                        assetId={def.rawAsset}
                        mode="aspectFit"
                        className="h-full w-full"
                        fallbackLabel={def.shortName}
                      />
                    </View>
                    <View
                      className={`absolute inset-0 ${
                        showGoldenSprite ? 'opacity-100' : 'opacity-0'
                      }`}
                    >
                      <SafeImage
                        assetId={def.goldenAsset}
                        mode="aspectFit"
                        className="h-full w-full"
                        fallbackLabel={def.shortName}
                      />
                    </View>

                    {/* 串面常驻金黄孜然粒（随 cuminCount 增密） */}
                    {cuminSpeckCount > 0 && !burnt ? (
                      <View className="pointer-events-none absolute inset-0">
                        {SURFACE_CUMIN_SPECKS.slice(0, cuminSpeckCount).map((pt, i) => (
                          <View
                            key={`sc-${i}`}
                            className="absolute h-1 w-1 rounded-full bg-[#FFE28A]"
                            style={{ left: pt.left, top: pt.top }}
                          />
                        ))}
                      </View>
                    ) : null}

                    {/* 串面常驻红辣碎贴点（随 chiliCount 增密） */}
                    {chiliSpeckCount > 0 && !burnt ? (
                      <View className="pointer-events-none absolute inset-0">
                        {SURFACE_CHILI_SPECKS.slice(0, chiliSpeckCount).map((pt, i) => (
                          <View
                            key={`sh-${i}`}
                            className="absolute h-1 w-1 rounded-full bg-[#FF4D3D]"
                            style={{ left: pt.left, top: pt.top }}
                          />
                        ))}
                      </View>
                    ) : null}

                    {/* 串面常驻油亮酱釉高光点（sauceCount > 0） */}
                    {skewer.sauceCount > 0 && !burnt ? (
                      <View className="pointer-events-none absolute inset-0">
                        {SURFACE_GLAZE_GLEAMS.map((g, i) => (
                          <View
                            key={`sg-${i}`}
                            className="bbq-anim-gleam absolute h-1.5 w-1.5 rounded-full bg-[#FFF4E2]"
                            style={{ left: g.left, top: g.top, animationDelay: g.delay }}
                          />
                        ))}
                      </View>
                    ) : null}
                  </View>

                  {/* 鲜嫩/黄金活态滋滋微火花 */}
                  {isLiveSizzling ? (
                    <View className="pointer-events-none absolute inset-0">
                      <View
                        className="bbq-anim-sizzle-1 absolute left-2 top-8 h-1 w-1 rounded-full bg-[#FFC46B]"
                        style={{ '--sx': '-4px' } as CSSProperties}
                      />
                      <View
                        className="bbq-anim-sizzle-2 absolute right-2 top-12 h-1.5 w-1.5 rounded-full bg-[#FF9436]"
                        style={{ '--sx': '5px' } as CSSProperties}
                      />
                      <View
                        className="bbq-anim-sizzle-3 absolute left-1/2 top-6 h-1 w-1 rounded-full bg-[#FFF4E2]"
                        style={{ '--sx': '2px' } as CSSProperties}
                      />
                    </View>
                  ) : null}

                  {/* 烤糊黑烟 */}
                  {burnt ? (
                    <View className="pointer-events-none absolute inset-x-0 top-1 flex justify-center gap-1">
                      <View className="bbq-anim-smoke-1 h-4 w-4 rounded-full bg-[#1C1412]/80 blur-sm" />
                      <View className="bbq-anim-smoke-2 h-3 w-3 rounded-full bg-[#241A16]/75 blur-sm" />
                    </View>
                  ) : null}
                </View>

                {/* 独立无裁切道具与粒子动效层（pointer-events-none z-30） */}
                {skewer.fxType !== 'none' ? (
                  <View
                    key={`fx-${skewer.fxToken}`}
                    className="pointer-events-none absolute inset-0 z-30 overflow-visible"
                  >
                    {/* 放串落炉白烟 */}
                    {skewer.fxType === 'place' ? (
                      <View className="absolute inset-x-0 top-10 flex justify-center gap-2">
                        <View className="bbq-anim-place-steam h-5 w-5 rounded-full bg-[#FFF4E2]/50 blur-sm" />
                        <View className="bbq-anim-place-steam h-4 w-4 rounded-full bg-[#FFEAD2]/40 blur-sm" />
                      </View>
                    ) : null}

                    {/* 翻面：8 颗双向油星 + 热气 + 串顶「翻面!」浮字 */}
                    {skewer.fxType === 'flip' ? (
                      <View className="relative h-full w-full overflow-visible">
                        <View className="bbq-anim-float-label absolute inset-x-0 -top-4 flex justify-center">
                          <Text className="bbq-font-brand bbq-fx-text-shadow block whitespace-nowrap text-xs font-bold text-[#FFC46B]">
                            翻面!
                          </Text>
                        </View>
                        <View className="absolute left-1/2 top-16">
                          {FLIP_SPARKS.map((sp, i) => (
                            <View
                              key={`fl-${i}`}
                              className="bbq-anim-oil-spark absolute h-1.5 w-1.5 rounded-full"
                              style={
                                {
                                  backgroundColor: sp.color,
                                  animationDelay: sp.delay,
                                  '--sx1': sp.sx1,
                                  '--sy1': sp.sy1,
                                  '--sx2': sp.sx2,
                                  '--sy2': sp.sy2,
                                } as CSSProperties
                              }
                            />
                          ))}
                        </View>
                        <View className="absolute inset-x-0 top-10 flex justify-center">
                          <View className="bbq-anim-place-steam h-5 w-5 rounded-full bg-[#FFF4E2]/45 blur-sm" />
                        </View>
                      </View>
                    ) : null}

                    {/* 撒孜然：手绘孜然罐倒倾连抖 2 下 + 15 颗金黄孜然粒倾泻 + 「+孜然」浮字 */}
                    {skewer.fxType === 'cumin' ? (
                      <View className="relative h-full w-full overflow-visible">
                        <View className="bbq-anim-float-label absolute inset-x-0 -top-6 flex justify-center">
                          <Text className="bbq-font-brand bbq-fx-text-shadow block whitespace-nowrap text-xs font-bold text-[#FFC46B]">
                            +孜然
                          </Text>
                        </View>
                        <View className="bbq-anim-jar-shake absolute -top-6 right-0 h-11 w-11">
                          <SafeImage
                            assetId="icon-cumin"
                            mode="aspectFit"
                            className="h-full w-full"
                          />
                        </View>
                        <View className="absolute left-1/2 top-4">
                          {SPICE_GRAINS.map((g, i) => (
                            <View
                              key={`cg-${i}`}
                              className={`bbq-anim-spice-spray absolute rounded-full ${g.sizeClass}`}
                              style={
                                {
                                  backgroundColor:
                                    g.tint === 'a'
                                      ? '#FFC46B'
                                      : g.tint === 'b'
                                        ? '#FFE28A'
                                        : '#E89B2D',
                                  animationDelay: g.delay,
                                  '--px1': g.px1,
                                  '--px2': g.px2,
                                  '--py2': g.py2,
                                } as CSSProperties
                              }
                            />
                          ))}
                        </View>
                      </View>
                    ) : null}

                    {/* 撒辣椒：手绘辣椒罐倒倾连抖 2 下 + 15 颗红橙辣碎倾泻 + 「+辣椒」浮字 */}
                    {skewer.fxType === 'chili' ? (
                      <View className="relative h-full w-full overflow-visible">
                        <View className="bbq-anim-float-label absolute inset-x-0 -top-6 flex justify-center">
                          <Text className="bbq-font-brand bbq-fx-text-shadow block whitespace-nowrap text-xs font-bold text-[#FF6A55]">
                            +辣椒
                          </Text>
                        </View>
                        <View className="bbq-anim-jar-shake absolute -top-6 right-0 h-11 w-11">
                          <SafeImage
                            assetId="icon-chili"
                            mode="aspectFit"
                            className="h-full w-full"
                          />
                        </View>
                        <View className="absolute left-1/2 top-4">
                          {SPICE_GRAINS.map((g, i) => (
                            <View
                              key={`hg-${i}`}
                              className={`bbq-anim-spice-spray absolute rounded-full ${g.sizeClass}`}
                              style={
                                {
                                  backgroundColor:
                                    g.tint === 'a'
                                      ? '#FF4D3D'
                                      : g.tint === 'b'
                                        ? '#D7262E'
                                        : '#FF7A1A',
                                  animationDelay: g.delay,
                                  '--px1': g.px1,
                                  '--px2': g.px2,
                                  '--py2': g.py2,
                                } as CSSProperties
                              }
                            />
                          ))}
                        </View>
                      </View>
                    ) : null}

                    {/* 刷秘制酱：手绘酱刷来回涂刷 2 笔 + 柔边琥珀扫光 + 6 颗液滴 + 「+秘制酱」浮字 */}
                    {skewer.fxType === 'sauce' ? (
                      <View className="relative h-full w-full overflow-visible">
                        <View className="bbq-anim-float-label absolute inset-x-0 -top-6 flex justify-center">
                          <Text className="bbq-font-brand bbq-fx-text-shadow block whitespace-nowrap text-xs font-bold text-[#FFAD52]">
                            +秘制酱
                          </Text>
                        </View>
                        <View className="bbq-anim-glaze-sweep bbq-sauce-sheen absolute inset-x-1 top-10 h-20 rounded-full" />
                        <View className="bbq-anim-brush-stroke absolute right-0 top-5 h-12 w-12">
                          <SafeImage
                            assetId="icon-brush"
                            mode="aspectFit"
                            className="h-full w-full"
                          />
                        </View>
                        {SAUCE_DROPS.map((d, i) => (
                          <View
                            key={`sd-${i}`}
                            className="bbq-anim-sauce-drop absolute left-1/2 h-1.5 w-1.5 rounded-full bg-[#FF9436]"
                            style={
                              {
                                top: d.topPct,
                                animationDelay: d.delay,
                                '--dx1': d.dx1,
                                '--dy1': d.dy1,
                                '--dx2': d.dx2,
                                '--dy2': d.dy2,
                              } as CSSProperties
                            }
                          />
                        ))}
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {/* 底部火候读数与双面条（手持调料工具时未焦串底线微亮标示可点） */}
                <View
                  className={`relative z-10 w-full px-0.5 pb-0.5 ${
                    isSeasonTarget
                      ? 'border-b-2 border-[#FFC46B]/85'
                      : 'border-b-2 border-transparent'
                  }`}
                >
                  <View className="flex items-center justify-between">
                    <Text className="block truncate text-xs font-semibold leading-3 text-[#FFF4E2]">
                      {def.shortName}
                    </Text>
                    <View className="flex items-center gap-0.5">
                      {!def.singleSide ? (
                        <View
                          className="h-2 w-2 rounded-full border border-[#FFF4E2]/45"
                          style={{ backgroundColor: getHeatBarColor(backStage) }}
                        />
                      ) : null}
                      <Text
                        className="bbq-font-num block text-xs leading-3"
                        style={{ color: burnt ? '#FF4D3D' : getHeatBarColor(stage) }}
                      >
                        {Math.round(activeHeat)}
                      </Text>
                    </View>
                  </View>

                  <View className="relative mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#0B0D22]/75">
                    <View
                      className={`h-full rounded-full ${
                        stage === 'golden' ? 'bbq-heat-gold-glow' : ''
                      }`}
                      style={{
                        width: `${Math.min(100, Math.round(activeHeat))}%`,
                        backgroundColor: getHeatBarColor(stage),
                      }}
                    />
                    <View className="bbq-tick-70 pointer-events-none absolute inset-y-0 w-0.5 bg-[#FFF4E2]/55" />
                    <View className="bbq-tick-90 pointer-events-none absolute inset-y-0 w-0.5 bg-[#FF4D3D]/80" />
                  </View>

                  <Text
                    className="mt-0.5 block text-center text-xs leading-3"
                    style={{ color: burnt ? '#FF4D3D' : '#FFE2C4' }}
                  >
                    {burnt
                      ? '烤糊·点清'
                      : def.singleSide
                        ? `单面·${getHeatStageLabel(stage)}`
                        : `${skewer.activeSide === 'A' ? '正' : '反'}·${getHeatStageLabel(stage)}`}
                  </Text>
                </View>
              </View>
            )
          })}
        </View>

        {/* 装盘出餐闪效层：搪瓷铁盘弹出收串 + 5 枚铜钱飞向顶部金币栏 */}
        {serveFx ? (
          <View
            key={`serve-${serveFx.token}`}
            className="pointer-events-none absolute inset-x-0 top-4 z-40 flex flex-col items-center overflow-visible"
          >
            <View className="bbq-anim-serve-plate flex flex-col items-center">
              <View className="h-16 w-20">
                <SafeImage assetId="icon-plate" mode="aspectFit" className="h-full w-full" />
              </View>
              <Text className="bbq-font-num bbq-ember-num -mt-1 block text-base font-bold leading-5">
                +{serveFx.coins} 金币
              </Text>
            </View>

            <View className="relative h-0 w-0 overflow-visible">
              {SERVE_COINS.map((coin, i) => (
                <View
                  key={`scoin-${i}`}
                  className="bbq-anim-coin-fly absolute -left-3 -top-6 h-5 w-5"
                  style={
                    {
                      animationDelay: coin.delay,
                      '--cx0': coin.cx0,
                      '--cx1': coin.cx1,
                      '--cx2': coin.cx2,
                    } as CSSProperties
                  }
                >
                  <SafeImage assetId="icon-coin" mode="aspectFit" className="h-full w-full" />
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </View>

      {/* 底部营业操作栏：食材盘 + 手持工具 4 键切换栏 + 独立通栏「装盘出餐」（375x812 紧凑零溢出） */}
      <View className="border-t border-[#FFAA5A]/20 bg-[#0B0D22]/95 px-2.5 pb-2.5 pt-1.5">
        {/* 6/7 食材一屏全显网格 */}
        <View className={`grid ${ingredientGridCols} w-full gap-1`}>
          {availableIngredients.map((ing) => {
            const neededByActive =
              activeTarget?.status === 'waiting' && activeTarget.items.includes(ing.id)
            return (
              <View
                key={ing.id}
                className={`relative flex min-w-0 flex-col items-center rounded-lg py-1 active:opacity-80 ${
                  neededByActive
                    ? 'border border-[#FF8A2A] bg-[#3A2014]/90'
                    : 'border border-[#FFAA5A]/15 bg-[#1B162C]/80'
                }`}
                onClick={() => handlePlaceIngredient(ing.id)}
              >
                {neededByActive ? (
                  <View className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#FFC46B]" />
                ) : null}
                <View className="h-7 w-5">
                  <SafeImage
                    assetId={ing.goldenAsset}
                    mode="aspectFit"
                    className="h-full w-full"
                    fallbackLabel={ing.shortName}
                  />
                </View>
                <Text className="mt-0.5 block w-full truncate text-center text-xs font-medium leading-3 text-[#FFF4E2]">
                  {ing.shortName}
                </Text>
                <Text className="bbq-font-num mt-0.5 block text-xs leading-3 text-[#FFC46B]/85">
                  {ing.price}金
                </Text>
              </View>
            )
          })}
        </View>

        {/* 手持工具 4 等分切换栏：翻面（默认高亮）/ 撒孜然 / 撒辣椒 / 刷秘制酱 */}
        <View className="mt-1.5 grid w-full grid-cols-4 gap-1.5">
          <Button
            className={`flex h-9 w-full min-w-0 items-center justify-center gap-1 rounded-lg px-1 py-0 ${
              activeTool === 'flip' ? 'bbq-wood-btn-active' : 'bbq-wood-btn'
            }`}
            onClick={() => handleSelectTool('flip')}
          >
            <RotateCcw
              size={14}
              color={activeTool === 'flip' ? '#2A1206' : '#FFC46B'}
              strokeWidth={2.4}
            />
            <Text
              className={`bbq-font-brand block whitespace-nowrap text-xs leading-4 ${
                activeTool === 'flip' ? 'font-bold text-[#2A1206]' : 'font-semibold text-[#FFF4E2]'
              }`}
            >
              翻面
            </Text>
          </Button>

          <Button
            className={`flex h-9 w-full min-w-0 items-center justify-center gap-0.5 rounded-lg px-1 py-0 ${
              activeTool === 'cumin' ? 'bbq-wood-btn-active' : 'bbq-wood-btn'
            }`}
            onClick={() => handleSelectTool('cumin')}
          >
            <View className="h-4 w-4 shrink-0">
              <SafeImage assetId="icon-cumin" mode="aspectFit" className="h-full w-full" />
            </View>
            <Text
              className={`bbq-font-brand block whitespace-nowrap text-xs leading-4 ${
                activeTool === 'cumin' ? 'font-bold text-[#2A1206]' : 'font-semibold text-[#FFF4E2]'
              }`}
            >
              撒孜然
            </Text>
          </Button>

          <Button
            className={`flex h-9 w-full min-w-0 items-center justify-center gap-0.5 rounded-lg px-1 py-0 ${
              activeTool === 'chili' ? 'bbq-wood-btn-active' : 'bbq-wood-btn'
            }`}
            onClick={() => handleSelectTool('chili')}
          >
            <View className="h-4 w-4 shrink-0">
              <SafeImage assetId="icon-chili" mode="aspectFit" className="h-full w-full" />
            </View>
            <Text
              className={`bbq-font-brand block whitespace-nowrap text-xs leading-4 ${
                activeTool === 'chili' ? 'font-bold text-[#2A1206]' : 'font-semibold text-[#FFF4E2]'
              }`}
            >
              撒辣椒
            </Text>
          </Button>

          <Button
            className={`flex h-9 w-full min-w-0 items-center justify-center gap-0.5 rounded-lg px-1 py-0 ${
              activeTool === 'sauce' ? 'bbq-wood-btn-active' : 'bbq-wood-btn'
            }`}
            onClick={() => handleSelectTool('sauce')}
          >
            <View className="h-4 w-4 shrink-0">
              <SafeImage assetId="icon-brush" mode="aspectFit" className="h-full w-full" />
            </View>
            <Text
              className={`bbq-font-brand block whitespace-nowrap text-xs leading-4 ${
                activeTool === 'sauce' ? 'font-bold text-[#2A1206]' : 'font-semibold text-[#FFF4E2]'
              }`}
            >
              刷秘制酱
            </Text>
          </Button>
        </View>

        {/* 独立醒目主按钮：装盘出餐 */}
        <Button
          className={`bbq-font-brand mt-1.5 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border-0 py-0 ${
            allNeededOnGrill
              ? 'bbq-cta-primary text-[#2A1206]'
              : 'bg-[#FF7A1A]/65 text-[#2A1206]'
          }`}
          onClick={handleServe}
        >
          <View className="h-5 w-5 shrink-0">
            <SafeImage assetId="icon-plate" mode="aspectFit" className="h-full w-full" />
          </View>
          <Text className="bbq-font-brand block whitespace-nowrap text-sm font-bold leading-5 text-[#2A1206]">
            装盘出餐
          </Text>
        </Button>
      </View>
    </View>
  )
}
