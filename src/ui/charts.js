/**
 * Pure-SVG dark-fantasy gilded charts for Run Statistics Visualization (#15):
 * - Per-floor HP curve (with Max HP reference line & Act markers)
 * - Damage source breakdown donut chart (Attack / Poison / Orb / Other)
 * - Most-played cards horizontal bar ranking
 * Zero external dependencies; works identically in PWA and standalone single-file HTML.
 */

import { CARD_LIBRARY } from '../data/cards.js';
import { escapeHtml } from './helpers.js';

export function renderHpCurveSvg(floorSnapshots = []) {
  const pts = Array.isArray(floorSnapshots)
    ? floorSnapshots.filter((p) => p && Number.isFinite(p.hp) && Number.isFinite(p.maxHp))
    : [];
  if (pts.length === 0) {
    return `<div class="chart-empty">暂无逐层生命轨迹数据</div>`;
  }

  const w = 360;
  const h = 132;
  const padL = 28;
  const padR = 12;
  const padT = 14;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxVal = Math.max(40, ...pts.map((p) => Math.max(p.maxHp || 1, p.hp || 0)));

  const xAt = (idx) => (pts.length === 1 ? padL + plotW / 2 : padL + (idx / (pts.length - 1)) * plotW);
  const yAt = (val) => padT + plotH - (Math.max(0, val) / maxVal) * plotH;

  const hpLine = pts.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.hp).toFixed(1)}`).join(' ');
  const maxLine = pts.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.maxHp).toFixed(1)}`).join(' ');
  const areaPoints = `${xAt(0).toFixed(1)},${(padT + plotH).toFixed(1)} ${hpLine} ${xAt(pts.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)}`;

  const dots = pts
    .map((p, i) => {
      const cx = xAt(i).toFixed(1);
      const cy = yAt(p.hp).toFixed(1);
      const isBoss = p.nodeType === 'boss';
      const fill = isBoss ? '#f4c76a' : '#e05d52';
      const r = isBoss ? 3.5 : 2.1;
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="#121620" stroke-width="0.9"><title>第${p.act || 1}幕 F${p.floor}: ${p.hp}/${p.maxHp} HP</title></circle>`;
    })
    .join('');

  const last = pts[pts.length - 1];
  return `
    <svg class="telemetry-svg hp-curve-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="逐层生命值变化曲线">
      <defs>
        <linearGradient id="hpAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#e05d52" stop-opacity="0.34" />
          <stop offset="100%" stop-color="#e05d52" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="rgba(229,184,105,0.28)" stroke-width="1" />
      <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="rgba(229,184,105,0.28)" stroke-width="1" />
      <text x="4" y="${padT + 6}" fill="rgba(224,212,186,0.68)" font-size="9">${maxVal}</text>
      <text x="8" y="${padT + plotH}" fill="rgba(224,212,186,0.52)" font-size="9">0</text>
      <text x="${padL}" y="${h - 5}" fill="rgba(224,212,186,0.62)" font-size="9">F${pts[0].floor || 1}</text>
      <text x="${w - padR - 22}" y="${h - 5}" fill="rgba(224,212,186,0.62)" font-size="9">F${last.floor || pts.length}</text>
      <polygon points="${areaPoints}" fill="url(#hpAreaGrad)" />
      <polyline points="${maxLine}" fill="none" stroke="rgba(229,184,105,0.42)" stroke-width="1.2" stroke-dasharray="3 3" />
      <polyline points="${hpLine}" fill="none" stroke="#e4685d" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      ${dots}
    </svg>
  `;
}

const DAMAGE_SOURCE_META = [
  { key: 'attack', label: '攻击卡牌', color: '#e26256' },
  { key: 'poison', label: '剧毒 / 持续', color: '#54c98b' },
  { key: 'orb', label: '充能球 / 技能', color: '#5cb5f0' },
  { key: 'other', label: '遗物 / 反伤', color: '#e5b869' },
];

export function renderDamageSourcePieSvg(damageBySource = {}) {
  const entries = DAMAGE_SOURCE_META.map((m) => ({
    ...m,
    value: Math.max(0, Math.round(Number(damageBySource?.[m.key] || 0))),
  })).filter((e) => e.value > 0);

  const total = entries.reduce((sum, e) => sum + e.value, 0);
  if (total <= 0) {
    return `<div class="chart-empty">暂无伤害来源统计</div>`;
  }

  const r = 36;
  const cx = 48;
  const cy = 48;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  const slices = entries
    .map((e) => {
      const frac = e.value / total;
      const dash = frac * circumference;
      const seg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${e.color}" stroke-width="14" stroke-dasharray="${dash.toFixed(2)} ${(circumference - dash).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})" />`;
      offset += dash;
      return seg;
    })
    .join('');

  const legend = entries
    .map((e) => {
      const pct = Math.round((e.value / total) * 100);
      return `
        <div class="pie-legend-row">
          <span class="pie-legend-dot" style="background:${e.color};"></span>
          <span class="pie-legend-label">${escapeHtml(e.label)}</span>
          <span class="pie-legend-val">${e.value.toLocaleString()} (${pct}%)</span>
        </div>
      `;
    })
    .join('');

  return `
    <div class="damage-pie-wrap">
      <svg class="telemetry-svg damage-pie-svg" viewBox="0 0 96 96" role="img" aria-label="伤害来源构成饼图">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="14" />
        ${slices}
        <text x="${cx}" y="${cy - 2}" text-anchor="middle" fill="#f3e2be" font-size="11" font-weight="700">${total.toLocaleString()}</text>
        <text x="${cx}" y="${cy + 10}" text-anchor="middle" fill="rgba(224,212,186,0.68)" font-size="7.5">总伤害</text>
      </svg>
      <div class="pie-legend-list">${legend}</div>
    </div>
  `;
}

