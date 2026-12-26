import { CAVE_ASSETS, type CaveAssetKey } from '@/assets/manifest'

export type GearCategory = 'supply' | 'nav' | 'gear' | 'emergency'

export type GearId =
  | 'tank_main'
  | 'tank_pony'
  | 'tank_nitrox'
  | 'reg_backup'
  | 'light_main'
  | 'light_backup'
  | 'reel'
  | 'arrows'
  | 'drysuit'
  | 'helmet'
  | 'knife'
  | 'fins'
  | 'glowstick'
  | 'computer'
  | 'gel'
  | 'weight'

export interface GearItem {
  id: GearId
  category: GearCategory
  name: string
  desc: string
  weightKg: number
  maxQty: number
  icon: string
  effectTag?: string
  airBar?: number
  required?: boolean
  consumable?: boolean
}

export const GEAR_CATEGORIES: { id: GearCategory; label: string }[] = [
  { id: 'supply', label: '气瓶供气' },
  { id: 'nav', label: '照明导航' },
  { id: 'gear', label: '防寒防护' },
  { id: 'emergency', label: '应急物资' },
]

export const GEAR_ITEMS: GearItem[] = [
  // Supply
  {
    id: 'tank_main',
    category: 'supply',
    name: '钢制主气瓶',
    desc: '单瓶提供 200 bar 呼吸气量',
    weightKg: 6.2,
    maxQty: 2,
    icon: CAVE_ASSETS.eqTankMain,
    effectTag: '+200 bar',
    airBar: 200,
    required: true,
  },
  {
    id: 'tank_pony',
    category: 'supply',
    name: '侧挂备用气瓶',
    desc: '应急冗余瓶，潜行中随时切换补气',
    weightKg: 2.8,
    maxQty: 2,
    icon: CAVE_ASSETS.eqTankPony,
    effectTag: '+110 bar 应急',
    consumable: true,
  },
  {
    id: 'tank_nitrox',
    category: 'supply',
    name: '高氧混气瓶',
    desc: '富氧配比，减缓长途呼吸疲劳',
    weightKg: 4.5,
    maxQty: 1,
    icon: CAVE_ASSETS.eqTankNitrox,
    effectTag: '+150 bar 减疲',
    airBar: 150,
  },
  {
    id: 'reg_backup',
    category: 'supply',
    name: '备用二级头',
    desc: '主阀低温结冰或呛水时稳压止漏',
    weightKg: 0.65,
    maxQty: 1,
    icon: CAVE_ASSETS.eqRegBackup,
    effectTag: '防自由出气',
  },
  // Nav & Lighting
  {
    id: 'light_main',
    category: 'nav',
    name: '罐式洞潜主灯',
    desc: '必备强光，宽束冷白穿透暗河水体',
    weightKg: 1.4,
    maxQty: 1,
    icon: CAVE_ASSETS.eqLightMain,
    effectTag: '强光主束',
    required: true,
  },
  {
    id: 'light_backup',
    category: 'nav',
    name: '强光备用副灯',
    desc: '主灯失效时秒切，防止零光致盲',
    weightKg: 0.38,
    maxQty: 2,
    icon: CAVE_ASSETS.eqLightBackup,
    effectTag: '双光源冗余',
  },
  {
    id: 'reel',
    category: 'nav',
    name: '主引导绳轮',
    desc: '必备生命线，零能见度下指引湖厅出口',
    weightKg: 0.55,
    maxQty: 1,
    icon: CAVE_ASSETS.eqReel,
    effectTag: '防迷失生命线',
    required: true,
  },
  {
    id: 'arrows',
    category: 'nav',
    name: '夜光方向箭标',
    desc: '标记分岔洞口出口方向，显著降低回程迷路',
    weightKg: 0.12,
    maxQty: 4,
    icon: CAVE_ASSETS.eqArrows,
    effectTag: '分岔定向',
    consumable: true,
  },
  // Protection
  {
    id: 'drysuit',
    category: 'gear',
    name: '7mm 干式防寒服',
    desc: '大幅减缓 7.2℃ 冰冷暗河的体温流失',
    weightKg: 2.6,
    maxQty: 1,
    icon: CAVE_ASSETS.eqDrysuit,
    effectTag: '保暖 +60%',
  },
  {
    id: 'helmet',
    category: 'gear',
    name: '防撞洞潜头盔',
    desc: '穿越“胸部压缩机”狭缝抵御顶部撞击',
    weightKg: 0.72,
    maxQty: 1,
    icon: CAVE_ASSETS.eqHelmet,
    effectTag: '狭缝护头',
  },
  {
    id: 'knife',
    category: 'gear',
    name: '钛合金割线刀',
    desc: '快速切断废弃渔线与缠绕绳索，防止耗氧失控',
    weightKg: 0.24,
    maxQty: 1,
    icon: CAVE_ASSETS.eqKnife,
    effectTag: '防缠绕脱困',
  },
  {
    id: 'fins',
    category: 'gear',
    name: '短硬防淤泥蛙鞋',
    desc: '蛙踢控水更稳，显著降低保利暗道扬泥速度',
    weightKg: 1.15,
    maxQty: 1,
    icon: CAVE_ASSETS.eqFins,
    effectTag: '扬泥 -45%',
  },
  // Emergency
  {
    id: 'glowstick',
    category: 'emergency',
    name: '水下荧光棒',
    desc: '掰亮释放翠绿微光，应急照明并沉稳心态',
    weightKg: 0.08,
    maxQty: 3,
    icon: CAVE_ASSETS.eqGlowstick,
    effectTag: '应急微光',
    consumable: true,
  },
  {
    id: 'computer',
    category: 'emergency',
    name: '潜水电脑表',
    desc: '实时校准三分法则折返线，优化巡航耗气',
    weightKg: 0.16,
    maxQty: 1,
    icon: CAVE_ASSETS.eqComputer,
    effectTag: '耗气 -12%',
  },
  {
    id: 'gel',
    category: 'emergency',
    name: '高能补给胶',
    desc: '快速恢复体力 +28%、体温 +10%',
    weightKg: 0.1,
    maxQty: 3,
    icon: CAVE_ASSETS.eqGel,
    effectTag: '体力/回温',
    consumable: true,
  },
  {
    id: 'weight',
    category: 'emergency',
    name: '微调配重铅带',
    desc: '稳定中性浮力，降低湍流与扬泥影响',
    weightKg: 1.6,
    maxQty: 1,
    icon: CAVE_ASSETS.eqWeight,
    effectTag: '浮力稳流',
  },
]

