import { useEffect, useRef, useState } from 'react'
import Taro, { useDidHide, useDidShow, useUnload } from '@tarojs/taro'

export function useActualTti(ready: boolean, stage = 'content_ready') {
  const pageRef = useRef(Taro.getCurrentInstance().page)
  const sent = useRef(false)
  const [shown, setShown] = useState(true)

  useDidShow(() => {
    sent.current = false
    setShown(true)
  })
  useDidHide(() => setShown(false))
  useUnload(() => {
    pageRef.current = null
  })

  useEffect(() => {
    const page = pageRef.current
    if (!shown || !ready || sent.current || typeof page?.setData !== 'function') return
    try {
      page.setData({ __lynx_timing_actual_tti: { stage } })
      sent.current = true
    } catch {
      // ignore telemetry failures
    }
  }, [shown, ready, stage])
}
