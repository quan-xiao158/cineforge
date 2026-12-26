import { CARD_IMAGE_ASSETS } from '@/assets/manifest'

export type PreselectGearId = 'gps' | 'foil' | 'stove'

export interface CardGearOption {
  id: PreselectGearId
  name: string
  image: string
  tag: string
  boostLabel: string
  note: string
}

export const CARD_GEAR_OPTIONS: CardGearOption[] = [
  {
    id: 'gps',
    name: '离线轨迹仪',
    image: CARD_IMAGE_ASSETS.eqGps,
    tag: '主脊防偏航',
    boostLabel: '白毛风迷途风险 -80%',
    note: '大雾遮蔽石海与岔路口，唯有离线轨迹稳住撤离方向。',
  },
  {
    id: 'foil',
    name: '铝箔急救毯',
    image: CARD_IMAGE_ASSETS.eqFoil,
    tag: '锁温急救层',
    boostLabel: '急迫失温流失 -45%',
    note: '体感跌破零下二十度时，反光层能多守住关键回温窗口。',
  },
  {
    id: 'stove',
    name: '高原气罐炉',
    image: CARD_IMAGE_ASSETS.eqStove,
    tag: '热源化雪水',
    boostLabel: '营地回温 +1.2℃ / 补水',
    note: '高海拔冻土无活水，能烧开一锅热雪水才能稳住核心体温。',
  },
]

export function getCardGearOption(id: PreselectGearId): CardGearOption {
  return CARD_GEAR_OPTIONS.find((item) => item.id === id) ?? CARD_GEAR_OPTIONS[0]
}