export const GEAR_MAP: Record<GearId, GearItem> = GEAR_ITEMS.reduce(
  (acc, item) => {
    acc[item.id] = item
    return acc
  },
  {} as Record<GearId, GearItem>,
)

export const REQUIRED_GEAR_IDS: GearId[] = ['tank_main', 'reel', 'light_main']

export const RECOMMENDED_MAX_WEIGHT_KG = 18

export interface CaveSegment {
  id: string
  index: number
  name: string
  startPct: number
  endPct: number
  minDepthM: number
  maxDepthM: number
  sceneKey: CaveAssetKey
  squeezeFactor: number
  siltVolatility: number
  outboundLogs: string[]
  returnLogs: string[]
}

export const CAVE_SEGMENTS: CaveSegment[] = [
  {
    id: 'lake_sump',
    index: 1,
    name: '入口湖厅暗河',
    startPct: 0,
    endPct: 25,
    minDepthM: 1.8,
    maxDepthM: 9.4,
    sceneKey: 'sceneLakeSump',
    squeezeFactor: 0.15,
    siltVolatility: 0.35,
    outboundLogs: [
      '背对微弱天光下潜，冷泉瞬间包裹面镜。',
      '首锚固定完成，黄绳顺着岩角向深处延伸。',
      '水温 7.2℃，呼吸声在耳膜里被放大得极清晰。',
    ],
    returnLogs: [
      '隐约看见上方湖厅透出的青蓝水光，稳住呼吸！',
      '沿着主引导绳上浮，耳压与心跳都在慢慢平复。',
      '距离湖厅水面出口咫尺之遥，切忌猛踢收尾。',
    ],
  },
  {
    id: 'squeeze',
    index: 2,
    name: '胸部压缩机狭缝',
    startPct: 25,
    endPct: 52,
    minDepthM: 9.4,
    maxDepthM: 17.8,
    sceneKey: 'sceneSqueeze',
    squeezeFactor: 0.92,
    siltVolatility: 0.55,
    outboundLogs: [
      '岩顶贴着后背擦过，气瓶与石灰岩发出低沉摩擦。',
      '呼气缩小胸腔才能挪进这段水平狭缝。',
      '两侧岩壁收窄至肩宽，唯有控好浮力缓缓滑行。',
    ],
    returnLogs: [
      '再次钻回狭缝咽喉，放慢踢频避免气瓶卡岩。',
      '冰冷岩顶刮过头灯支架，摸紧黄绳确认出口方向。',
      '狭缝尽头水压骤松，只要保持冷静就能穿出。',
    ],
  },
  {
    id: 'pauley_silt',
    index: 3,
    name: '保利淤泥暗道',
    startPct: 52,
    endPct: 82,
    minDepthM: 17.8,
    maxDepthM: 24.6,
    sceneKey: 'scenePauleySilt',
    squeezeFactor: 0.45,
    siltVolatility: 1.0,
    outboundLogs: [
      '脚下铺满松软钙华淤泥，轻轻一踢就能遮天蔽日。',
      '千万改用轻柔蛙踢，绝不能搅起底部浑浊粉尘。',
      '通道静得出奇，手电光柱里漂满微小的白沫微粒。',
    ],
    returnLogs: [
      '回程最怕前人留下的淤泥还没散尽，紧贴黄绳前行。',
      '能见度骤降时不要慌，指尖搭绳保持匀速呼吸。',
      '穿过这段暗泥长廊，前面就是狭缝返程口。',
    ],
  },
  {
    id: 'cathedral',
    index: 4,
    name: '深水钟乳秘境',
    startPct: 82,
    endPct: 100,
    minDepthM: 24.6,
    maxDepthM: 28.5,
    sceneKey: 'sceneCathedral',
    squeezeFactor: 0.08,
    siltVolatility: 0.25,
    outboundLogs: [
      '穹顶突然豁然开朗，巨型钟乳石柱群如冰宫般耸立。',
      '这里是克拉克斯洞最深水域，静谧得让人屏息。',
      '切记三分法则：欣赏过后，必须留足气安全返航！',
    ],
    returnLogs: [
      '最后回望一眼幽蓝钟乳殿堂，转身紧跟绳标撤离。',
      '切记把体能留给狭缝和暗河，保持匀速撤离节奏。',
      '呼吸平稳，开始沿着来时黄绳踏上返程。',
    ],
  },
]

