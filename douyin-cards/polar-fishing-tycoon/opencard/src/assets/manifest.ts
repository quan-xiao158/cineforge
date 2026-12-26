/**
 * OpenCard 兴趣卡素材清单（由 artist 生成并经 transfer-file 转存后回填 HTTPS 地址）。
 */
export type CardAssetKey =
  | 'card-river-stage'
  | 'fisherman-hero'
  | 'citizen-yellow'
  | 'fish-silver'
  | 'prop-grinder'
  | 'prop-food-steak'
  | 'prop-cash-stack'
  | 'prop-net-stake';

export const CARD_ASSETS: Record<CardAssetKey, string> = {
  'card-river-stage': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/imagex-q75/dae999002355.jpg',
  'fisherman-hero': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/32d66ff4ddfa.png',
  'citizen-yellow': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/4a982a43c3c2.png',
  'fish-silver': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/170143cebc5c.png',
  'prop-grinder': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/f7450c765158.png',
  'prop-food-steak': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/a5af050fe458.png',
  'prop-cash-stack': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/a062d8ba9b47.png',
  'prop-net-stake': 'https://lf-aihub.douyinpic.com/obj/developer/card_7722907433546844968_ext/64ac5708db93.png',
};
