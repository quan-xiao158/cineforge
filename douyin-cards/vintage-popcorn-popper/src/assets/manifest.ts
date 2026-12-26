export const ASSETS = {
  "shop-front": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/imagex-q75/6b23b6716092.jpg",
  "popper-stage": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/1eb1fc939ce3.png",
  "popper-spin-sheet": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/b474b0033dac.png",
  "gauge-dial": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/97b0cab3072b.png",
  "basket-corn": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/33dc973efdf4.png",
  "basket-rice": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/dc09c30a7738.png",
  "basket-ricecake": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/eb2f4a69060c.png",
  "basket-raw": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/f0723abbc0ab.png",
  "basket-halfburnt": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/ec5c76194567.png",
  "basket-burnt": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/565efa9e98e2.png",
  "char-grandpa-happy": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/faae608037ab.png",
  "char-boy-happy": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/f5d6caf7eb04.png",
  "char-girl-happy": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/d5884666d010.png",
  "char-student-happy": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/9c28414ab787.png",
  "char-auntie-happy": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/4f113134c769.png",
  "char-grandpa-shocked": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/7e0b1450fd36.png",
  "char-boy-shocked": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/0ca14013fc2c.png",
  "char-girl-shocked": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/1236864f9e24.png",
  "char-student-shocked": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/5b400b1f5331.png",
  "char-auntie-shocked": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/3a7e7605d1c4.png",
  "icon-crank": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/ee01d59012c2.png",
  "icon-sugar": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/54eb27c2c69a.png",
  "icon-mug": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/c489709d42ea.png",
  "icon-corn": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/9d005738eb49.png",
  "icon-sausage": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/0bb189bc9257.png",
  "icon-maltsugar": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/16c484c3e952.png",
  "icon-megaphone": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/4766f6b826e1.png",
  "icon-coin": "https://lf-aihub.douyinpic.com/obj/developer/card_7723492847491582756_ext/6a30470cd016.png",
} as const;

export const AUDIO_ASSETS = {
  sfx_crank: "https://lf-aihub.douyinvod.com/obj/developer/card_7723492847491582756_ext/2451aa0a2d80.mp3",
  sfx_coal: "https://lf-aihub.douyinvod.com/obj/developer/card_7723492847491582756_ext/1a110582e17b.mp3",
  sfx_warn_voice: "https://lf-aihub.douyinvod.com/obj/developer/card_7723492847491582756_ext/88e310c0512f.mp3",
  sfx_pop_god: "https://lf-aihub.douyinvod.com/obj/developer/card_7723492847491582756_ext/850a7fd26b7f.mp3",
  sfx_pop_good: "https://lf-aihub.douyinvod.com/obj/developer/card_7723492847491582756_ext/205e948f0218.mp3",
  sfx_pop_early: "https://lf-aihub.douyinvod.com/obj/developer/card_7723492847491582756_ext/a91c945a9a68.mp3",
  sfx_pop_uneven: "https://lf-aihub.douyinvod.com/obj/developer/card_7723492847491582756_ext/8b62406ebc68.mp3",
  sfx_pop_explode: "https://lf-aihub.douyinvod.com/obj/developer/card_7723492847491582756_ext/88f56cd6612e.mp3",
} as const;

export type AssetId = keyof typeof ASSETS;
export type AudioAssetKey = keyof typeof AUDIO_ASSETS;
