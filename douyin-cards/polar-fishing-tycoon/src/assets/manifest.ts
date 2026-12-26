/**
 * 落地页素材清单（含首页主视觉与 15 项三区玩法精灵，不含宿主 bg-hero 与 app-icon）。
 * 由 artist 生成并经 transfer-file 转存后回填 HTTPS 地址。
 */
export type LandingAssetKey =
  | 'home-stall-front'
  | 'world-map-base'
  | 'card-river-stage'
  | 'fisherman-hero'
  | 'worker-ai'
  | 'citizen-yellow'
  | 'citizen-blue'
  | 'citizen-orange'
  | 'fish-silver'
  | 'prop-grinder'
  | 'prop-food-steak'
  | 'prop-food-soup'
  | 'prop-food-skewer'
  | 'prop-cauldron'
  | 'prop-bbq-grill'
  | 'prop-cash-stack'
  | 'prop-net-stake';

export const LANDING_ASSETS: Record<LandingAssetKey, string> = {
  'home-stall-front': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/imagex-q75/4379335fdbfe.jpg',
  'world-map-base': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/a0e100e1b1ad.jpg',
  'card-river-stage': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/imagex-q75/dae999002355.jpg',
  'fisherman-hero': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/32d66ff4ddfa.png',
  'worker-ai': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/c3a5220bbebf.png',
  'citizen-yellow': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/4a982a43c3c2.png',
  'citizen-blue': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/93ce79a755d9.png',
  'citizen-orange': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/bcf931ef1746.png',
  'fish-silver': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/170143cebc5c.png',
  'prop-grinder': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/f7450c765158.png',
  'prop-food-steak': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/a5af050fe458.png',
  'prop-food-soup': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/c11f2797e4de.png',
  'prop-food-skewer': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/6894e5fe57f8.png',
  'prop-cauldron': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/66f91f6d9e84.png',
  'prop-bbq-grill': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/7cdf9e040068.png',
  'prop-cash-stack': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/a062d8ba9b47.png',
  'prop-net-stake': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/64ac5708db93.png',
};
