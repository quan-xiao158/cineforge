export type VoiceCategory =
  | 'cold'
  | 'moisture'
  | 'thirst'
  | 'fatigue'
  | 'item'
  | 'wind'
  | 'landmark'
  | 'weather'
  | 'camp'

export interface VoiceLine {
  id: string
  text: string
  category: VoiceCategory
  priority: 1 | 2 | 3
  durationMs?: number
}

export interface ActiveVoiceLine extends VoiceLine {
  startedAtMs: number
  expiresAtMs: number
}

export interface VoiceTracker {
  lastGlobalAtMs: number
  lastByCategory: Partial<Record<VoiceCategory, number>>
  lastByKey: Record<string, number>
  lastLineByKey: Record<string, string>
  spokenLandmarks: string[]
}

export interface VoiceHost {
  activeVoiceLine: ActiveVoiceLine | null
  voiceLastAt: VoiceTracker
}

export type VoiceItemKey =
  | 'thermos'
  | 'down_on'
  | 'down_off'
  | 'foil'
  | 'ration'
  | 'stove'
  | 'filter'
  | 'crampons'
  | 'gps'
  | 'headlamp'
  | 'poles'
  | 'tent'

export type VoiceCampKey =
  | 'pitch_tent'
  | 'boil_snow'
  | 'pack_up'
  | 'sleep_night_good'
  | 'sleep_night_rough'

export const DEFAULT_VOICE_DURATION_MS = 2800
export const GLOBAL_VOICE_COOLDOWN_MS = 6500

export const CATEGORY_COOLDOWN_MS: Record<VoiceCategory, number> = {
  cold: 16000,
  moisture: 18000,
  thirst: 20000,
  fatigue: 20000,
  item: 14000,
  wind: 14000,
  landmark: 14000,
  weather: 16000,
  camp: 14000,
}

const KEY_COOLDOWN_MS: Record<string, number> = {
  cold_crit: 15000,
  wind_gust: 14000,
  wind_windup: 16000,
  slip: 14000,
  moisture_stream: 18000,
  weather_blizzard: 16000,
  weather_fog: 18000,
  weather_clear: 20000,
}

