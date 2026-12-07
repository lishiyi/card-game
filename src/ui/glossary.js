/**
 * Onboarding 3-step tutorial & categorized Keyword / Status Glossary dictionary.
 */

import { STATUS_METADATA } from '../data/relics.js';

export const TUTORIAL_STEPS = Object.freeze([
  {
    step: 1,
    badge: '第一步 · 回合与意图预判',
    title: '观察敌方本回合意图与下回合预测',
    body: '每回合默认拥有 3 点能量并抽 5 张手牌。出牌前先看敌人头顶：红色剑标代表即将攻击（注意多次连击如 4×6），盾标代表叠甲，紫色代表强化或塞状态牌。意图下方还会显示【下回合预测】，助你提前留牌或抢血斩杀！',
  },
  {
    step: 2,
    badge: '第二步 · 精简牌组与锻造减费',
    title: '宁缺毋滥，善用篝火升级与商店删牌',
    body: '战后三选一卡牌并非必拿——跳过平庸牌能让牌组保持在 15–22 张黄金厚度，更快循环抽到核心卡。在篝火优先【铁砧锻造】减费或质变卡（如盛怒+、全身撞击+、武装+），在神秘商人处移除基础【打击】或【诅咒】。',
  },
  {
    step: 3,
    badge: '第三步 · 尖塔地图与五大职业流派',
    title: '自下而上规划路线，驾驭五大英雄流派',
    body: '地图自下而上沿连线攀登：第 1–5 层无精英稳步攒牌，第 6 层起挑战【精英】赢遗物，第 9 层开启【远古宝箱】，第 16 层迎战首领。铁甲战士（力量/消耗/壁垒）、静默猎手（剧毒/小刀/弃牌）、观者（平静↔愤怒/真言）、故障机器人（充能球/集中）、亡命之徒（精准位/连击/诅咒协同）各有奇谋！',
  },
]);

export const MECHANIC_TIPS = Object.freeze([
  {
    id: 'watcher_stance',
    badge: '机制提示 · 观者姿态',
    title: '平静回能 · 愤怒双伤 · 神格三倍',
    body: '退出【平静】立即获得 +2 能量；处于【愤怒】时你造成与承受的攻击伤害均翻倍，进入前记得留好退出手段或确认本回合斩杀！',
    glossaryQuery: '姿态',
  },
  {
    id: 'defect_orbs',
    badge: '机制提示 · 充能球栏位',
    title: '回合末被动触发 · 最右侧球优先激发',
    body: '球槽满时继续充能会自动激发最右侧的充能球。闪电打伤、冰霜叠甲、黑暗每回合蓄力、等离子回能；【集中】可同步放大闪电/冰霜/黑暗效果。',
    glossaryQuery: '充能球',
  },
  {
    id: 'watcher_mantra',
    badge: '机制提示 · 真言与神格',
    title: '集满 10 层真言自动进入【神格】',
    body: '真言达 10 层时立即消耗 10 层进入【神格】：立刻 +3 能量、本回合攻击伤害 ×3，且下回合开始自动退出。',
    glossaryQuery: '真言',
  },
  {
    id: 'silent_mechanics',
    badge: '机制提示 · 静默猎手流派',
    title: '剧毒先手扣血 · 小刀连击 · 主动弃牌',
    body: '敌方中毒会在其行动前扣血（毒杀可免受攻击）；【小刀】0 费消耗适合叠加连击遗物；主动弃置手牌可触发【战术大师】【本能反应】等联动。',
    glossaryQuery: '中毒',
  },
  {
    id: 'exhaust_mechanic',
    badge: '机制提示 · 消耗词条',
    title: '移入消耗堆，本场战斗不再洗回',
    body: '带【消耗】的牌打出后移入消耗堆，战斗结束自动恢复。合理消耗冗余牌可精简循环，并触发【无惧疼痛】【黑暗之拥】等能力。',
    glossaryQuery: '消耗',
  },
  {
    id: 'hermit_deadon',
    badge: '机制提示 · 亡命之徒精准',
    title: '手牌正中触发【精准】· 巧用出牌顺序控位',
    body: '手牌为奇数张时正中 1 张、偶数张时正中 2 张处于【精准】位！先打出边缘牌可把目标精准牌移入正中；【专注】可令本回合下张精准牌无视位置直接触发。',
    glossaryQuery: '精准',
  },
  {
    id: 'regent_stars',
    badge: '机制提示 · 储君辉星与铸造',
    title: '【辉星】跨回合保留 · 【铸造】铸成成长圣剑',
    body: '【辉星】是储君的专属第二资源，回合结束不会清零且无上限，可用来支付带 ★ 标志的强力星术！首次触发【铸造】会铸成保留攻击牌【君王之剑】，之后每次铸造都会持续强化其本场伤害。',
    glossaryQuery: '辉星',
  },
  {
    id: 'necrobinder_osty_doom',
    badge: '机制提示 · 奥斯提与灾厄',
    title: '【召唤】奥斯提代挡猛击 · 【灾厄】回合末处决',
    body: '敌方攻击穿透你的格挡后，优先由骸骨伙伴【奥斯提】代为承受！通过【召唤】壮大或复活奥斯提；对敌人叠加【灾厄】，当层数 ≥ 目标当前生命时，在其回合结束直接处决！',
    glossaryQuery: '灾厄',
  },
  {
    id: 'status_curse',
    badge: '机制提示 · 状态牌与诅咒牌',
    title: '状态仅限本战 · 诅咒永久留存',
    body: '【伤口/灼伤/晕眩/黏液/虚空】战后自动消失；黑色【诅咒】会永久留在牌组干扰抽牌，建议尽早在商店或事件中移除。',
    glossaryQuery: '状态牌',
  },
]);

