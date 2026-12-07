/**
 * Standalone lightweight inline-SVG vector art for The Necrobinder (< 10 KB).
 */
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sid = (s) => { const c = String(s ?? '').replace(/[^a-zA-Z0-9_-]/g, ''); return c ? `-${c}` : ''; };
const lg = (id, a, b, x2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="1"><stop offset="0%" stop-color="${a}"/><stop offset="100%" stop-color="${b}"/></linearGradient>`;
const rg = (id, a, b, op = 1) => `<radialGradient id="${id}" cx="50%" cy="46%" r="52%"><stop offset="0%" stop-color="${a}" stop-opacity="${op}"/><stop offset="100%" stop-color="${b}" stop-opacity="0"/></radialGradient>`;
const svg = (vb, a, b) => `<svg viewBox="${vb}" ${a} aria-hidden="true">${b}</svg>`;
const ci = (x, y, r, f, st = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"${st}/>`;

export function getNecrobinderHeroSvg(mode = 'normal', scope = '') {
  const p = `nb-hero${sid(scope)}`;
  return svg('0 0 180 180', 'class="unit-svg hero-svg" data-hero-svg="necrobinder"', `<defs>${rg(`${p}-a`, '#4fd1a5', '#0d0b1a', mode === 'hit' ? 0.55 : 0.34)}${lg(`${p}-r`, '#2e1b4b', '#0d1a24', 0.3)}${lg(`${p}-t`, '#6ef2cb', '#229e88')}</defs><ellipse cx="90" cy="158" rx="48" ry="10" fill="rgba(8,6,18,.5)"/>${ci(90, 84, 66, `url(#${p}-a)`)}<path d="M50 154L60 72Q90 54 120 72L132 154Q90 162 50 154Z" fill="url(#${p}-r)" stroke="#4fd1a5" stroke-width="1.6"/><path d="M74 96L90 120L106 96" fill="none" stroke="url(#${p}-t)" stroke-width="2"/><path d="M58 64Q90 22 122 64L116 80Q90 70 64 80Z" fill="#23143d" stroke="#7c3aed"/><path d="M70 50Q90 38 110 50L106 72Q90 80 74 72Z" fill="#efe9f4" stroke="#5b3b82"/><path d="M68 46L76 30L85 44L90 26L95 44L104 30L112 46" fill="none" stroke="#c4b5fd" stroke-width="2"/>${ci(81, 59, 2.2, '#5eead4', ' stroke="#120b1f"')}${ci(99, 59, 2.2, '#5eead4', ' stroke="#120b1f"')}<path d="M132 38L144 152" stroke="#c8bed8" stroke-width="3"/>${ci(131, 36, 10, '#1b1230', ' stroke="#4fd1a5" stroke-width="1.8"')}${ci(131, 36, 4.8, `url(#${p}-t)`)}`);
}

export function getOstySvg(mode = 'normal', scope = '') {
  const d = mode === 'down', p = `nb-osty-${d ? 'd' : 'n'}${sid(scope)}`;
  const fx = d ? '<path d="M72 86L86 98L80 112M108 88L98 104L110 118" fill="none" stroke="#241938" stroke-width="2"/>' : `<path d="M52 136Q90 150 128 136" fill="none" stroke="#5eead4" stroke-width="2" stroke-dasharray="6 5"/>${ci(48, 60, 3.6, '#5eead4')}${ci(134, 54, 3, '#c084fc')}`;
  return svg('0 0 180 180', `class="unit-svg osty-svg" data-osty-svg="${d ? 'down' : 'normal'}"`, `<defs>${rg(`${p}-g`, d ? '#6d5c8a' : '#3ef0c5', '#0d0b1a', d ? 0.16 : 0.4)}${lg(`${p}-b`, d ? '#8a8298' : '#f4efe6', d ? '#4f485e' : '#b7abca', 0.2)}</defs><ellipse cx="90" cy="156" rx="46" ry="10" fill="rgba(6,5,14,.48)"/>${ci(90, 88, 64, `url(#${p}-g)`)}<g transform="${d ? 'translate(0,18) rotate(-10 90 100)' : ''}" opacity="${d ? 0.72 : 1}" fill="url(#${p}-b)" stroke="#3d2b57" stroke-width="1.8"><path d="M56 112Q52 84 68 74H112Q128 84 124 114Q112 134 90 134Q68 134 56 112ZM60 36h12v40H60ZM78 24h13v52H78ZM97 26h13v50H97ZM115 42h11v38h-11ZM40 84h14v28H40Z"/>${ci(90, 102, 14, '#171029', ` stroke="${d ? '#6b5e82' : '#5eead4'}" stroke-width="2"`)}${ci(90, 102, 6.5, d ? '#5b4b75' : '#4fd1a5', ' stroke="none"')}${fx}</g>`);
}

const OSTY = new Set(['bodyguard', 'unleash', 'afterlife', 'flatten', 'invoke', 'poke', 'pull_aggro', 'bone_shards', 'calcify', 'reanimate', 'high_five', 'rattle', 'fetch', 'spur', 'sacrifice', 'necro_mastery', 'friendship', 'sweeping_gaze', 'right_hand_hand', 'sic_em', 'melancholy', 'protector', 'squeeze', 'sentry_mode']);
const DOOM = new Set(['blight_strike', 'negative_pulse', 'scourge', 'deathbringer', 'countdown', 'end_of_days', 'times_up', 'no_escape', 'deaths_door', 'oblivion', 'shroud', 'reaper_form', 'borrowed_time', 'neurosurge', 'misery', 'hang']);
const SOUL = new Set(['soul', 'wisp', 'grave_warden', 'reave', 'capture_spirit', 'soul_storm', 'dirge', 'haunt', 'devour_life', 'severance', 'seance', 'spirit_of_ash', 'call_of_the_void', 'demesne']);

export function getNecrobinderCardArtKey(cardId, stats = {}) {
  if (cardId === 'defend') return 'necro_osty';
  if (cardId === 'strike') return 'necro_ritual';
  if (OSTY.has(cardId) || stats.isOstyAttack || stats.summon > 0 || stats.summonPerX > 0 || stats.healOsty > 0 || stats.costMinusPerOstyDeath > 0 || stats.applySelfStatuses?.nextTurnSummon > 0 || stats.applySelfStatuses?.calcify > 0 || stats.applySelfStatuses?.sentryMode > 0 || stats.sacrificeOstyForBlock > 0 || stats.sacrificeOstyTripleMaxHpBlock) return 'necro_osty';
  if (DOOM.has(cardId) || stats.applyEnemyStatuses?.doom > 0 || stats.applyEnemyStatuses?.oblivion > 0 || stats.applyAllEnemiesStatuses?.doom > 0 || stats.applySelfStatuses?.doom > 0 || stats.applySelfStatuses?.neurosurge > 0 || stats.applyDoomEqualUnblocked || stats.damageFromEnemyDoom || stats.applySelfStatuses?.countdown > 0 || stats.applySelfStatuses?.shroud > 0 || stats.applySelfStatuses?.reaperForm > 0) return 'necro_doom';
  if (SOUL.has(cardId) || stats.addDrawSoulX || stats.addSoulToAllPiles || stats.transformDrawChooseTo === 'soul' || stats.bonusDamagePerExhaustSoul > 0 || stats.applySelfStatuses?.spiritOfAsh > 0 || stats.addDrawCards?.some?.((c) => c?.cardId === 'soul')) return 'necro_soul';
  return 'necro_ritual';
}

const CARDS = {
  necro_osty: ['#13262e', '#231438', `${ci(64, 38, 27, '#4fd1a5', ' opacity=".18"')}<path d="M46 51Q45 37 54 32H74Q83 37 82 51Q74 61 64 61Q54 61 46 51ZM50 14h6v19h-6ZM60 9h7v25h-7ZM71 12h6v22h-6Z" fill="#eae4f2" stroke="#3b2654"/>${ci(64, 45, 5.5, '#171029', ' stroke="#5eead4" stroke-width="1.5"')}${ci(64, 45, 2.4, '#5eead4')}`],
  necro_doom: ['#3b1578', '#0d0919', `${ci(64, 36, 22, 'none', ' stroke="#c084fc" stroke-dasharray="4 3"')}<path d="M50 37Q50 18 64 18Q78 18 78 37Q78 46 72 50V56H56V50Q50 46 50 37Z" fill="#efe9f7" stroke="#581c87"/>${ci(58, 35, 1.9, '#5eead4', ' stroke="#1a0d2e" stroke-width="1.3"')}${ci(70, 35, 1.9, '#5eead4', ' stroke="#1a0d2e" stroke-width="1.3"')}`],
  necro_soul: ['#134e4a', '#0b1020', `<path d="M64 11Q82 27 75 45Q70 56 64 61Q58 56 53 45Q46 27 64 11Z" fill="#5eead4" opacity=".88"/><path d="M64 19Q74 30 70 42Q66 50 64 53Q62 50 58 42Q54 30 64 19Z" fill="#e6fffa"/>${ci(35, 27, 3.2, '#99f6e4', ' opacity=".65"')}${ci(93, 43, 2.8, '#c4b5fd', ' opacity=".7"')}`],
  necro_ritual: ['#22133d', '#0f292e', `${ci(64, 36, 24, 'none', ' stroke="#4fd1a5" opacity=".65"')}<polygon points="64,14 83,47 45,47" fill="none" stroke="#c084fc" stroke-width="1.5"/><path d="M37 58L91 16" stroke="#e9e2f5" stroke-width="2.2"/><path d="M78 14Q98 16 93 34Q86 24 78 14Z" fill="#5eead4"/>`],
};

export function getNecrobinderCardArtSvg(artKey, scope = '') {
  const k = CARDS[artKey] ? artKey : 'necro_ritual', [a, b, body] = CARDS[k], id = `nb-c-${k.slice(6)}${sid(scope)}-bg`;
  return svg('0 0 128 72', `class="card-art-svg" data-card-art="${k}"`, `<defs>${lg(id, a, b)}</defs><rect width="128" height="72" fill="url(#${id})"/>${body}`);
}

const RELICS = {
  bound_phylactery: ['#5eead4', '#7c3aed', '#171128', '#4fd1a5', '<polygon points="18,6 27,18 18,30 9,18" fill="url(#G)" stroke="#e9e2f5"/><path d="M9 12L27 24M27 12L9 24" stroke="#2d1d4a" stroke-width="1.4"/>'],
  phylactery_unbound: ['#a7f3d0', '#7c3aed', '#1c1033', '#c084fc', `<polygon points="18,4.5 28.5,18 18,31.5 7.5,18" fill="url(#G)" stroke="#f5f3ff"/>${ci(18, 18, 4.6, '#fff', ' opacity=".88"')}`],
  bone_flute: ['#f5f0e6', '#b8abc9', '#141e26', '#5eead4', `<path d="M8 25L26 9L28.5 11.5L10.5 27.5Z" fill="url(#G)" stroke="#3c2a54"/>${ci(15, 20.5, 1.3, '#18122b')}${ci(20, 16.5, 1.3, '#18122b')}`],
  funerary_mask: ['#efe9f7', '#9f8cc4', '#161126', '#5eead4', `<path d="M11 11Q18 7 25 11L24 23Q18 29 12 23Z" fill="url(#G)" stroke="#3b2654"/>${ci(15, 17, 1.8, '#171029')}${ci(21, 17, 1.8, '#171029')}<path d="M15 23Q18 25 21 23" fill="none" stroke="#3b2654" stroke-width="1.3"/>`],
  book_repair_knife: ['#e2e8f0', '#64748b', '#1b1426', '#c084fc', '<path d="M9 26L15 20L17.5 22.5L11.5 28.5Z" fill="#7c3aed"/><path d="M15 20L26 8L27.5 13L17.5 22.5Z" fill="url(#G)" stroke="#f5f3ff" stroke-width="0.9"/>'],
  big_hat: ['#7c3aed', '#2e1065', '#151226', '#a855f7', '<ellipse cx="18" cy="24.5" rx="11.5" ry="3.2" fill="url(#G)" stroke="#e9d5ff"/><path d="M11.5 23.5L18 7.5L24.5 23.5Z" fill="url(#G)" stroke="#e9d5ff"/><path d="M13 21H23" stroke="#5eead4" stroke-width="1.6"/>'],
  bookmark: ['#5eead4', '#0f766e', '#171329', '#5eead4', '<path d="M12 7H24V28L18 23L12 28Z" fill="url(#G)" stroke="#e6fffa"/><path d="M15 12H21M15 16H21" stroke="#134e4a" stroke-width="1.3"/>'],
  ivory_tile: ['#fef9ef', '#d6cfc2', '#171d24', '#f5f0e6', '<rect x="10.5" y="7" width="15" height="22" rx="2.4" fill="url(#G)" stroke="#5b3b82" stroke-width="1.2"/><path d="M15 14H21M18 11V24M14.5 20H21.5" stroke="#7c3aed" stroke-width="1.5"/>'],
  undying_sigil: ['#c084fc', '#4fd1a5', '#160f26', '#c084fc', '<polygon points="18,6.5 27,22.5 9,22.5" fill="none" stroke="url(#G)" stroke-width="1.7"/><polygon points="18,29.5 27,13.5 9,13.5" fill="none" stroke="url(#G)" stroke-width="1.7"/>'],
};

export function getNecrobinderRelicSvg(relicId, options = {}) {
  const sp = RELICS[relicId];
  if (!sp) return null;
  const cls = options.className ? `relic-svg ${options.className}` : 'relic-svg', loot = options.lootIcon ? ' data-loot-icon="relic"' : '', g = `nb-rel-${relicId}${sid(options.scope)}-g`;
  return svg('0 0 36 36', `width="36" height="36" class="${esc(cls)}" data-relic-svg="${esc(relicId)}"${loot}`, `<defs>${lg(g, sp[0], sp[1])}</defs>${ci(18, 18, 15.5, sp[2], ` stroke="${sp[3]}" stroke-width="1.5"`)}${sp[4].replaceAll('url(#G)', `url(#${g})`)}`);
}

export function getNecrobinderPotionAccentColor(id) {
  return id === 'potion_of_doom'
    ? 'hsl(276,82%,68%)'
    : id === 'bone_brew'
      ? 'hsl(162,72%,58%)'
      : id === 'pot_of_ghouls'
        ? 'hsl(186,78%,62%)'
        : null;
}

export function getNecrobinderPotionIconSvg(id, size = 20, opt = {}) {
  if (id !== 'potion_of_doom' && id !== 'bone_brew' && id !== 'pot_of_ghouls') return null;
  const s = Number(size) || 20, doom = id === 'potion_of_doom', ghouls = id === 'pot_of_ghouls', cls = opt.className ? `potion-icon-svg ${opt.className}` : 'potion-icon-svg', loot = opt.lootIcon ? ' data-loot-icon="potion"' : '', g = `nb-pot-${id}${sid(opt.scope)}-l`, a = doom ? '#c084fc' : ghouls ? '#67e8f9' : '#5eead4', b = doom ? '#581c87' : ghouls ? '#155e75' : '#0f766e';
  const inn = doom
    ? `${ci(14, 18.2, 3, '#f3e8ff')}${ci(12.8, 17.8, 0.9, '#2e1065')}${ci(15.2, 17.8, 0.9, '#2e1065')}`
    : ghouls
      ? '<path d="M14 14.5Q17 17.5 15.8 21.2Q14 23 12.2 21.2Q11 17.5 14 14.5Z" fill="#e6fffa"/>'
      : '<path d="M10.5 18.8L17.5 16.2" stroke="#f5f0e6" stroke-width="2"/>';
  return svg('0 0 28 28', `width="${s}" height="${s}" class="${esc(cls)}" data-potion-icon="${esc(id)}"${loot} fill="none"`, `<defs>${lg(g, a, b, 0)}</defs><rect x="11" y="2.6" width="6" height="2.8" rx="1" fill="#d8cfe6"/><path d="M11.8 5.4V9L6.8 16.4A5.8 5.8 0 0 0 11.6 24.8H16.4A5.8 5.8 0 0 0 21.2 16.4L16.2 9V5.4Z" fill="#171128" stroke="${a}" stroke-width="1.4"/><path d="M8.4 16.8A4.8 4.8 0 0 0 11.8 23.6H16.2A4.8 4.8 0 0 0 19.6 16.8L18.2 14.6H9.8Z" fill="url(#${g})"/>${inn}`);
}

const ST = {
  doom: ['#1d1033', '#c084fc', `<defs>D</defs><path d="M7.5 11.5Q7.5 6.5 12 6.5Q16.5 6.5 16.5 11.5Q16.5 14 14.5 15V17.5H9.5V15Q7.5 14 7.5 11.5Z" fill="url(#G)"/>${ci(10.2, 11.2, 1.3, '#5eead4')}${ci(13.8, 11.2, 1.3, '#5eead4')}`],
  nextTurnSummon: ['#10252b', '#5eead4', '<path d="M8.5 16.5V10.5M11 16.5V8M13.5 16.5V9M16 16.5V11.5" stroke="#eae4f2" stroke-width="1.7"/><path d="M7.5 16.5Q12 19 16.5 16.5" fill="none" stroke="#5eead4" stroke-width="1.6"/>'],
  calcify: ['#18222d', '#7dd3fc', `<path d="M7 17L17 7" stroke="#f4efe6" stroke-width="2.4"/>${ci(7, 17, 2, '#f4efe6')}${ci(17, 7, 2, '#f4efe6')}`],
  countdown: ['#1f1433', '#a855f7', `<path d="M8 6.5H16L12 12L16 17.5H8L12 12Z" fill="none" stroke="#e9d5ff" stroke-width="1.5"/>${ci(12, 15.2, 1.6, '#5eead4')}`],
  shroud: ['#161c2e', '#67e8f9', '<path d="M12 6L17.5 8.5V13.2Q17.5 17.2 12 19Q6.5 17.2 6.5 13.2V8.5Z" fill="none" stroke="#67e8f9" stroke-width="1.6"/><path d="M9.5 11.5H14.5M12 9V15.5" stroke="#e9d5ff" stroke-width="1.4"/>'],
  haunt: ['#112529', '#5eead4', `<path d="M8 17V11.5Q8 7 12 7Q16 7 16 11.5V17L14 15.5L12 17L10 15.5Z" fill="#5eead4" opacity=".88"/>${ci(10.6, 11.2, 1.1, '#0d1a24')}${ci(13.4, 11.2, 1.1, '#0d1a24')}`],
  danseMacabre: ['#241430', '#f0abfc', `<path d="M8 17Q12 12 16 17" fill="none" stroke="#f0abfc" stroke-width="1.6"/>${ci(12, 9.2, 2.8, '#efe9f7')}<path d="M9 13.5L15 13.5" stroke="#5eead4" stroke-width="1.5"/>`],
  friendship: ['#162624', '#86efac', `<path d="M7.5 13.5L10.5 10.5L13.5 13.5L16.5 10.5" fill="none" stroke="#86efac" stroke-width="1.7"/>${ci(9, 15.5, 1.5, '#f5f0e6')}${ci(15, 15.5, 1.5, '#5eead4')}`],
  oblivion: ['#280f2e', '#e879f9', `${ci(12, 12, 5.2, 'none', ' stroke="#e879f9" stroke-width="1.6"')}${ci(12, 12, 2, '#5eead4')}<path d="M7 7L17 17" stroke="#f5d0fe" stroke-width="1.3"/>`],
  devourLife: ['#112622', '#34d399', '<path d="M12 6.5Q16.2 10.5 14.5 15Q13.2 17.5 12 18Q10.8 17.5 9.5 15Q7.8 10.5 12 6.5Z" fill="#34d399"/><path d="M12 10V15M9.5 12.5H14.5" stroke="#0d1f1c" stroke-width="1.5"/>'],
  necroMastery: ['#1d1833', '#c4b5fd', '<path d="M7.5 15.5L12 7L16.5 15.5Z" fill="none" stroke="#c4b5fd" stroke-width="1.6"/><path d="M12 10.5V16.5M9.5 14H14.5" stroke="#5eead4" stroke-width="1.5"/>'],
  reaperForm: ['#240e36', '#c084fc', '<path d="M8 17.5L15.5 7.5" stroke="#efe9f7" stroke-width="2"/><path d="M10 7.5Q17.5 6.5 17 14Q14.5 10.5 10 7.5Z" fill="#c084fc"/>'],
  sicEm: ['#2a1426', '#fb7185', '<path d="M7.5 8.5L10 15.5L12 10.5L14 15.5L16.5 8.5" fill="none" stroke="#fda4af" stroke-width="1.7"/><path d="M7 16.5H17" stroke="#5eead4" stroke-width="1.3"/>'],
  freeEthereal: ['#151b33', '#818cf8', `<defs>D</defs><path d="M7 17L17 7" stroke="#e0e7ff" stroke-width="1.8"/><path d="M8 8Q12 6.5 16 8Q17.5 12 16 16" fill="none" stroke="url(#G)" stroke-width="1.6"/>`],
  necroLethality: ['#2a1122', '#f43f5e', '<path d="M7 17L17 7M12.5 7H17V11.5" fill="none" stroke="#fda4af" stroke-width="1.8"/><path d="M8.5 12.5L11.5 15.5" stroke="#5eead4" stroke-width="1.5"/>'],
  pagestorm: ['#132330', '#38bdf8', '<rect x="7.5" y="7" width="6.5" height="9" rx="1" fill="none" stroke="#bae6fd" stroke-width="1.4"/><rect x="10.5" y="8.5" width="6.5" height="9" rx="1" fill="#132330" stroke="#5eead4" stroke-width="1.4"/>'],
  sleightOfFlesh: ['#261428', '#e879f9', `<defs>D</defs><path d="M7.5 15.5Q12 7.5 16.5 15.5Z" fill="url(#G)"/><path d="M12 10V15" stroke="#fdf4ff" stroke-width="1.5"/>`],
  callOfTheVoid: ['#19102e', '#a78bfa', `${ci(12, 12, 5.4, 'none', ' stroke="#a78bfa" stroke-width="1.5" stroke-dasharray="3 2"')}${ci(12, 12, 2.3, '#5eead4')}`],
  demesne: ['#1a1333', '#c084fc', `<defs>D</defs><polygon points="12,6 17.5,12 12,18 6.5,12" fill="url(#G)" stroke="#e9d5ff" stroke-width="1.2"/>${ci(12, 12, 2, '#5eead4')}`],
  neurosurge: ['#291326', '#fb923c', '<path d="M12.5 6.5L8.5 12.5H12L11.5 17.5L15.5 11.5H12Z" fill="#fdba74" stroke="#7c2d12" stroke-width="0.9"/>'],
  spiritOfAsh: ['#1a222b', '#94a3b8', '<path d="M12 6.5L17 9V13.5Q17 17 12 18.5Q7 17 7 13.5V9Z" fill="#334155" stroke="#cbd5e1" stroke-width="1.4"/><path d="M12 9.5Q14 11.5 12 15Q10 11.5 12 9.5Z" fill="#5eead4"/>'],
  sentryMode: ['#10242c', '#2dd4bf', `<path d="M6.5 12Q12 7 17.5 12Q12 17 6.5 12Z" fill="none" stroke="#5eead4" stroke-width="1.6"/>${ci(12, 12, 2.2, '#e9d5ff')}`],
};

export function getNecrobinderStatusSvg(k, opt = {}) {
  const sp = ST[k];
  if (!sp) return null;
  const pol = opt.polarity === 'debuff' ? 'debuff' : 'buff', cls = opt.className ? `status-svg ${opt.className}` : 'status-svg', g = `nb-st-${k}${sid(opt.scope)}-g`;
  return svg('0 0 24 24', `width="24" height="24" class="${esc(cls)}" data-status-svg="${esc(k)}" data-status-polarity="${pol}"`, `<rect x="2" y="2" width="20" height="20" rx="5" fill="${sp[0]}" stroke="${sp[1]}" stroke-width="1.5"/>${sp[2].replace('D', lg(g, '#c084fc', '#4c1d95', 0)).replaceAll('url(#G)', `url(#${g})`)}`);
}