export const VOICE_LINES: Record<string, VoiceLine[]> = {
  cold_mild: [
    { id: 'cold_mild_1', text: '嘶……手指有点僵了，风一吹脖子发凉。', category: 'cold', priority: 1 },
    { id: 'cold_mild_2', text: '体温有点往下掉了，得留意保暖层。', category: 'cold', priority: 1 },
    { id: 'cold_mild_3', text: '背心阵阵发凉，再吹风容易失温。', category: 'cold', priority: 1 },
  ],
  cold_windchill: [
    { id: 'cold_wc_1', text: '体感温度太低了，拉紧领口别灌风。', category: 'cold', priority: 1 },
    { id: 'cold_wc_2', text: '冷风直往袖口钻，得把防风做好。', category: 'cold', priority: 1 },
    { id: 'cold_wc_3', text: '风寒太狠了，脸被吹得有点发木。', category: 'cold', priority: 1 },
  ],
  cold_pool: [
    { id: 'cold_pool_1', text: '谷底没风却更冷了，冷空气往下沉呢。', category: 'cold', priority: 2 },
    { id: 'cold_pool_2', text: '这就是冷湖效应，赶紧搭帐排湿保暖。', category: 'cold', priority: 2 },
  ],
  cold_crit: [
    { id: 'cold_crit_1', text: '好冷啊……牙关打颤，快找地方避风保暖！', category: 'cold', priority: 3, durationMs: 3200 },
    { id: 'cold_crit_2', text: '手指几乎握不住杖了，必须立刻复温！', category: 'cold', priority: 3, durationMs: 3200 },
    { id: 'cold_crit_3', text: '冷得有点发抖了，赶紧穿羽绒或扎帐！', category: 'cold', priority: 3, durationMs: 3200 },
  ],
  moisture_high: [
    { id: 'moist_hi_1', text: '后背捂出汗了，上风口可要吃大亏。', category: 'moisture', priority: 1 },
    { id: 'moist_hi_2', text: '内层潮气重了，慢点走透透气排汗。', category: 'moisture', priority: 1 },
    { id: 'moist_hi_3', text: '里面有点闷湿，停步敞开散散热吧。', category: 'moisture', priority: 1 },
  ],
  moisture_stream: [
    { id: 'moist_str_1', text: '嘶，冰水漫过鞋口，得赶紧排掉湿气。', category: 'moisture', priority: 2 },
    { id: 'moist_str_2', text: '溪水真凉，踩稳石头别把袜子打湿。', category: 'moisture', priority: 2 },
    { id: 'moist_str_3', text: '水石太滑了，双杖撑稳慢慢挪过去。', category: 'moisture', priority: 2 },
  ],
  thirst: [
    { id: 'thirst_1', text: '嘴唇干得起皮，该喝口热水补补了。', category: 'thirst', priority: 1 },
    { id: 'thirst_2', text: '嗓子发紧，前面有水或雪就化点喝。', category: 'thirst', priority: 1 },
    { id: 'thirst_3', text: '水分见底了，找个背风处抿两口吧。', category: 'thirst', priority: 1 },
  ],
  fatigue: [
    { id: 'fatigue_1', text: '腿沉得像灌了铅，切稳步喘口气吧。', category: 'fatigue', priority: 1 },
    { id: 'fatigue_2', text: '呼吸有点喘了，放慢配速别硬顶。', category: 'fatigue', priority: 1 },
    { id: 'fatigue_3', text: '体力掉得挺快，吃口路餐垫垫肚子。', category: 'fatigue', priority: 1 },
  ],
  fatigue_altitude: [
    { id: 'fat_alt_1', text: '三千六百米空气好薄，放慢步频深呼吸。', category: 'fatigue', priority: 2 },
    { id: 'fat_alt_2', text: '海拔越高喘得越急，切稳步省着点力气。', category: 'fatigue', priority: 2 },
  ],
  item_thermos: [
    { id: 'item_thermos_1', text: '呼——热姜茶下肚，胃里一下暖了。', category: 'item', priority: 2 },
    { id: 'item_thermos_2', text: '喝口滚烫热水，冻僵的手总算缓了。', category: 'item', priority: 2 },
    { id: 'item_thermos_3', text: '这一口热茶真顶用，整个人松快了。', category: 'item', priority: 2 },
  ],
  item_down_on: [
    { id: 'item_down_on_1', text: '拉链拉到顶，锁住暖气舒服多了。', category: 'item', priority: 2 },
    { id: 'item_down_on_2', text: '羽绒一裹上，风一下子没那么透了。', category: 'item', priority: 2 },
    { id: 'item_down_on_3', text: '还是羽绒扛冷，先把核心温度稳住。', category: 'item', priority: 2 },
  ],
  item_down_off: [
    { id: 'item_down_off_1', text: '敞开透透气，爬坡别捂出一身汗。', category: 'item', priority: 2 },
    { id: 'item_down_off_2', text: '先脱下来散热，留着风口再穿。', category: 'item', priority: 2 },
    { id: 'item_down_off_3', text: '凉风吹散背上的潮气，清爽多了。', category: 'item', priority: 2 },
  ],
  item_foil: [
    { id: 'item_foil_1', text: '银箔裹紧，热气全反射回来了。', category: 'item', priority: 2 },
    { id: 'item_foil_2', text: '沙沙响着挺安心，先把体温拉回来。', category: 'item', priority: 2 },
    { id: 'item_foil_3', text: '急救毯真挡风，寒颤慢慢止住了。', category: 'item', priority: 2 },
  ],
  item_ration: [
    { id: 'item_ration_1', text: '高热量压舱，腿上终于又有点劲。', category: 'item', priority: 2 },
    { id: 'item_ration_2', text: '嚼口冻干路餐，缓一下接着往上走。', category: 'item', priority: 2 },
    { id: 'item_ration_3', text: '补充点碳水，爬陡坡心里踏实多了。', category: 'item', priority: 2 },
  ],
  item_stove: [
    { id: 'item_stove_1', text: '蓝焰呼呼响，看着水汽冒出真踏实。', category: 'item', priority: 2 },
    { id: 'item_stove_2', text: '炉头点着了，雪化成热水暖身子。', category: 'item', priority: 2 },
    { id: 'item_stove_3', text: '风里生起这簇蓝火，整个人都定了。', category: 'item', priority: 2 },
  ],
  item_filter: [
    { id: 'item_filter_1', text: '滤过的水清冽甘甜，总算润了嗓子。', category: 'item', priority: 2 },
    { id: 'item_filter_2', text: '活水直饮真痛快，省下炉头气罐了。', category: 'item', priority: 2 },
    { id: 'item_filter_3', text: '山涧水凉丝丝的，补水状态回来了。', category: 'item', priority: 2 },
  ],
  item_crampons: [
    { id: 'item_crampons_1', text: '十齿冰爪扣紧，踩上雪面稳多了。', category: 'item', priority: 2 },
    { id: 'item_crampons_2', text: '金属齿抓进硬雪，落脚心里有底了。', category: 'item', priority: 2 },
    { id: 'item_crampons_3', text: '扣好冰爪再过陡坡，别怕脚下打滑。', category: 'item', priority: 2 },
  ],
  item_gps: [
    { id: 'item_gps_1', text: '对准离线航迹，雾再大也心里有数。', category: 'item', priority: 2 },
    { id: 'item_gps_2', text: '红线就在脚下，稳稳跟着主脊走。', category: 'item', priority: 2 },
    { id: 'item_gps_3', text: '核实方位完毕，别偏进两侧碎石坡。', category: 'item', priority: 2 },
  ],
  item_headlamp: [
    { id: 'item_headlamp_1', text: '冷白光柱打出去，石路清楚多了。', category: 'item', priority: 2 },
    { id: 'item_headlamp_2', text: '省着点电量，天黑前尽量找好营地。', category: 'item', priority: 2 },
  ],
  item_poles: [
    { id: 'item_poles_1', text: '双杖插稳支点，迎风心里踏实多了。', category: 'item', priority: 2 },
    { id: 'item_poles_2', text: '三点支撑稳步走，膝盖也轻松不少。', category: 'item', priority: 2 },
  ],
  wind_windup: [
    { id: 'wind_up_1', text: '听这呼啸声，阵风又要压过来了。', category: 'wind', priority: 2 },
    { id: 'wind_up_2', text: '风势在聚力，赶紧压低重心插稳杖。', category: 'wind', priority: 2 },
    { id: 'wind_up_3', text: '红布条绷直了，准备顶住这一阵！', category: 'wind', priority: 2 },
  ],
  wind_gust: [
    { id: 'wind_gust_1', text: '哇这风好猛！双杖插稳别被推偏！', category: 'wind', priority: 3, durationMs: 3000 },
    { id: 'wind_gust_2', text: '强横风顶上来了，低重心靠中轴走！', category: 'wind', priority: 3, durationMs: 3000 },
    { id: 'wind_gust_3', text: '风口阵风太凶，一步一步稳住脚！', category: 'wind', priority: 3, durationMs: 3000 },
  ],
  slip: [
    { id: 'slip_1', text: '哎呀差点滑一跤！石头上有层暗冰。', category: 'wind', priority: 3, durationMs: 3000 },
    { id: 'slip_2', text: '好悬！脚下结冰了，慢点落脚试稳。', category: 'wind', priority: 3, durationMs: 3000 },
    { id: 'slip_3', text: '鞋底打了个滑，雪面下面藏着硬冰。', category: 'wind', priority: 3, durationMs: 3000 },
  ],
  weather_fog: [
    { id: 'wx_fog_1', text: '起雾了，十米外的石头都模糊了。', category: 'weather', priority: 2 },
    { id: 'wx_fog_2', text: '白毛风压过来了，紧盯玛尼堆别偏。', category: 'weather', priority: 2 },
    { id: 'wx_fog_3', text: '四周一片白茫茫，拿稳轨迹仪辨向。', category: 'weather', priority: 2 },
  ],
  weather_blizzard: [
    { id: 'wx_blizz_1', text: '白毛风暴雪来了！快穿羽绒找避风！', category: 'weather', priority: 3, durationMs: 3200 },
    { id: 'wx_blizz_2', text: '雪沫打得睁不开眼，体温掉得太快！', category: 'weather', priority: 3, durationMs: 3200 },
    { id: 'wx_blizz_3', text: '风雪突然变凶，先稳住别硬往前冲！', category: 'weather', priority: 3, durationMs: 3200 },
  ],
  weather_clear: [
    { id: 'wx_clear_1', text: '太阳出来啦！云海亮得真震撼。', category: 'weather', priority: 1 },
    { id: 'wx_clear_2', text: '风雪歇了一会，总算看清前面山脊。', category: 'weather', priority: 1 },
    { id: 'wx_clear_3', text: '天边豁开道蓝口，趁晴窗抓紧赶路。', category: 'weather', priority: 1 },
  ],
  landmark_ban_sign_2560: [
    { id: 'lm_ban_1', text: '保护区核心区严禁非法穿越，时刻敬畏。', category: 'landmark', priority: 2, durationMs: 3200 },
    { id: 'lm_ban_2', text: '2560米警示牌在这，牢记安全底线。', category: 'landmark', priority: 2, durationMs: 3200 },
  ],
  landmark_huoshaopo: [
    { id: 'lm_hsp_1', text: '火烧坡真够陡，控住步频别捂汗。', category: 'landmark', priority: 2 },
    { id: 'lm_hsp_2', text: '一段接一段爬升，先放慢呼吸节奏。', category: 'landmark', priority: 2 },
  ],
  landmark_camp_2900: [
    { id: 'lm_c2900_1', text: '到2900营地了，林子里风小真舒服。', category: 'landmark', priority: 2 },
    { id: 'lm_c2900_2', text: '这里靠近山涧又避风，刚好休整下。', category: 'landmark', priority: 2 },
  ],
  landmark_timberline_overlook: [
    { id: 'lm_over_1', text: '翻出林子，眼前全是云海和雪峰！', category: 'landmark', priority: 2, durationMs: 3200 },
    { id: 'lm_over_2', text: '哇，这视野一下炸开，秦岭太壮阔了！', category: 'landmark', priority: 2, durationMs: 3200 },
  ],
  landmark_bonsai_camp: [
    { id: 'lm_bonsai_1', text: '到了盆景园，红杉和云海就在脚边。', category: 'landmark', priority: 2 },
    { id: 'lm_bonsai_2', text: '进主脊前最后一个林线营地，歇歇吧。', category: 'landmark', priority: 2 },
  ],
  landmark_nav_tower: [
    { id: 'lm_nav_1', text: '看见导航架了，风口开阔得让人震撼。', category: 'landmark', priority: 2 },
    { id: 'lm_nav_2', text: '到了3476米测绘塔，前面没有树遮风了。', category: 'landmark', priority: 2 },
  ],
  landmark_yaowang_ruins: [
    { id: 'lm_yw_1', text: '到了药王庙残墙，终于能挡挡横风。', category: 'landmark', priority: 2 },
    { id: 'lm_yw_2', text: '青灰石墙后面挺背风，刚好检查下装备。', category: 'landmark', priority: 2 },
  ],
  landmark_maijie_ridge: [
    { id: 'lm_mj_1', text: '刀劈梁窄得心惊，盯着脚下中轴线。', category: 'landmark', priority: 2 },
    { id: 'lm_mj_2', text: '两侧都是深壑云海，稳步走别分神。', category: 'landmark', priority: 2 },
  ],
  landmark_shuowozi: [
    { id: 'lm_swz_1', text: '水窝子风声小多了，找块平地歇歇。', category: 'landmark', priority: 2 },
    { id: 'lm_swz_2', text: '闻见松林味了，这儿还有活水可以补。', category: 'landmark', priority: 2 },
  ],
  landmark_baiyun_exit: [
    { id: 'lm_by_1', text: '右边就是白云峡，随时能安全下撤。', category: 'landmark', priority: 2 },
    { id: 'lm_by_2', text: '退路就在手边，先看天色再做决定。', category: 'landmark', priority: 2 },
  ],
  landmark_feijiliang: [
    { id: 'lm_fj_1', text: '登上飞机梁了，石头越往上越密了。', category: 'landmark', priority: 2 },
    { id: 'lm_fj_2', text: '碎石坡不好踩，每一步先试稳再发力。', category: 'landmark', priority: 2 },
  ],
  landmark_mist_deadend: [
    { id: 'lm_dead_1', text: '乱石堵路了，偏离主脊得退回找风标。', category: 'landmark', priority: 2 },
    { id: 'lm_dead_2', text: '这是条死胡同，快往回看玛尼堆方向。', category: 'landmark', priority: 2 },
  ],
  landmark_stone_sea_camp: [
    { id: 'lm_ssc_1', text: '看见避风石圈了，冲顶前歇一口气。', category: 'landmark', priority: 2 },
    { id: 'lm_ssc_2', text: '石头垒得挺挡风，整理完再往上走。', category: 'landmark', priority: 2 },
  ],
  landmark_baxian_temple: [
    { id: 'lm_bx_1', text: '到拔仙台了！秦岭屋脊就在脚下！', category: 'landmark', priority: 2, durationMs: 3400 },
    { id: 'lm_bx_2', text: '3771.2米，一路顶着风雪走上来值了。', category: 'landmark', priority: 2, durationMs: 3400 },
  ],
  landmark_dayehai_lake: [
    { id: 'lm_dyh_1', text: '下面那汪深蓝，就是冰斗湖大爷海。', category: 'landmark', priority: 2 },
    { id: 'lm_dyh_2', text: '雪岩抱着一潭碧水，真是绝美的冰川湖。', category: 'landmark', priority: 2 },
  ],
  landmark_shuowozi_spring: [
    { id: 'lm_swzsp_1', text: '有活水山涧了，正好拿滤芯补点水。', category: 'landmark', priority: 2 },
    { id: 'lm_swzsp_2', text: '溪水清透见底，烧壶热姜茶一定舒坦。', category: 'landmark', priority: 2 },
  ],
  landmark_baiyun_exit_sign: [
    { id: 'lm_bysgn_1', text: '白云峡下撤路牌就在右前，留好退路。', category: 'landmark', priority: 2 },
    { id: 'lm_bysgn_2', text: '平安归家才是完整旅程，随时可下撤。', category: 'landmark', priority: 2 },
  ],
  landmark_feijiliang_memorial: [
    { id: 'lm_fjmem_1', text: '3481米石台到了，前面全是冰川石海。', category: 'landmark', priority: 2 },
    { id: 'lm_fjmem_2', text: '风口开阔极了，紧盯玛尼堆和轨迹线。', category: 'landmark', priority: 2 },
  ],
  landmark_stone_sea_ring: [
    { id: 'lm_ssring_1', text: '这干砌石环真扎实，刚好能在里面扎帐。', category: 'landmark', priority: 2 },
    { id: 'lm_ssring_2', text: '冲顶前最后一处避风石圈，好好休整。', category: 'landmark', priority: 2 },
  ],
  landmark_wanxian_monolith: [
    { id: 'lm_wxmono_1', text: '万仙阵石塔到了，空气明显变稀薄了。', category: 'landmark', priority: 2 },
    { id: 'lm_wxmono_2', text: '站上三千六风口，右边能去看大爷海。', category: 'landmark', priority: 2 },
  ],
  landmark_dayehai_overlook_board: [
    { id: 'lm_dyhbrd_1', text: '就在观景台俯瞰大爷海，蓝得真透亮。', category: 'landmark', priority: 2 },
    { id: 'lm_dyhbrd_2', text: '石屋旁还能直滤冰融水，冲顶前补满吧。', category: 'landmark', priority: 2 },
  ],
  landmark_baxian_summit_stele: [
    { id: 'lm_bxstl_1', text: '3771.2米测绘方碑，秦岭最高点到了！', category: 'landmark', priority: 2, durationMs: 3200 },
    { id: 'lm_bxstl_2', text: '一路风雪化作眼底云海，真该好好看看。', category: 'landmark', priority: 2, durationMs: 3200 },
  ],
  camp_pitch_tent: [
    { id: 'camp_pitch_1', text: '呼，终于把狂风挡在外帐外面了。', category: 'camp', priority: 2 },
    { id: 'camp_pitch_2', text: '四季帐撑稳了，里面暖和安心多了。', category: 'camp', priority: 2 },
    { id: 'camp_pitch_3', text: '地钉压实风绳绷紧，今晚算有窝了。', category: 'camp', priority: 2 },
  ],
  camp_boil_snow: [
    { id: 'camp_boil_1', text: '蓝焰呼呼响，看着水汽冒出真踏实。', category: 'camp', priority: 2 },
    { id: 'camp_boil_2', text: '沸腾的热水蒸着湿衣，慢慢回暖了。', category: 'camp', priority: 2 },
    { id: 'camp_boil_3', text: '帐边烧口滚水喝，浑身寒气全散了。', category: 'camp', priority: 2 },
  ],
  camp_pack_up: [
    { id: 'camp_pack_1', text: '收拢帐篷拔营，继续沿主脊往前走。', category: 'camp', priority: 2 },
    { id: 'camp_pack_2', text: '查清装备没落下，出发赶下一个点。', category: 'camp', priority: 2 },
    { id: 'camp_pack_3', text: '营地痕迹收拾干净，轻装继续出发。', category: 'camp', priority: 2 },
  ],
  camp_sleep_night_good: [
    { id: 'camp_sleep_ok_1', text: '扛过这一夜寒风，天一亮精神多了。', category: 'camp', priority: 2 },
    { id: 'camp_sleep_ok_2', text: '日照金山真美，昨晚睡得挺踏实的。', category: 'camp', priority: 2 },
  ],
  camp_sleep_night_rough: [
    { id: 'camp_sleep_cold_1', text: '嘶……昨晚冻得没睡稳，赶紧补点热。', category: 'camp', priority: 2 },
    { id: 'camp_sleep_cold_2', text: '夜里风刮得睡袋发凉，快烧水回温！', category: 'camp', priority: 2 },
  ],
}