export function detectActiveMechanicTip(state, settings) {
  if (!state || state.screen !== 'combat' || !state.combat) return null;
  if (settings && settings.showMechanicTips === false) return null;
  const seen = new Set(Array.isArray(settings?.seenMechanicTips) ? settings.seenMechanicTips : []);
  const byId = (id) => MECHANIC_TIPS.find((t) => t.id === id) || null;
  const combat = state.combat;
  const player = state.player || {};
  const charId = state.characterId || 'ironclad';

  if (charId === 'watcher' && !seen.has('watcher_stance')) {
    return byId('watcher_stance');
  }
  if (charId === 'defect' && !seen.has('defect_orbs')) {
    return byId('defect_orbs');
  }
  if (charId === 'hermit' && !seen.has('hermit_deadon')) {
    return byId('hermit_deadon');
  }
  if (charId === 'regent' && !seen.has('regent_stars')) {
    return byId('regent_stars');
  }
  if (charId === 'necrobinder' && !seen.has('necrobinder_osty_doom')) {
    return byId('necrobinder_osty_doom');
  }
  if ((player.statuses?.mantra ?? 0) > 0 && !seen.has('watcher_mantra')) {
    return byId('watcher_mantra');
  }
  if (charId === 'silent' && !seen.has('silent_mechanics')) {
    return byId('silent_mechanics');
  }
  const hand = Array.isArray(combat.hand) ? combat.hand : [];
  if (
    !seen.has('status_curse') &&
    hand.some((c) => c?.cardId && ['wound', 'dazed', 'slimed', 'burn', 'void', 'clumsy', 'doubt', 'regret', 'parasite', 'injury', 'normality', 'pain', 'shame', 'writhe', 'decay', 'ascenders_bane', 'necronomicurse', 'curse_of_the_bell', 'pride'].includes(c.cardId))
  ) {
    return byId('status_curse');
  }
  if (!seen.has('exhaust_mechanic') && (combat.exhaustPile?.length ?? 0) > 0) {
    return byId('exhaust_mechanic');
  }
  return null;
}

