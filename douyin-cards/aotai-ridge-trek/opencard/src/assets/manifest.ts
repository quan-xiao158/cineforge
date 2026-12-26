export const CARD_IMAGE_ASSETS = {
  cardHero: 'https://lf-aihub.douyinpic.com/obj/developer/card_7723635446420622120_ext/imagex-q75/32d5de8899c6.jpg',
  eqGps: 'https://lf-aihub.douyinpic.com/obj/developer/card_7723635446420622120_ext/55d54254ea6c.png',
  eqFoil: 'https://lf-aihub.douyinpic.com/obj/developer/card_7723635446420622120_ext/d6a0e2c22f49.png',
  eqStove: 'https://lf-aihub.douyinpic.com/obj/developer/card_7723635446420622120_ext/197b65cba3cc.png',
} as const

export type CardImageAssetKey = keyof typeof CARD_IMAGE_ASSETS
