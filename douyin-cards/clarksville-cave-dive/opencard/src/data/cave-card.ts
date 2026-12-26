import { CARD_IMAGE_ASSETS } from '@/assets/manifest'

export type PreselectGearId = 'reel' | 'tank_pony' | 'light_backup'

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
    id: 'reel',
    name: '引导绳轮',
    image: CARD_IMAGE_ASSETS.eqReel,
    tag: '生命引导线',
    boostLabel: '防淤泥失向 +85%',
    note: '零能见度暗河里，唯有黄绳带你回到湖厅出口。',
  },
  {
    id: 'tank_pony',
    name: '备用气瓶',
    image: CARD_IMAGE_ASSETS.eqTankPony,
    tag: '冗余供气保障',
    boostLabel: '应急供气 +110 bar',
    note: '三分法则红线后的保命气源，抵御狭缝耗氧骤升。',
  },
  {
    id: 'light_backup',
    name: '强光副灯',
    image: CARD_IMAGE_ASSETS.eqLightBackup,
    tag: '双光源备份',
    boostLabel: '主灯失效零致盲',
    note: '水下溶洞绝对漆黑，主灯进水时副灯是最后眼睛。',
  },
]

export function getCardGearOption(id: PreselectGearId): CardGearOption {
  return CARD_GEAR_OPTIONS.find((item) => item.id === id) ?? CARD_GEAR_OPTIONS[0]
}