export function createVoiceTracker(): VoiceTracker {
  return {
    lastGlobalAtMs: 0,
    lastByCategory: {},
    lastByKey: {},
    lastLineByKey: {},
    spokenLandmarks: [],
  }
}

export function expireVoiceLine(host: VoiceHost, nowMs = Date.now()): boolean {
  if (host.activeVoiceLine && nowMs >= host.activeVoiceLine.expiresAtMs) {
    host.activeVoiceLine = null
    return true
  }
  return false
}

function pickLine(tracker: VoiceTracker, key: string, pool: VoiceLine[]): VoiceLine {
  if (pool.length === 1) return pool[0]
  const lastId = tracker.lastLineByKey[key]
  const candidates = lastId ? pool.filter((l) => l.id !== lastId) : pool
  const list = candidates.length > 0 ? candidates : pool
  return list[Math.floor(Math.random() * list.length)]
}

/**
 * Play a voice monologue line by trigger key respecting cooldown & preemption rules.
 * - `immediate` bypasses cooldowns for explicit user item/camp actions so every interaction responds.
 * - Priority 3 (critical cold/gust/blizzard/slip) preempts priority 1/2 lines while obeying key cooldown.
 * - Priority 1 enforces 6.5s global cooldown and 14-22s per-category cooldown.
 */
