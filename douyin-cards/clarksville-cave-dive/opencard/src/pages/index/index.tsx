import { useCallback, useEffect, useRef, useState } from 'react'
import { Image, Text, View } from '@tarojs/components'
import Taro, {
  useCardTaro,
  useDidShow,
  useLoad,
  useReady,
} from '@tarojs/taro'
import { navigateToMiniProgram } from '@open-dy/vibecoding-sdk-opencard/interest-card/runtime/opencard'
import { CARD_IMAGE_ASSETS } from '@/assets/manifest'
import {
  CARD_GEAR_OPTIONS,
  getCardGearOption,
  type PreselectGearId,
} from '@/data/cave-card'
import {
  extractOpenCardLoadData,
  resolveCardData,
  type OpenCardLoadData,
} from '@/services/card-data'
import './index.css'

type RectResult = {
  height?: number
  width?: number
}

type MinimalSelectorQuery = {
  select: (selector: string) => {
    boundingClientRect: () => unknown
  }
  exec: (cb: (res: unknown[]) => void) => void
}

type PageWithSetData = {
  setData?: (payload: Record<string, unknown>) => void
}

const COMPACT_HEIGHT_THRESHOLD = 345

export default function IndexPage() {
  const taroRef = useRef<openCardTaro>()
  const pageRef = useRef<PageWithSetData | null>(
    (Taro.getCurrentInstance().page as PageWithSetData | null) ?? null,
  )
  const mountedRef = useRef(true)
  const bootstrappedRef = useRef(false)
  const ttiSentRef = useRef(false)
  const loadDataRef = useRef<OpenCardLoadData>()
  const measureTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [selectedId, setSelectedId] = useState<PreselectGearId>('reel')
  const [hasInteracted, setHasInteracted] = useState(false)
  const [isCompact, setIsCompact] = useState(false)

  const selectedGear = getCardGearOption(selectedId)

  const markActualTti = useCallback(() => {
    if (ttiSentRef.current) return
    ttiSentRef.current = true
    try {
      pageRef.current?.setData?.({
        __lynx_timing_actual_tti: Date.now(),
      })
    } catch {
      // ignore unsupported timing host
    }
  }, [])

  const measureRootHeight = useCallback(() => {
    const taro = taroRef.current
    if (!taro || !mountedRef.current) return
    try {
      const query = taro.createSelectorQuery() as unknown as MinimalSelectorQuery
      const node = query.select('#cave-widget-root')
      node.boundingClientRect()
      query.exec((results) => {
        if (!mountedRef.current) return
        const rect = results?.[0] as RectResult | undefined
        const h = Number(rect?.height ?? 0)
        if (h > 0) {
          setIsCompact(h <= COMPACT_HEIGHT_THRESHOLD)
        }
      })
    } catch {
      // keep default layout if measurement fails
    }
  }, [])

  const scheduleMeasure = useCallback(() => {
    if (measureTimerRef.current !== null) {
      clearTimeout(measureTimerRef.current)
    }
    measureTimerRef.current = setTimeout(() => {
      measureTimerRef.current = null
      measureRootHeight()
    }, 60)
  }, [measureRootHeight])

  const bootstrapCardData = useCallback(async () => {
    const taro = taroRef.current
    if (!taro) return
    await resolveCardData(taro, loadDataRef.current)
    if (!mountedRef.current) return
    markActualTti()
    scheduleMeasure()
  }, [markActualTti, scheduleMeasure])

  const tryBootstrapCardData = useCallback(() => {
    if (bootstrappedRef.current || !taroRef.current) {
      return
    }
    bootstrappedRef.current = true
    void bootstrapCardData()
  }, [bootstrapCardData])

  useEffect(() => {
    return () => {
      mountedRef.current = false
      if (measureTimerRef.current !== null) {
        clearTimeout(measureTimerRef.current)
        measureTimerRef.current = null
      }
    }
  }, [])

  useLoad((...args: unknown[]) => {
    const query = args[0] as Record<string, unknown> | undefined
    const data = args[1] as OpenCardLoadData | undefined
    loadDataRef.current = extractOpenCardLoadData(query, data)
    tryBootstrapCardData()
  })

  useCardTaro((taro) => {
    taroRef.current = taro
    tryBootstrapCardData()
    scheduleMeasure()
  })

  useReady(() => {
    scheduleMeasure()
    markActualTti()
  })

  useDidShow(() => {
    scheduleMeasure()
  })

  const handleSelectGear = useCallback((id: PreselectGearId) => {
    setSelectedId(id)
    setHasInteracted(true)
  }, [])

  const handleEnterPrep = useCallback(() => {
    const taro = taroRef.current
    if (!taro) return
    const targetPath = `pages/index/index?preselect=${encodeURIComponent(selectedId)}`
    void navigateToMiniProgram(taro, {
      path: targetPath,
    }).catch((err: unknown) => {
      console.warn('[opencard] navigateToMiniProgram failed', err)
      try {
        taro.getBusinessLogManager?.()?.error({
          event: 'card.navigate.failed',
          message: JSON.stringify({
            targetPath,
            reason: err instanceof Error ? err.message : String(err),
          }),
        })
      } catch {
        // silent on unsupported host
      }
    })
  }, [selectedId])

  const evalSummaryText = hasInteracted
    ? `${selectedGear.name} · ${selectedGear.boostLabel}`
    : `${selectedGear.boostLabel} · ${selectedGear.tag}`

  const ctaLabelText = `带${selectedGear.name}去整备`

  return (
    <View
      id="cave-widget-root"
      className={isCompact ? 'widget-root cave-root is-compact' : 'widget-root cave-root'}
    >
      <View
        className="widget-body cave-body"
        __lynx_timing_flag="__lynx_timing_actual_fmp"
      >
        <Image
          className="cave-hero-image"
          src={CARD_IMAGE_ASSETS.cardHero}
          mode="aspectFill"
          ariaLabel="深潜克拉克斯洞装备岩台主视觉"
        />
        <View className="cave-top-scrim" />
        <View className="cave-bottom-scrim" />

        <View className="cave-content-layer">
          <View className="cave-brand-row">
            <View className="cave-brand-badge">
              <View className="cave-brand-dot" />
              <Text className="cave-brand-name">深潜克拉克斯洞</Text>
            </View>
            <View className="cave-depth-pill">
              <Text className="cave-depth-text">水深 28.5m · 7.2℃</Text>
            </View>
          </View>

          <View className="cave-bottom-stack">
            <View className="cave-headline-block">
              <Text className="cave-eyebrow">水下暗河 · 零水面出口</Text>
              <Text className="cave-title">下潜前最后一格</Text>
              <Text className="cave-title">你带哪件？</Text>
            </View>

            <View className="cave-feedback-bar">
              <View className="cave-feedback-accent" />
              <View className="cave-feedback-texts">
                <Text className="cave-feedback-stat">{evalSummaryText}</Text>
                <Text className="cave-feedback-note">{selectedGear.note}</Text>
              </View>
            </View>

            <View className="cave-gear-row">
              {CARD_GEAR_OPTIONS.map((item) => {
                const isActive = item.id === selectedId
                return (
                  <View
                    key={item.id}
                    className={isActive ? 'cave-gear-card is-selected' : 'cave-gear-card'}
                    ariaLabel={`选择${item.name}`}
                    onClick={() => handleSelectGear(item.id)}
                  >
                    <View className="cave-gear-img-wrap">
                      <Image
                        className="cave-gear-img"
                        src={item.image}
                        mode="aspectFit"
                        ariaLabel={item.name}
                      />
                    </View>
                    <Text className={isActive ? 'cave-gear-name is-selected' : 'cave-gear-name'}>
                      {item.name}
                    </Text>
                  </View>
                )
              })}
            </View>

            <View
              className="cave-cta-btn"
              ariaLabel={ctaLabelText}
              onClick={handleEnterPrep}
            >
              <Text className="cave-cta-text">{`${ctaLabelText} ›`}</Text>
            </View>
          </View>
        </View>
      </View>
    </View>
  )
}
