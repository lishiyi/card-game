/**
 * Playable character definitions (The Ironclad & The Silent).
 * Extensible registry driving starter deck, vitals, relics, potions, card pools, and theme accents.
 */

function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const val of Object.values(obj)) {
      deepFreeze(val);
    }
  }
  return obj;
}

export const DEFAULT_CHARACTER_ID = 'ironclad';

export const CHARACTER_LIBRARY = deepFreeze({
  ironclad: {
    id: 'ironclad',
    origin: 'vanilla',
    name: '铁甲战士',
    englishName: 'The Ironclad',
    title: '血火重甲的尖塔征服者',
    accentTheme: 'crimson',
    artKey: 'ironclad',
    maxHp: 80,
    asc4MaxHp: 75,
    startingGold: 99,
    maxEnergy: 3,
    starterRelic: 'burning_blood',
    bossStarterUpgrade: 'black_blood',
    starterPotion: 'fury_potion',
    archetypes: ['力量多段', '腐化消耗', '壁垒叠盾'],
    summary:
      '高血量与战后稳定回血的均衡战士。擅长叠加力量打出毁灭连击、围绕消耗牌触发联动，或筑起不破壁垒以盾反杀。',
    starterDeck: [
      'strike',
      'strike',
      'strike',
      'strike',
      'strike',
      'defend',
      'defend',
      'defend',
      'defend',
      'bash',
    ],
  },
  silent: {
    id: 'silent',
    origin: 'vanilla',
    name: '静默猎手',
    englishName: 'The Silent',
    title: '剧毒、飞刀与灵动过牌的暗影刺客',
    accentTheme: 'emerald',
    artKey: 'silent',
    maxHp: 70,
    asc4MaxHp: 65,
    startingGold: 99,
    maxEnergy: 3,
    starterRelic: 'ring_of_the_snake',
    bossStarterUpgrade: 'ring_of_the_serpent',
    starterPotion: 'poison_potion',
    archetypes: ['剧毒叠层', '小刀连击', '弃牌过牌'],
    summary:
      '起手多抽 2 张牌的敏捷猎手。可用剧毒与催化剂指数融化强敌、凭零费小刀高频触发连击，或借主动弃牌运转高速过牌引擎。',
    starterDeck: [
      'strike',
      'strike',
      'strike',
      'strike',
      'strike',
      'defend',
      'defend',
      'defend',
      'defend',
      'defend',
      'neutralize',
      'survivor',
    ],
  },
  watcher: {
    id: 'watcher',
    origin: 'vanilla',
    name: '观者',
    englishName: 'The Watcher',
    title: '掌控姿态、真言与预见的盲眼圣僧',
    accentTheme: 'amethyst',
    artKey: 'watcher',
    maxHp: 72,
    asc4MaxHp: 68,
    startingGold: 99,
    maxEnergy: 3,
    starterRelic: 'pure_water',
    bossStarterUpgrade: 'holy_water',
    starterPotion: 'stance_potion',
    archetypes: ['姿态舞', '真言神格', '预见保留'],
    summary:
      '洞察命运的盲眼圣僧。在【平静】与【愤怒】间灵动切换，汇聚【真言】踏入【神格】三倍爆发，或凭【预见】精算斩杀。',
    starterDeck: [
      'strike',
      'strike',
      'strike',
      'strike',
      'defend',
      'defend',
      'defend',
      'defend',
      'eruption',
      'vigilance',
    ],
  },
  defect: {
    id: 'defect',
    origin: 'vanilla',
    name: '故障机器人',
    englishName: 'The Defect',
    title: '驾驭充能球与机械协议的构装体',
    accentTheme: 'azure',
    artKey: 'defect',
    maxHp: 72,
    asc4MaxHp: 68,
    startingGold: 99,
    maxEnergy: 3,
    starterRelic: 'cracked_core',
    bossStarterUpgrade: 'frozen_core',
    starterPotion: 'potion_of_capacity',
    archetypes: ['充能球流', '集中冰盾', '零费连击'],
    summary:
      '重获意识的尖塔构装体。引导闪电、冰霜、黑暗与等离子充能球协同作战，叠加【集中】放大攻防，或以零费引擎高速运转。',
    starterDeck: [
      'strike',
      'strike',
      'strike',
      'strike',
      'defend',
      'defend',
      'defend',
      'defend',
      'zap',
      'dualcast',
    ],
  },
  hermit: {
    id: 'hermit',
    origin: 'expansion',
    expansionSource: 'Downfall',
    name: '亡命之徒',
    englishName: 'The Hermit',
    title: '精准枪术与诅咒驭暗的荒野孤胆枪手',
    accentTheme: 'amber',
    artKey: 'hermit',
    maxHp: 75,
    asc4MaxHp: 71,
    startingGold: 99,
    maxEnergy: 3,
    starterRelic: 'memento',
    bossStarterUpgrade: 'clasped_locket',
    starterPotion: 'tonic',
    archetypes: ['精准瞄准', '瘀伤爆发', '诅咒驭暗'],
    summary:
      '来自拓展 Downfall 的荒野枪手。围绕手牌正中触发【精准】奇效、叠高【瘀伤】放大火力，或化【诅咒】为攻防资源。',
    starterDeck: [
      'strike',
      'strike',
      'strike',
      'strike',
      'defend',
      'defend',
      'defend',
      'defend',
      'snapshot',
      'covet',
    ],
  },
  regent: {
    id: 'regent',
    origin: 'expansion',
    expansionSource: 'Slay the Spire 2',
    name: '储君',
    englishName: 'The Regent',
    title: '群星王座的继承人',
    accentTheme: 'royal',
    artKey: 'regent',
    maxHp: 75,
    asc4MaxHp: 71,
    startingGold: 99,
    maxEnergy: 3,
    starterRelic: 'divine_right',
    bossStarterUpgrade: 'divine_destiny',
    starterPotion: 'star_potion',
    archetypes: ['辉星引擎', '铸造圣剑', '仆从造牌'],
    summary:
      '群星王座的继承人。积蓄跨回合不清空的【辉星】施展宇宙之力，不断【铸造】并强化专属武器【君王之剑】，或驱策仆从转化手牌掌控战局。',
    starterDeck: [
      'strike',
      'strike',
      'strike',
      'strike',
      'defend',
      'defend',
      'defend',
      'defend',
      'falling_star',
      'venerate',
    ],
  },
  necrobinder: {
    id: 'necrobinder',
    origin: 'expansion',
    expansionSource: 'Slay the Spire 2',
    name: '亡灵契约师',
    englishName: 'The Necrobinder',
    title: '驱策骸骨巨手的尖塔巫妖',
    accentTheme: 'necro',
    artKey: 'necrobinder',
    maxHp: 66,
    asc4MaxHp: 62,
    startingGold: 99,
    maxEnergy: 3,
    starterRelic: 'bound_phylactery',
    bossStarterUpgrade: 'phylactery_unbound',
    starterPotion: 'potion_of_doom',
    archetypes: ['奥斯提召唤', '灾厄处决', '灵魂过牌'],
    summary:
      '驱策骸骨巨手奥斯提的尖塔巫妖。通过【召唤】壮大奥斯提为你挡刀并发动独立猛击、叠加【灾厄】在敌方回合末瞬间处决，或以 0 费【灵魂】驱动高速过牌引擎。',
    starterDeck: [
      'strike',
      'strike',
      'strike',
      'strike',
      'defend',
      'defend',
      'defend',
      'defend',
      'bodyguard',
      'unleash',
    ],
  },
});