export function renderTopCardsBarSvg(cardPlayCounts = {}) {
  const rows = Object.entries(cardPlayCounts || {})
    .map(([cardId, count]) => ({
      cardId,
      name: CARD_LIBRARY[cardId]?.name || cardId,
      count: Math.max(0, Math.round(Number(count) || 0)),
    }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  if (rows.length === 0) {
    return `<div class="chart-empty">暂无出牌频次记录</div>`;
  }

  const maxCount = Math.max(1, rows[0].count);
  return `
    <div class="top-cards-bar-list">
      ${rows
        .map((r) => {
          const pct = Math.max(8, Math.round((r.count / maxCount) * 100));
          return `
            <div class="top-card-bar-row">
              <span class="top-card-bar-name">${escapeHtml(r.name)}</span>
              <div class="top-card-bar-track"><div class="top-card-bar-fill" style="width:${pct}%"></div></div>
              <span class="top-card-bar-count">${r.count} 次</span>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

export function renderRunTelemetryPanelHtml(telemetry) {
  if (!telemetry) return '';
  return `
    <section class="run-telemetry-panel" id="run-telemetry-panel" aria-label="对局统计可视化">
      <div class="telemetry-card">
        <div class="telemetry-card-title">逐层生命曲线</div>
        ${renderHpCurveSvg(telemetry.floorSnapshots)}
      </div>
      <div class="telemetry-card">
        <div class="telemetry-card-title">伤害来源构成</div>
        ${renderDamageSourcePieSvg(telemetry.damageBySource)}
      </div>
      <div class="telemetry-card telemetry-card-wide">
        <div class="telemetry-card-title">最常打出卡牌排行</div>
        ${renderTopCardsBarSvg(telemetry.cardPlayCounts)}
      </div>
    </section>
  `;
}

const CLASS_ASCENSION_COLORS = {
  ironclad: '#e05d52',
  silent: '#54c98b',
  watcher: '#b37df2',
  defect: '#5cb5f0',
  hermit: '#e5b869',
  regent: '#f09a4e',
  necrobinder: '#4fd1a5',
};

/**
 * Pure-SVG per-class Ascension progress & win-rate summary strip for Hall of Records.
 */
export function renderClassAscensionTelemetrySvg(classRows = [], maxAscension = 10) {
  const rows = Array.isArray(classRows)
    ? classRows.filter((r) => r && (r.characterId || r.name))
    : [];
  if (rows.length === 0) {
    return `<div class="chart-empty" id="class-ascension-chart-empty">暂无分职业进阶统计数据</div>`;
  }

  const safeMaxAsc = Math.max(1, Math.floor(Number(maxAscension) || 10));
  const w = 480;
  const headerH = 22;
  const rowH = 28;
  const padB = 8;
  const h = headerH + rows.length * rowH + padB;

  const ascBarX = 96;
  const ascBarW = 152;
  const ascLblX = ascBarX + ascBarW + 6;
  const wrBarX = 312;
  const wrBarW = 86;
  const wrLblX = wrBarX + wrBarW + 6;

  const hasActivity = rows.some(
    (r) => (Number(r.runsPlayed) || 0) > 0 || (Number(r.maxAscensionUnlocked) || 0) > 0
  );

  const rowNodes = rows
    .map((r, idx) => {
      const yTop = headerH + idx * rowH;
      const cy = yTop + rowH / 2;
      const cid = String(r.characterId || 'ironclad').toLowerCase();
      const name = String(r.name || cid);
      const color = r.accentColor || CLASS_ASCENSION_COLORS[cid] || '#e5b869';
      const asc = Math.max(0, Math.min(safeMaxAsc, Math.floor(Number(r.maxAscensionUnlocked) || 0)));
      const runs = Math.max(0, Math.floor(Number(r.runsPlayed) || 0));
      const wins = Math.max(0, Math.min(runs, Math.floor(Number(r.victories) || 0)));
      const winRate = runs > 0 ? Math.round((wins / runs) * 100) : 0;
      const bestFloor = Math.max(0, Math.floor(Number(r.bestFloor) || 0));
      const bestScore = Math.max(0, Math.floor(Number(r.bestScore) || 0));

      const ascFillW = asc > 0 ? Math.max(4, (asc / safeMaxAsc) * ascBarW) : 0;
      const wrFillW = winRate > 0 ? Math.max(4, (winRate / 100) * wrBarW) : 0;
      const wrColor = winRate >= 50 ? '#54c98b' : winRate >= 25 ? '#e5b869' : '#e05d52';
      const tipText = `${name}：最高进阶 A${asc}/A${safeMaxAsc} · 胜率 ${winRate}% (${wins}/${runs}) · 最高层 F${bestFloor} · 最高分 ${bestScore}`;

      return `
        <g class="class-asc-row" data-character-id="${escapeHtml(cid)}">
          <title>${escapeHtml(tipText)}</title>
          <circle cx="12" cy="${cy}" r="3.6" fill="${escapeHtml(color)}" />
          <text x="21" y="${cy + 3.5}" fill="#f3e2be" font-size="10.5" font-weight="600">${escapeHtml(name)}</text>
          <rect x="${ascBarX}" y="${cy - 5}" width="${ascBarW}" height="10" rx="4" fill="rgba(255,255,255,0.08)" />
          ${ascFillW > 0 ? `<rect x="${ascBarX}" y="${cy - 5}" width="${ascFillW.toFixed(1)}" height="10" rx="4" fill="${escapeHtml(color)}" />` : ''}
          <text x="${ascLblX}" y="${cy + 3.5}" fill="rgba(243,226,190,0.86)" font-size="9.5" font-family="monospace">A${asc}/A${safeMaxAsc}</text>
          <rect x="${wrBarX}" y="${cy - 5}" width="${wrBarW}" height="10" rx="4" fill="rgba(255,255,255,0.08)" />
          ${wrFillW > 0 ? `<rect x="${wrBarX}" y="${cy - 5}" width="${wrFillW.toFixed(1)}" height="10" rx="4" fill="${wrColor}" />` : ''}
          <text x="${wrLblX}" y="${cy + 3.5}" fill="rgba(224,212,186,0.78)" font-size="9.2" font-family="monospace">${runs > 0 ? `${winRate}% (${wins}/${runs})` : '— (0/0)'}</text>
        </g>
      `;
    })
    .join('');

  return `
    <svg class="telemetry-svg class-ascension-svg" id="meta-class-ascension-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="分职业进阶与胜率可视化统计条" data-has-activity="${hasActivity ? 'true' : 'false'}" style="width:100%;height:auto;display:block;">
      <text x="8" y="13" fill="rgba(224,212,186,0.68)" font-size="9.2">职业</text>
      <text x="${ascBarX}" y="13" fill="rgba(224,212,186,0.68)" font-size="9.2">进阶进度 (A0–A${safeMaxAsc})</text>
      <text x="${wrBarX}" y="13" fill="rgba(224,212,186,0.68)" font-size="9.2">胜率 (胜/场)</text>
      <line x1="8" y1="18" x2="${w - 8}" y2="18" stroke="rgba(229,184,105,0.22)" stroke-width="1" />
      ${rowNodes}
    </svg>
  `;
}