export function getSegmentByProgress(progressPct: number): CaveSegment {
  const p = Math.max(0, Math.min(100, progressPct))
  return (
    CAVE_SEGMENTS.find((seg) => p >= seg.startPct && p <= seg.endPct) ??
    CAVE_SEGMENTS[CAVE_SEGMENTS.length - 1]
  )
}

export function getDepthByProgress(progressPct: number): number {
  const seg = getSegmentByProgress(progressPct)
  const span = Math.max(1, seg.endPct - seg.startPct)
  const t = Math.max(0, Math.min(1, (progressPct - seg.startPct) / span))
  return Number((seg.minDepthM + (seg.maxDepthM - seg.minDepthM) * t).toFixed(1))
}

export interface DiveEventChoice {
  id: string
  label: string
  detail: string
  requiresGear?: GearId
  consumeGear?: GearId
  badge?: string
  outcomeLog: string
  airDelta?: number
  warmthDelta?: number
  visibilityDelta?: number
  staminaDelta?: number
  progressDelta?: number
  forceReturn?: boolean
  switchLight?: 'backup' | 'glowstick' | 'none'
  setMarkerBonus?: boolean
}

export interface DiveEvent {
  id: string
  title: string
  description: string
  minPct: number
  maxPct: number
  direction?: 'outbound' | 'return'
  choices: DiveEventChoice[]
}