export function triggerVoiceByKey(
  host: VoiceHost,
  key: string,
  nowMs = Date.now(),
  options?: { immediate?: boolean; cooldownMs?: number },
): boolean {
  const pool = VOICE_LINES[key]
  if (!pool || pool.length === 0) return false
  const line = pickLine(host.voiceLastAt, key, pool)
  const tracker = host.voiceLastAt
  const immediate = Boolean(options?.immediate)

  const current = host.activeVoiceLine
  const currentAlive = current !== null && nowMs < current.expiresAtMs
  if (currentAlive && !immediate && line.priority <= current.priority) {
    return false
  }

  if (!immediate) {
    const keyCd = options?.cooldownMs ?? KEY_COOLDOWN_MS[key]
    const lastKeyAt = tracker.lastByKey[key] ?? 0
    if (keyCd !== undefined && lastKeyAt > 0 && nowMs - lastKeyAt < keyCd) {
      return false
    }
    if (line.priority === 1) {
      if (tracker.lastGlobalAtMs > 0 && nowMs - tracker.lastGlobalAtMs < GLOBAL_VOICE_COOLDOWN_MS) {
        return false
      }
      const catCd = CATEGORY_COOLDOWN_MS[line.category]
      const lastCatAt = tracker.lastByCategory[line.category] ?? 0
      if (lastCatAt > 0 && nowMs - lastCatAt < catCd) {
        return false
      }
    } else if (line.priority === 2 && keyCd === undefined) {
      const catCd = CATEGORY_COOLDOWN_MS[line.category]
      const lastCatAt = tracker.lastByCategory[line.category] ?? 0
      if (lastCatAt > 0 && nowMs - lastCatAt < catCd) {
        return false
      }
    }
  }

  const durationMs = line.durationMs ?? DEFAULT_VOICE_DURATION_MS
  host.activeVoiceLine = {
    ...line,
    startedAtMs: nowMs,
    expiresAtMs: nowMs + durationMs,
  }
  tracker.lastGlobalAtMs = nowMs
  tracker.lastByCategory[line.category] = nowMs
  tracker.lastByKey[key] = nowMs
  tracker.lastLineByKey[key] = line.id
  return true
}