const CORE_MECHANIC_ENTRIES = [
  {
    id: 'kw_block',
    name: '格挡 (Block)',
    category: 'mechanics',
    tag: '核心机制',
    description: '优先抵消受到的攻击伤害。默认在你的下回合开始时自动清零（拥有能力【壁垒】或遗物【锚/船夹板/舵盘】时可保留或自动获得）。',
  },
  {
    id: 'kw_stances',
    name: '姿态：平静 / 愤怒 / 神格 (Stances)',
    category: 'mechanics',
    tag: '观者 · 姿态切换',
    description: '观者核心机制！同一时间只能处于一种姿态：【平静】退出时立刻 +2 能量（紫色莲花 +3）；【愤怒】造成与受到的攻击伤害均翻倍（2×），切记回合结束前退出或备足格挡；【神格】进入时 +3 能量且攻击伤害 ×3，下回合开始自动退出！配合【心灵堡垒】与【猛虎下山】可在切换姿态间叠盾抽牌。',
  },
  {
    id: 'kw_mantra',
    name: '真言与神格 (Mantra & Divinity)',
    category: 'mechanics',
    tag: '观者 · 真言流',
    description: '通过【五体投地】【祈祷】【敬拜】【虔信】【手鼓】等累积真言，每集满 10 层立即消耗 10 层并进入【神格】（立刻 +3 能量、本回合攻击伤害 ×3），并能叠加【光辉】伤害！',
  },
  {
    id: 'kw_mark',
    name: '印记 (Mark)',
    category: 'mechanics',
    tag: '观者 · 点穴流',
    description: '【点穴】对目标施加印记并立刻引爆全场所有带印记敌人的生命流失（无视格挡与脆弱，持续叠加越打越痛）。',
  },
  {
    id: 'kw_poison',
    name: '中毒与毒杀 (Poison)',
    category: 'mechanics',
    tag: '静默猎手 · 毒流',
    description: '敌人在其回合开始时无视格挡直接失去等同于中毒层数的生命，随后层数 -1。若中毒足以致死，敌人将直接倒下而不执行攻击意图！可配合【催化剂】倍增、【尸爆术】清场与【异蛇头骨】额外叠层。',
  },
  {
    id: 'kw_shiv',
    name: '小刀 (Shiv)',
    category: 'mechanics',
    tag: '静默猎手 · 小刀流',
    description: '0 费 4 伤（升级 6 伤）的衍生攻击牌，打出后自动【消耗】。可受【精准】、【袖剑】大幅增伤，并极速触发【手里剑】、【苦无】、【余像】、【凌迟】、【涂毒】与【终结技】！',
  },
  {
    id: 'kw_discard',
    name: '主动弃牌 (Discard)',
    category: 'mechanics',
    tag: '静默猎手 · 弃牌流',
    description: '通过【生存者】、【杂技】、【早有准备】、【计算下注】等卡牌主动弃置手牌时，可触发【战术大师】回能、【本能反应】抽牌、【结实绷带】叠甲、【铜钹】砸伤，并降低【内脏切除】费用与触发【隐秘打击】返能（回合结束自然弃牌不触发）。',
  },
  {
    id: 'kw_upgrade',
    name: '升级 (+)',
    category: 'mechanics',
    tag: '卡牌强化',
    description: '卡牌名称后缀“+”且变为翠绿色，提升伤害/格挡/抽牌数值或降低能量消耗（如费用 1 → 0）。普通卡牌每张最多升级 1 次。',
  },
  {
    id: 'kw_exhaust',
    name: '消耗 (Exhaust)',
    category: 'mechanics',
    tag: '卡牌词条',
    description: '打出或触发消耗后移入【消耗堆】，本场战斗内不再进入洗牌循环，战斗结束后恢复。可触发【无惧疼痛】叠甲、【黑暗之拥】抽牌与【卡戎之灰】全体轰炸。',
  },
  {
    id: 'kw_fatal',
    name: '斩杀 (Fatal)',
    category: 'mechanics',
    tag: '卡牌词条',
    description: '仅当使用带有【斩杀】词条的卡牌（如【狂宴】、【贪婪之手】、【勤学精进】、【仪式匕首】）彻底击败一名非【爪牙】敌人时触发永久奖励。击杀爪牙单位（地精首领随从、青铜球、火炬头、魔刃飞刀）、可复活的暗影虫或一阶段觉醒者均不会触发斩杀效果。',
  },
  {
    id: 'kw_card_choice',
    name: '自选消耗 / 自选升级 / 预见 (Scry)',
    category: 'mechanics',
    tag: '交互选牌',
    description: '【坚毅+】可自选消耗 1 张手牌，【武装】可自选升级 1 张手牌；【预见】可检视抽牌堆顶若干张牌并勾选弃置不需要的牌（【黄金眼】预见 +2，【涅槃】每弃置 1 张提供格挡，【迂回】预见后自动回到手牌）。',
  },
  {
    id: 'kw_innate',
    name: '固有 (Innate)',
    category: 'mechanics',
    tag: '卡牌词条',
    description: '每场战斗第 1 回合必定优先抽到起手手牌中（如【背刺】、【启动流程】、【无限刀刃+】、【余像+】、【战歌+】）。',
  },
  {
    id: 'kw_retain',
    name: '保留 (Retain)',
    category: 'mechanics',
    tag: '卡牌词条',
    description: '回合结束时若仍留在手中，不会进入弃牌堆，而是直接保留至下一回合（如【奇迹】【惩恶】【平安】【时之沙】【坚韧】；观者能力【确立基础】可在保留时永久减费）。',
  },
  {
    id: 'kw_ethereal',
    name: '虚无 (Ethereal)',
    category: 'mechanics',
    tag: '卡牌词条',
    description: '回合结束时若仍留在手牌中未打出，将自动【消耗】移出本场战斗（如【幽灵铠甲】、【天人形态】、【晕眩】、【笨拙】）。',
  },
  {
    id: 'kw_xcost',
    name: 'X 费卡牌',
    category: 'mechanics',
    tag: '卡牌词条',
    description: '打出时消耗当前剩余的全部能量 X（0 点能量时也可打出，生效 0 次），效果随消耗能量次数线性释放（如【旋风斩】、【萎靡】、【串刺】）。',
  },
  {
    id: 'kw_status_curse',
    name: '状态牌与诅咒牌',
    category: 'mechanics',
    tag: '干扰机制',
    description: '【状态牌】（伤口/黏液/晕眩/灼伤/虚空）仅限本场战斗生效；【随机诅咒池】（笨拙/疑虑/悔恨/寄生/受伤/苦恼/羞耻/腐朽，以及极高危的【凡庸】每回合限打 3 张牌与【疼痛】每出其他牌掉 1 血）会永久留在牌组，需在商店或事件移除；另有【进阶之灾】【死灵诅咒】【铃铛的诅咒】不可移除。',
  },
  {
    id: 'kw_rare_pity',
    name: '稀有度动态保底',
    category: 'mechanics',
    tag: '掉落机制',
    description: '战后抽卡未出现金色【稀有】牌时，后续战斗稀有牌掉率每次自动累加 +4%（最高 +40%），一旦刷出稀有牌即重置保底。',
  },
  {
    id: 'kw_neow',
    name: '鲸鱼赐福 (第 0 层)',
    category: 'mechanics',
    tag: '开局机制',
    description: '每局第 1 幕开局先在地图顶部进行 4 选 1 赐福（稳健 / 实用 / 高风险高回报 / 放弃初始遗物换随机首领遗物），可先观察全图路线与首领再做决定。',
  },
  {
    id: 'kw_challenge',
    name: '种子挑战与分享',
    category: 'mechanics',
    tag: '同图分享',
    description: '点击顶部种子徽章或战绩按钮即可复制挑战链接。好友打开后将体验完全相同的角色、地图、赐福与掉落。',
  },
  {
    id: 'kw_daily',
    name: '每日挑战与战绩评分',
    category: 'mechanics',
    tag: '每日限定',
    description: '每天自动生成一套全球同图的日期种子、指定角色与 3 条随机规则词条（构筑增益 + 节奏变化 + 高分挑战）。结算出分与评级（C 至 S+），支持复制战绩卡与每日挑战链接分享。',
  },
  {
    id: 'kw_colorless',
    name: '商店专属无色牌',
    category: 'mechanics',
    tag: '神秘商人',
    description: '共有 35 张跨职业无色牌（20 罕见 + 15 稀有，含神化、贪婪之手、残虐天性、战略大师、万能药、黑暗镣铐、炸弹、心灵震慑、应急按钮、秘密技法、秘密武器、乱战等）。可在神秘商店无色货架（每间商店固定刷出 2 罕见 + 1 稀有）或特定无色事件中获取，不会出现在普通战斗掉落中。',
  },
  {
    id: 'kw_relic_tiers',
    name: '遗物池严格分层与宝箱规模',
    category: 'mechanics',
    tag: '遗物体系',
    description: '全部 113 件遗物严格划分初始/普通/罕见/稀有/商店专属/事件专属/首领 7 大池（含壶铃/铲子/宁静烟斗三大营火遗物，每局至多获得其中 2 件）；宝箱分小/中/大三种规格对应不同稀罕掉率；神秘商店固定刷出一般遗物与商店专属遗物。',
  },
  {
    id: 'kw_chemical_x',
    name: '化学物X / X费强化',
    category: 'mechanics',
    tag: '商店遗物',
    description: '持有商店专属遗物【化学物X】时，所有消耗全部剩余能量的 X 费卡牌（如旋风斩、串刺、萎靡、硬化机体、暴风雨、多重释放）在结算时都会额外 +2 次效果！',
  },
  {
    id: 'kw_watcher_guide',
    name: '观者实战指南 · 安全切态与保留斩杀',
    category: 'mechanics',
    tag: '观者技巧',
    description: '【愤怒】下敌方伤害也会翻倍，切忌无退路硬吃高伤：优先升级【暴怒】降至 1 费，并在进入愤怒前确保手牌留有【警惕】【内心宁静】【不惧妖邪】【化拳/化体/化智为空】或【停顿】兜底，或先精算本回合能否直接斩杀；离开【平静】回复的 +2 能量配合【猛虎下山】【心灵堡垒】即可形成高速低伤循环。',
  },
  {
    id: 'kw_defect_orbs',
    name: '充能球 · 充能 / 激发（故障机器人）',
    category: 'mechanics',
    tag: '故障机器人机制',
    description: '故障机器人初始拥有 3 个充能球槽位（上限 10 个），按从右到左顺序排列，最右侧金框标示的队首充能球将在下次【激发】或满槽溢出时最先触发，其余充能球依次右移！四大球种：⚡闪电球（回合结束 3 伤 / 激发 8 伤）、❄️冰霜球（回合结束 2 盾 / 激发 5 盾）、🌑黑暗球（初始 6 伤，每回合 +6 蓄能，激发打击生命最低的敌人）、☀️等离子球（回合开始 +1 能量 / 激发 +2 能量，不受集中影响）。',
  },
  {
    id: 'kw_focus_lockon',
    name: '集中（Focus）与锁定（Lock-On）',
    category: 'mechanics',
    tag: '故障机器人机制',
    description: '【集中】提高闪电、冰霜、黑暗充能球的被动与激发数值（可为负值，最低降至 0，不影响等离子球）；敌方身上的【锁定】使闪电球与黑暗球对其造成的伤害提高 50%（×1.5），且可被人工制品抵消。',
  },
  {
    id: 'kw_hermit_deadon',
    name: '精准（Dead On）与专注（亡命之徒）',
    category: 'mechanics',
    tag: '拓展英雄 · 亡命之徒',
    description: '亡命之徒的核心站位机制！当手牌为奇数张时，正中 1 张处于【精准】位；偶数张时，正中 2 张均处于【精准】位。打出位于精准位的牌可触发额外特效（如【瞬射】转盾、【爆头】双倍伤、【俯冲】多层护甲、【制高点】抽牌升级）。持有【专注】时，本回合下 1 张精准牌无视手牌位置必定触发！',
  },
  {
    id: 'kw_hermit_bruise_curse',
    name: '瘀伤 / 坚固 / 诅咒联动（亡命之徒）',
    category: 'mechanics',
    tag: '拓展英雄 · 亡命之徒',
    description: '【瘀伤】使敌人本回合承受的每次攻击伤害固定增加对应点数（计入易伤前，敌方回合开始时清除，【恐惧】可锁定保留）；【坚固】令下次未格挡攻击伤害至多降至 2 点；亡命之徒亦可借由【纪念品】【渴求】【低调行事】等将诅咒转化为高额防御或战力。',
  },
  {
    id: 'kw_regent_stars_forge',
    name: '辉星（Stars）与铸造（Forge）（储君）',
    category: 'mechanics',
    tag: '拓展英雄 · 储君',
    description: '【辉星】是储君的专属第二资源：通过【天赋君权】【崇拜】【收集光辉】【隐秘藏品】等获得，回合结束不会清零且无上限，用于支付带 ★ 费用的强力星术（如【陨星】【星界脉冲】【群星斗篷】）。【铸造】首次触发时会铸成保留攻击牌【君王之剑】（2 费基础 10 伤），之后每次铸造都会持续强化其本场伤害！',
  },
  {
    id: 'kw_necrobinder_osty_doom',
    name: '召唤 / 奥斯提 / 灾厄 / 灵魂（亡灵契约师）',
    category: 'mechanics',
    tag: '拓展英雄 · 亡灵契约师',
    description: '【召唤】可强化骸骨伙伴【奥斯提】的生命与上限（倒地时立刻复活）。敌方攻击穿透你的格挡后，溢出伤害优先由奥斯提代挡；奥斯提的攻击不受玩家力量/虚弱/姿态影响，受【钙化】加成。【灾厄】不会自然衰减，在敌方回合结束时若灾厄层数 ≥ 目标当前生命，将直接处决目标！【灵魂】是 0 费抽 2/3 消耗衍生牌。',
  },
  {
    id: 'kw_act3',
    name: '第三幕 · 深渊圣殿',
    category: 'mechanics',
    tag: '终极攀登',
    description: '击败第二幕首领后可继续攀登第三幕（涵盖暗影虫群、尖塔蔓生体、瞬息、蠕动之块、圆球行者、巨型石首、复仇女神、爬虫术士等 17 种强敌），并在第 16 层挑战时间吞噬者、觉醒者或多努与德卡双首领！',
  },
];

export function getGlossaryEntries() {
  const statusEntries = Object.values(STATUS_METADATA).map((meta) => {
    const isDebuff = meta.polarity === 'debuff';
    return {
      id: `status_${meta.id}`,
      statusKey: meta.id,
      polarity: meta.polarity,
      name: meta.name,
      category: isDebuff ? 'debuffs' : 'buffs',
      tag: isDebuff ? '负面状态 (Debuff)' : '正面状态 (Buff)',
      description: meta.describe(2),
    };
  });
  return [...CORE_MECHANIC_ENTRIES, ...statusEntries];
}
