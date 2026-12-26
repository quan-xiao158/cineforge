import type { CardData } from './types'

export const localCardData: CardData = {
  contractVersion: '1.0',
  displayMode: 'poster',
  views: {
    initial: {
      title: '下潜前最后一格 你带哪件？',
      subtitle: '水下暗河 · 零水面出口',
      highlight: '带齐关键冗余装备，遵守三分法则安全往返。',
    },
    expanded: {
      title: '深潜克拉克斯洞',
      body: '第一人称水下溶洞往返潜探模拟。',
      tags: ['引导绳轮', '备用气瓶', '强光副灯'],
    },
  },
  meta: {
    source: 'local',
  },
}
