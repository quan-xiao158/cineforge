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
    tag: '开局赠登山杖',
    boostLabel: '白毛风能见 +14% · 主脊防偏航',
    note: '附赠登山杖，大雾暴雪实时指引玛尼堆方位。',
  },
  {
    id: 'foil',
    name: '铝箔急救毯',
    image: CARD_IMAGE_ASSETS.eqFoil,
    tag: '开局×2张',
    boostLabel: '反射回温升级 +2.4℃',
    note: '配发双倍急救毯，失温临界一键锁温回热。',
  },
  {
    id: 'stove',
    name: '高原气罐炉',
    image: CARD_IMAGE_ASSETS.eqStove,
    tag: '开局赠钛锅套',
    boostLabel: '雪面随时沸水 · 双倍补水回温',
    note: '配齐炉头钛锅套装，积雪路段免营地煮水。',
  },
]

export function getCardGearOption(id: PreselectGearId): CardGearOption {
  return CARD_GEAR_OPTIONS.find((item) => item.id === id) ?? CARD_GEAR_OPTIONS[0]
}
