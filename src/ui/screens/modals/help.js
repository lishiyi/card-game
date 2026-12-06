import { getGlossaryEntries, TUTORIAL_STEPS } from '../../glossary.js';
import { escapeHtml } from '../../helpers.js';
import { getStatusSvg } from '../../status_art.js';

export function renderGlossaryItemsHtml(ui) {
  const entries = getGlossaryEntries();
  const cat = ui.glossaryCategory || 'all';
  const q = (ui.glossaryQuery || '').trim().toLowerCase();

  const filtered = entries.filter((item) => {
    if (cat !== 'all' && item.category !== cat) return false;
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.tag.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q)
    );
  });

  if (filtered.length === 0) {
    return '<p class="stage-subtitle">没有匹配的关键词或状态，请尝试其他搜索词。</p>';
  }

  return filtered
    .map((item) => {
      const toneCls =
        item.category === 'buffs'
          ? 'tone-buff'
          : item.category === 'debuffs'
            ? 'tone-debuff'
            : 'tone-mechanic';
      const iconHtml = item.statusKey
        ? `<span class="glossary-status-icon" aria-hidden="true">${getStatusSvg(item.statusKey, {
            polarity: item.polarity,
            scope: 'gloss',
          })}</span>`
        : '';
      return `
        <article class="glossary-card ${toneCls}">
          <div class="glossary-card-head">
            <strong class="glossary-card-title">${iconHtml}<span>${escapeHtml(item.name)}</span></strong>
            <span class="glossary-card-tag">${escapeHtml(item.tag)}</span>
          </div>
          <p class="glossary-card-desc">${escapeHtml(item.description)}</p>
        </article>
      `;
    })
    .join('');
}

export function renderHelpModal({ ui }) {
  const activeTab = ui.helpTab || 'glossary';
  const activeCat = ui.glossaryCategory || 'all';

  let contentHtml = '';
  if (activeTab === 'tutorial') {
    const stepsHtml = TUTORIAL_STEPS.map(
      (s) => `
        <div class="tutorial-step-card">
          <span class="tutorial-step-badge">${escapeHtml(s.badge)}</span>
          <h3 class="tutorial-step-title">${escapeHtml(s.title)}</h3>
          <p class="tutorial-step-body">${escapeHtml(s.body)}</p>
        </div>
      `
    ).join('');

    contentHtml = `
      <div class="tutorial-grid">
        ${stepsHtml}
      </div>
      <div class="summary-stats tutorial-map-guide" id="tutorial-map-guide" style="margin-top:16px;flex-direction:column;gap:8px;">
        <strong style="color:var(--accent-brass);">🗺️ 尖塔地图攀登与图例说明</strong>
        <div class="map-legend-strip tutorial-map-legend" aria-label="路线颜色图例">
          <span class="map-legend-item"><i class="legend-swatch swatch-active"></i>当前可选路线</span>
          <span class="map-legend-item"><i class="legend-swatch swatch-traveled"></i>已攀登足迹</span>
          <span class="map-legend-item"><i class="legend-swatch swatch-reachable"></i>后续可达分支</span>
        </div>
        <span>• <strong>攀登节奏</strong>：地图<strong>自下而上</strong>沿连线攀登；第 1–5 层无精英稳步发育，第 9 层必遇远古宝箱，第 16 层迎战本幕首领；集齐红/绿/蓝三把钥匙击败第三幕首领后开启第四幕 4 层终局直道。</span>
        <span>• <strong>交互与详情</strong>：点击或悬停任意房间可高亮其直接相连路径；点选地图顶部图例可高亮全图同类房间；点击图例栏右侧 <strong>?</strong> 图标可随时查看当前幕数、本幕首领与上次营地记录。</span>
      </div>
      <div class="summary-stats" style="margin-top:12px;flex-direction:column;gap:6px;">
        <strong style="color:var(--accent-brass);">伤害与格挡速算公式（悬停敌人时手牌自动实时预览！）</strong>
        <span>• 攻击最终伤害 = 向下取整( (基础伤害 + 力量) × [自身虚弱 0.75] × [目标易伤 1.5，有纸蛙为 1.75] )</span>
        <span>• 技能最终格挡 = 向下取整( (基础格挡 + 敏捷) × [自身脆弱 0.75] )</span>
        <span>• 快捷键与触控：战斗中按 <strong>1–9</strong> 出牌、<strong>E</strong> 结束回合、<strong>D</strong> 查看牌组、<strong>M</strong> 查看地图、<strong>Esc</strong> 取消选中；手机端可<strong>左右滑选手牌、上滑直接拖出牌</strong>，或在设置中开启二段点击确认防误触！</span>
      </div>
    `;
  } else {
    const categories = [
      { id: 'all', label: '全部词条' },
      { id: 'mechanics', label: '核心机制' },
      { id: 'buffs', label: '正面状态' },
      { id: 'debuffs', label: '负面状态' },
    ];
    const catBtns = categories
      .map(
        (c) => `
          <button
            type="button"
            class="btn-stone btn-compact ${activeCat === c.id ? 'btn-active-choice' : ''}"
            data-action="set-glossary-cat"
            data-category="${escapeHtml(c.id)}"
          >${escapeHtml(c.label)}</button>
        `
      )
      .join('');

    contentHtml = `
      <div class="glossary-toolbar">
        <input
          type="search"
          id="input-glossary-search"
          class="spire-input"
          placeholder="搜索关键词（例如：力量、易伤、消耗、无色、每日、残虐天性...）"
          value="${escapeHtml(ui.glossaryQuery || '')}"
          aria-label="搜索关键词词典"
        />
        <div class="segmented-group">${catBtns}</div>
      </div>
      <div class="glossary-grid" id="glossary-results-container">
        ${renderGlossaryItemsHtml(ui)}
      </div>
    `;
  }

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet" id="help-glossary-modal">
        <div class="modal-header">
          <div>
            <h2 id="modal-title" class="stage-heading">尖塔百科 · 关键词词典与新手引导</h2>
            <p class="stage-subtitle">随时查阅所有卡牌词条、增益/减益状态结算规则与三步上手攻略。</p>
          </div>
          <button type="button" id="btn-close-modal" class="btn-stone" data-action="close-modal">关闭 (Esc)</button>
        </div>

        <div class="modal-body">
          <div class="help-tab-bar" role="tablist">
            <button
              type="button"
              id="tab-help-glossary"
              class="btn-stone ${activeTab === 'glossary' ? 'btn-active-choice' : ''}"
              data-action="switch-help-tab"
              data-help-tab="glossary"
            >
              关键词与状态词典
            </button>
            <button
              type="button"
              id="tab-help-tutorial"
              class="btn-stone ${activeTab === 'tutorial' ? 'btn-active-choice' : ''}"
              data-action="switch-help-tab"
              data-help-tab="tutorial"
            >
              三步新手引导
            </button>
          </div>

          ${contentHtml}
        </div>
      </div>
    </div>
  `;
}