export const DIVE_EVENTS: DiveEvent[] = [
  {
    id: 'thirds_alarm',
    title: '触发“三分法则”折返线',
    description: '气表指针跌破总气量三分之二。真实洞潜铁律：1/3 去程、1/3 返程、1/3 留作应急冗余。',
    minPct: 12,
    maxPct: 99,
    direction: 'outbound',
    choices: [
      {
        id: 'turn_now',
        label: '果断立即折返',
        detail: '遵循安全铁律，留足双倍安全气量沿绳撤离',
        badge: '推荐',
        outcomeLog: '你冷静拍下折返确认手势，转身沿黄绳稳步撤向湖厅。',
        forceReturn: true,
        staminaDelta: 4,
      },
      {
        id: 'push_on',
        label: '继续向前探进',
        detail: '赌一把前方就是秘境，但回程余气将非常紧张',
        badge: '高风险',
        outcomeLog: '你咽了口唾沫决定继续推进，呼吸声明显变得急促。',
        airDelta: -8,
        staminaDelta: -4,
      },
    ],
  },
  {
    id: 'squeeze_snag',
    title: '狭缝岩棱卡滞',
    description: '气瓶阀头轻轻顶住石灰岩凸棱，强行前挤可能划伤管线并引发喘息。',
    minPct: 24,
    maxPct: 54,
    choices: [
      {
        id: 'helmet_slide',
        label: '抵稳头盔微调角度滑出',
        detail: '防撞头盔保护头部，零失气平稳脱困',
        requiresGear: 'helmet',
        badge: '装备破局',
        outcomeLog: '头盔硬壳蹭过岩棱发出闷响，你侧身平稳滑出了窄缝。',
        staminaDelta: -3,
        airDelta: -4,
      },
      {
        id: 'calm_exhale',
        label: '完全呼气缩小胸廓慢挪',
        detail: '稳定节奏退出半米重找缝隙（耗气微增）',
        outcomeLog: '你强迫自己慢呼气放平身体，耗费一些体力终于挪离岩棱。',
        airDelta: -14,
        staminaDelta: -10,
        visibilityDelta: -8,
      },
      {
        id: 'force_push',
        label: '猛蹬蛙鞋硬冲过去',
        detail: '快速通过，但大幅消耗气量且扬起碎泥',
        outcomeLog: '气瓶蹭掉大片石灰碎屑，浑水瞬间涌入视野，氧气陡降！',
        airDelta: -26,
        staminaDelta: -16,
        visibilityDelta: -24,
      },
    ],
  },
  {
    id: 'silt_out',
    title: '保利暗道淤泥爆浆',
    description: '暗流裹挟着你擦碰底部钙华淤泥，瞬间翻起黄褐尘云，前方视野骤降至不足半米！',
    minPct: 48,
    maxPct: 84,
    choices: [
      {
        id: 'fins_trim',
        label: '短硬蛙鞋控水悬停稳流',
        detail: '快速稳定姿态，极大减少淤泥扩散',
        requiresGear: 'fins',
        badge: '装备破局',
        outcomeLog: '短硬蛙鞋精准停住乱流，你在浑雾中稳稳抓住了黄色引导绳。',
        visibilityDelta: 12,
        airDelta: -6,
      },
      {
        id: 'hold_line_wait',
        label: '搭紧黄绳原地控呼吸',
        detail: '保持静止等淤泥微沉，损失少许气量',
        outcomeLog: '你闭眼默数呼吸节拍，指腹感受黄绳纹理等待能见度恢复。',
        visibilityDelta: 18,
        airDelta: -14,
        staminaDelta: -4,
      },
      {
        id: 'blind_swim',
        label: '盲游加速冲出泥雾',
        detail: '极易刮蹭迷向，能见度暴跌',
        outcomeLog: '盲目加速反而卷起更多泥浆，耗气激增且几乎辨不清前方。',
        visibilityDelta: -26,
        airDelta: -22,
        staminaDelta: -12,
      },
    ],
  },
  {
    id: 'main_light_flicker',
    title: '主探照灯突然闪烁',
    description: '高压冷水浸润接头，主灯闪烁两下后亮度骤降，洞穴陷入令人窒息的幽暗！',
    minPct: 20,
    maxPct: 92,
    choices: [
      {
        id: 'switch_backup',
        label: '秒切强光备用副灯',
        detail: '双光源冗余无缝接管照明',
        requiresGear: 'light_backup',
        badge: '装备破局',
        outcomeLog: '你盲摸扣下腰间副灯开关，稳定冷白光柱瞬间重新撕开黑暗！',
        switchLight: 'backup',
        visibilityDelta: 14,
      },
      {
        id: 'snap_glowstick',
        label: '掰亮水下荧光棒',
        detail: '消耗 1 支荧光棒提供应急翠绿微光',
        requiresGear: 'glowstick',
        consumeGear: 'glowstick',
        badge: '消耗应急',
        outcomeLog: '脆响过后，翠绿冷光晕开了面前黄绳与近处岩壁的轮廓。',
        switchLight: 'glowstick',
        visibilityDelta: 4,
        staminaDelta: 6,
      },
      {
        id: 'tap_main',
        label: '摸黑敲击灯头重试',
        detail: '只能靠微弱余光摸索前进，极其紧张',
        outcomeLog: '灯光断续闪亮勉强维持辨向，黑暗带来极强压迫与体力消耗。',
        visibilityDelta: -22,
        airDelta: -16,
        staminaDelta: -12,
      },
    ],
  },
  {
    id: 'line_junction',
    title: '幽暗溶洞分岔口',
    description: '前方裂出两条几乎一模一样的暗河岔道，暗流微弱反向流动，极易走错支洞！',
    minPct: 35,
    maxPct: 86,
    choices: [
      {
        id: 'place_arrow',
        label: '扣上夜光方向箭标',
        detail: '消耗 1 枚箭标精准锁定湖厅出口方向',
        requiresGear: 'arrows',
        consumeGear: 'arrows',
        badge: '装备破局',
        outcomeLog: '箭标尖端笔直朝向入口湖厅，返程心里踏实了不少！',
        setMarkerBonus: true,
        staminaDelta: 6,
        visibilityDelta: 6,
      },
      {
        id: 'check_line',
        label: '放慢速度逐寸摸索主绳结',
        detail: '耗费一些气量核实来时标记',
        outcomeLog: '你停下仔细比对绳结与水流纹理，稳妥确认了正确主道。',
        airDelta: -12,
        staminaDelta: -6,
      },
    ],
  },
  {
    id: 'cold_cramp',
    title: '7℃ 冰水小腿抽筋',
    description: '深水寒流顺着脖颈与踝部渗透，左侧小腿突然僵硬发酸。',
    minPct: 30,
    maxPct: 96,
    choices: [
      {
        id: 'take_gel',
        label: '吸食高能补给胶',
        detail: '消耗 1 支能量胶迅速回血回温',
        requiresGear: 'gel',
        consumeGear: 'gel',
        badge: '消耗应急',
        outcomeLog: '甜咸能量迅速化开，冰冷僵硬的腿部逐渐恢复温热与力量。',
        staminaDelta: 26,
        warmthDelta: 12,
      },
      {
        id: 'stretch_hover',
        label: '双手轻扶岩缘拉伸缓和',
        detail: '原地静缓 10 秒，损失少许气量与体温',
        outcomeLog: '你稳住身形轻轻扳直脚掌，抽筋缓解但消耗了不少宝贵余气。',
        airDelta: -12,
        warmthDelta: -8,
        staminaDelta: 8,
      },
    ],
  },
  {
    id: 'freeflow_valve',
    title: '主呼吸阀低温微结冰',
    description: '高压气体高速膨胀降温，二级头发出细碎嘶嘶漏气声！',
    minPct: 40,
    maxPct: 95,
    choices: [
      {
        id: 'use_backup_reg',
        label: '立即切换备用二级头',
        detail: '隔离故障阀体，保全剩余全部气量',
        requiresGear: 'reg_backup',
        badge: '装备破局',
        outcomeLog: '一气呵成咬住备用黄管二级头，漏气声戛然而止！',
        airDelta: -5,
        staminaDelta: 2,
      },
      {
        id: 'sip_breath',
        label: '含稳咬嘴控制浅呼吸',
        detail: '勉强止住大幅喷气，但仍流失较多气体',
        outcomeLog: '冰凉气泡从脸侧疯狂上涌，你的气表指针肉眼可见下滑了一截。',
        airDelta: -28,
        warmthDelta: -6,
        staminaDelta: -8,
      },
    ],
  },
  {
    id: 'ghost_line_tangle',
    title: '遭遇废弃旧尼龙绳',
    description: '角落岩柱上缠着一团早年遗留的细绳，轻微擦过脚踝险些勾住蛙鞋。',
    minPct: 28,
    maxPct: 78,
    choices: [
      {
        id: 'cut_line',
        label: '拔出钛合金割线刀利落剪断',
        detail: '零慌乱脱困，同时避免拉断主引导绳',
        requiresGear: 'knife',
        badge: '装备破局',
        outcomeLog: '寒光一闪旧绳齐断，主引导绳完好无损，继续平稳前行。',
        staminaDelta: -2,
        airDelta: -4,
      },
      {
        id: 'untangle_slow',
        label: '悬停摸索缓慢解开',
        detail: '动作不能大，耗气与体能均上升',
        outcomeLog: '你压住心率一点点退开缠绕，指尖已冻得有些发麻。',
        airDelta: -16,
        staminaDelta: -12,
        warmthDelta: -5,
      },
    ],
  },
]