export const CHARACTER_IDS = deepFreeze(Object.keys(CHARACTER_LIBRARY));

export const VANILLA_CHARACTER_IDS = deepFreeze(
  CHARACTER_IDS.filter((id) => CHARACTER_LIBRARY[id].origin !== 'expansion')
);

export const EXPANSION_CHARACTER_IDS = deepFreeze(
  CHARACTER_IDS.filter((id) => CHARACTER_LIBRARY[id].origin === 'expansion')
);

export function isExpansionCharacter(characterId) {
  if (typeof characterId !== 'string') return false;
  const key = characterId.trim().toLowerCase();
  return CHARACTER_LIBRARY[key]?.origin === 'expansion';
}

export function getEnabledCharacterIds(settings) {
  return settings?.enableExpansionCharacters ? CHARACTER_IDS : VANILLA_CHARACTER_IDS;
}

export function normalizeCharacterId(characterId) {
  if (typeof characterId === 'string') {
    const key = characterId.trim().toLowerCase();
    if (CHARACTER_LIBRARY[key]) return key;
  }
  return DEFAULT_CHARACTER_ID;
}

export function normalizeEnabledCharacterId(characterId, settings) {
  const normalized = normalizeCharacterId(characterId);
  const enabled = getEnabledCharacterIds(settings);
  return enabled.includes(normalized) ? normalized : enabled[0] || DEFAULT_CHARACTER_ID;
}

export function getCharacterDef(characterId) {
  return CHARACTER_LIBRARY[normalizeCharacterId(characterId)];
}