export function emitColdVoice(
  host: VoiceHost,
  tier: 'mild' | 'critical' | 'windchill' | 'pool',
  nowMs = Date.now(),
): boolean {
  const key =
    tier === 'critical'
      ? 'cold_crit'
      : tier === 'windchill'
        ? 'cold_windchill'
        : tier === 'pool'
          ? 'cold_pool'
          : 'cold_mild'
  return triggerVoiceByKey(host, key, nowMs)
}

export function emitMoistureVoice(
  host: VoiceHost,
  kind: 'high' | 'stream',
  nowMs = Date.now(),
): boolean {
  return triggerVoiceByKey(host, kind === 'stream' ? 'moisture_stream' : 'moisture_high', nowMs)
}

export function emitThirstVoice(host: VoiceHost, nowMs = Date.now()): boolean {
  return triggerVoiceByKey(host, 'thirst', nowMs)
}

export function emitFatigueVoice(
  host: VoiceHost,
  nowMs = Date.now(),
  highAltitude = false,
): boolean {
  return triggerVoiceByKey(host, highAltitude ? 'fatigue_altitude' : 'fatigue', nowMs)
}

export function emitItemVoice(host: VoiceHost, itemKey: VoiceItemKey, nowMs = Date.now()): boolean {
  const key = itemKey === 'tent' ? 'camp_pitch_tent' : `item_${itemKey}`
  return triggerVoiceByKey(host, key, nowMs, { immediate: true })
}

