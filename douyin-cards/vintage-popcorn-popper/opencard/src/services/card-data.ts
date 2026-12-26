import type { CardData } from '../../card-data/types'
import { loadCardPayload } from './card-data-source'

/** 平台 Card onLoad(query, data) 第二参；字段名与基础库一致（含 userInitialData 拼写） */
export type OpenCardLoadData = {
  stateData?: unknown
  userInitialData?: unknown
}

const NO_SERVER = Symbol('no-server')

function parseCardDataPayload(raw: unknown): CardData | typeof NO_SERVER | null {
  if (raw == null) {
    return null
  }

  let parsed: unknown = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch {
      console.error('[card-data] failed to parse CardData JSON string')
      return null
    }
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return null
  }

  const record = parsed as Record<string, unknown>
  if (record.__noServer === true) {
    return NO_SERVER
  }
  if (typeof record.contractVersion === 'string' && record.views && typeof record.views === 'object') {
    return parsed as CardData
  }

  return null
}

/**
 * 从 Card onLoad(query, data) 提取 loadData。
 * 优先使用第二参 data；部分运行时可能把字段挂在 query 上。
 */
export function extractOpenCardLoadData(
  query?: Record<string, unknown>,
  data?: OpenCardLoadData,
): OpenCardLoadData | undefined {
  if (data?.stateData !== undefined || data?.userInitialData !== undefined) {
    return data
  }

  if (query?.stateData !== undefined || query?.userInitialData !== undefined) {
    return {
      stateData: query.stateData,
      userInitialData: query.userInitialData,
    }
  }

  return undefined
}

/**
 * 按平台优先级解析 CardData：stateData → userInitialData（均来自 onLoad data）。
 * 不含网络请求。
 */
function resolveLoadPayload(loadData?: OpenCardLoadData): CardData | typeof NO_SERVER | null {
  if (!loadData) {
    return null
  }

  const fromState = parseCardDataPayload(loadData.stateData)
  if (fromState) {
    return fromState
  }

  return parseCardDataPayload(loadData.userInitialData)
}

export function resolveCardDataFromLoadData(loadData?: OpenCardLoadData): CardData | null {
  const payload = resolveLoadPayload(loadData)
  return payload === NO_SERVER ? null : payload
}

/**
 * 安装时选定的默认数据源：业务服务接口或包内数据。
 */
export async function fetchCardData(taro: openCardTaro): Promise<CardData | null> {
  const payload = parseCardDataPayload(await loadCardPayload(taro))
  return payload === NO_SERVER ? null : payload
}

/**
 * Card 渲染数据统一入口：stateData → userInitialData → 安装时选定的数据源。
 */
export async function resolveCardData(
  taro: openCardTaro,
  loadData?: OpenCardLoadData,
): Promise<CardData | null> {
  const fromLoad = resolveLoadPayload(loadData)
  if (fromLoad === NO_SERVER) {
    // 无业务服务是终态；仅允许随包数据源，不能再次请求业务接口。
    const local = parseCardDataPayload(await loadCardPayload(taro, false))
    return local === NO_SERVER ? null : local
  }
  if (fromLoad) {
    return fromLoad
  }

  return fetchCardData(taro)
}

export type * from '../../card-data/types'