export type DiveOutcomeId =
  | 'master'
  | 'thirds_safe'
  | 'scout_safe'
  | 'abort_air'
  | 'abort_cold'
  | 'abort_silt'

export interface DiveEndingInfo {
  id: DiveOutcomeId
  title: string
  subtitle: string
  rating: 'S' | 'A' | 'B' | 'C'
  success: boolean
  summary: string
  safetyTip: string
}

export const DIVE_ENDINGS: Record<DiveOutcomeId, DiveEndingInfo> = {
  master: {
    id: 'master',
    title: '极境洞潜大师',
    subtitle: '穿过深水钟乳天窗出口并成功升水通关',
    rating: 'S',
    success: true,
    summary: '你穿越狭缝与保利淤泥暗道，循着 28.5m 深水钟乳秘境尽头的天窗亮光冲出另一端水面，完成了一次教科书级洞潜通关。',
    safetyTip: '洞穴潜水铁律「三分法则」：1/3 气量去程、1/3 气量返程、最后 1/3 永远留作处理狭缝卡滞与同伴共享的应急冗余。',
  },
  thirds_safe: {
    id: 'thirds_safe',
    title: '三分法则守护者',
    subtitle: '理性触发折返并安全出洞',
    rating: 'A',
    success: true,
    summary: '在深处最诱人的时刻，你没有被好奇心绑架，而是果断遵循气量红线及时转身。真正的探险家永远把“活着回到水面”放在第一位。',
    safetyTip: '没有到达最深处从来不是失败。只要在触发三分法则后安全出洞，就是一次教科书级的合格洞穴潜水。',
  },
  scout_safe: {
    id: 'scout_safe',
    title: '谨慎探路者',
    subtitle: '完成浅段水文勘察并平安折返',
    rating: 'B',
    success: true,
    summary: '你在狭缝与暗河前选择了稳妥撤离，带回了准确的水文与能见度观察。下次可以优化保暖与副瓶冗余后再冲刺深处。',
    safetyTip: '真实克拉克斯维尔洞（Clarksville Cave）包含狭缝与零能见度暗河，严禁在无专业洞潜资质、无引导绳与冗余气源时贸然下潜。',
  },
  abort_air: {
    id: 'abort_air',
    title: '气量警戒中止',
    subtitle: '安全演练强制中止 · 供气耗尽前复盘',
    rating: 'C',
    success: false,
    summary: '本次模拟中氧气余量触及安全底线，系统已触发强制撤离复盘。常见诱因是未及时响应三分法则、负重超标或狭缝猛蹬。',
    safetyTip: '永远不要把气瓶吸干才转身！携带侧挂备用瓶、减重至 18kg 以内并在 66% 余气线果断折返，能消除绝大多数缺气风险。',
  },
  abort_cold: {
    id: 'abort_cold',
    title: '低温失温中止',
    subtitle: '安全演练强制中止 · 7.2℃ 寒流预警',
    rating: 'C',
    success: false,
    summary: '冰冷暗河持续带走核心体温，模拟判断你已进入轻度失温警戒区。手部僵硬会令打绳结与切备用气源动作失灵。',
    safetyTip: '北美与高纬度溶洞水温常年仅 6–9℃，7mm 干式防寒服与途中补给热能是维持判断力的硬性条件。',
  },
  abort_silt: {
    id: 'abort_silt',
    title: '淤泥迷途警报',
    subtitle: '安全演练强制中止 · 零能见度警戒',
    rating: 'C',
    success: false,
    summary: '剧烈踢水掀起了保利暗道的粉状钙华淤泥，视野彻底归零且心率失控。在封闭洞顶下无法直接垂直上浮逃生。',
    safetyTip: '进入易扬泥溶洞务必改用轻柔「蛙踢」或「悬停稳流」，绝不盲目加速，并时刻确保主引导绳在触手可及之处。',
  },
}

export const ALL_ENDING_IDS: DiveOutcomeId[] = [
  'master',
  'thirds_safe',
  'scout_safe',
  'abort_air',
  'abort_cold',
  'abort_silt',
]