export function emitCampVoice(host: VoiceHost, campKey: VoiceCampKey, nowMs = Date.now()): boolean {
  return triggerVoiceByKey(host, `camp_${campKey}`, nowMs, { immediate: true })
}

export function emitWindVoice(
  host: VoiceHost,
  phase: 'windup' | 'gust',
  nowMs = Date.now(),
): boolean {
  return triggerVoiceByKey(host, phase === 'gust' ? 'wind_gust' : 'wind_windup', nowMs)
}

export function emitSlipVoice(host: VoiceHost, nowMs = Date.now()): boolean {
  return triggerVoiceByKey(host, 'slip', nowMs)
}

export function emitWeatherVoice(
  host: VoiceHost,
  weather: 'fog' | 'blizzard' | 'clear',
  nowMs = Date.now(),
): boolean {
  return triggerVoiceByKey(host, `weather_${weather}`, nowMs)
}

export function emitLandmarkVoice(
  host: VoiceHost,
  landmarkId: string,
  nowMs = Date.now(),
): boolean {
  if (host.voiceLastAt.spokenLandmarks.includes(landmarkId)) return false
  const key = `landmark_${landmarkId}`
  if (!VOICE_LINES[key]) return false
  const ok = triggerVoiceByKey(host, key, nowMs, { cooldownMs: 0 })
  if (ok) {
    host.voiceLastAt.spokenLandmarks.push(landmarkId)
  }
  return ok
}
