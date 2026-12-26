import { useEffect, useRef, useState } from 'react'
import Taro, { useDidHide, useDidShow, useUnload } from '@tarojs/taro'

/**
 * 在首屏关键内容画出且主操作可响应时上报一次 Actual TTI。
 * 参考 douyin-interest-card-generate/references/common/first-screen.md
 */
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
      // 观测能力异常不能阻断主交互。
    }
  }, [shown, ready, stage])
}
