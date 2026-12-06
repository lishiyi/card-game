import { CHARACTER_LIBRARY, EXPANSION_CHARACTER_IDS, getCharacterDef } from '../../../data/characters.js';
import { formatSeedCode } from '../../../engine/rng.js';
import { BGM_TRACK_CATEGORIES, BGM_TRACK_LABELS, BGM_TRACK_ORDER } from '../../audio_manifest.js';
import { escapeHtml } from '../../helpers.js';
import { getUiIconSvg } from '../../icons.js';
import { ANIM_SPEED_OPTIONS, ART_STYLE_OPTIONS, AUDIO_MODE_OPTIONS } from '../../settings.js';

export function renderSettingsModal({ settings, ui, state }) {
  const speedButtonsHtml = ANIM_SPEED_OPTIONS.map((opt) => {
    const active = settings.animSpeed === opt.id;
    return `
      <button
        type="button"
        id="btn-anim-speed-${escapeHtml(opt.id)}"
        class="btn-stone ${active ? 'btn-active-choice' : ''}"
        data-action="set-anim-speed"
        data-speed="${escapeHtml(opt.id)}"
      >
        ${escapeHtml(opt.label)}
      </button>
    `;
  }).join('');

  const curArtStyle = settings.artStyle === 'vector' ? 'vector' : 'illustrated';
  const artStyleButtonsHtml = ART_STYLE_OPTIONS.map((opt) => {
    const active = curArtStyle === opt.id;
    return `
      <button
        type="button"
        id="btn-art-style-${escapeHtml(opt.id)}"
        class="btn-stone ${active ? 'btn-active-choice' : ''}"
        data-action="set-art-style"
        data-art-style="${escapeHtml(opt.id)}"
        aria-pressed="${active ? 'true' : 'false'}"
      >
        ${escapeHtml(opt.label)}
      </button>
    `;
  }).join('');

  const curAudioMode = settings.audioMode === 'synth' ? 'synth' : 'enhanced';
  const audioModeButtonsHtml = AUDIO_MODE_OPTIONS.map((opt) => {
    const active = curAudioMode === opt.id;
    return `
      <button
        type="button"
        id="btn-audio-mode-${escapeHtml(opt.id)}"
        class="btn-stone ${active ? 'btn-active-choice' : ''}"
        data-action="set-audio-mode"
        data-audio-mode="${escapeHtml(opt.id)}"
        aria-pressed="${active ? 'true' : 'false'}"
      >
        ${escapeHtml(opt.label)}
      </button>
    `;
  }).join('');

  const backupFeedback = ui?.backupFeedback || '';
  const backupTone = ui?.backupFeedbackTone === 'warn' ? 'warn' : 'ok';
  const backupText = ui?.backupJsonDraft || '';

  let activeRunSeedRowHtml = '';
  if (state && !ui?.showCharacterSelect) {
    const seedCode = formatSeedCode(state.seed);
    const asc = state.ascension ?? 0;
    const charId = state.characterId || 'ironclad';
    const charName = state.player?.name || getCharacterDef(charId).name;
    const daily = state.dailyChallenge || null;
    activeRunSeedRowHtml = `
            <div class="settings-row">
              <div>
                <div class="settings-label">🌱 当前本局种子：<span id="settings-run-seed-code" style="font-family:var(--font-mono);color:var(--accent-brass);">${escapeHtml(seedCode)}</span></div>
                <div class="settings-desc">${
                  daily
                    ? `今日每日挑战（${escapeHtml(daily.dateKey)} · ${escapeHtml(charName)} · 进阶 ${escapeHtml(asc)}），一键复制直连挑战链接。`
                    : `角色【${escapeHtml(charName)}】· 进阶 ${escapeHtml(asc)}，一键复制完整好友同图挑战链接。`
                }</div>
              </div>
              <button
                type="button"
                id="btn-settings-copy-seed"
                class="btn-stone btn-toggle"
                data-action="copy-seed"
                data-seed-code="${escapeHtml(seedCode)}"
                data-ascension="${escapeHtml(asc)}"
                data-character-id="${escapeHtml(charId)}"
                data-daily-date="${escapeHtml(daily?.dateKey || '')}"
              >
                📋 复制挑战链接
              </button>
            </div>
    `;
  }

  const activeTab = ['audio', 'display', 'gameplay', 'data'].includes(ui?.settingsTab)
    ? ui.settingsTab
    : 'audio';
  const showSection = (id) => activeTab === id;

  const settingsTabs = [
    { id: 'audio', label: '音频' },
    { id: 'display', label: '画面' },
    { id: 'gameplay', label: '玩法' },
    { id: 'data', label: '存档' },
  ];

  const settingsTabsHtml = settingsTabs
    .map((tab) => {
      const isActive = activeTab === tab.id;
      return `
        <button
          type="button"
          id="btn-settings-tab-${escapeHtml(tab.id)}"
          class="filter-chip settings-tab-btn ${isActive ? 'active' : ''}"
          role="tab"
          aria-selected="${isActive ? 'true' : 'false'}"
          data-action="set-settings-tab"
          data-settings-tab="${escapeHtml(tab.id)}"
        >${escapeHtml(tab.label)}</button>
      `;
    })
    .join('');

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet modal-medium-sheet" id="settings-modal">
        <div class="modal-header">
          <h2 id="modal-title" class="stage-heading heading-with-icon">${getUiIconSvg('gear', { size: 22 })}<span>游戏设置</span></h2>
          <button type="button" id="btn-close-modal" class="btn-stone" data-action="close-modal">关闭 (Esc)</button>
        </div>

        <div class="settings-tab-bar" id="settings-category-tabs" role="tablist" aria-label="设置分类">
          ${settingsTabsHtml}
        </div>

        <div class="modal-body">
          <div class="settings-list">
            <section class="settings-section" data-settings-section="audio"${showSection('audio') ? '' : ' hidden'}>
              <header class="settings-section-head">
                <h3 class="settings-section-title">${getUiIconSvg('music', { size: 15 })}<span>音频与配乐</span></h3>
                <span class="settings-section-badge">5 项</span>
              </header>
              <div class="settings-section-items">
                <div class="settings-row">
                  <div>
                    <div class="settings-label">战斗与界面音效</div>
                    <div class="settings-desc">启用零外部依赖 Web Audio 实时合成音效（斩击、叠盾、破盾、铁砧锻造等）。</div>
                  </div>
                  <div class="settings-row-actions">
                    <button
                      type="button"
                      id="btn-toggle-sound"
                      class="${settings.soundEnabled ? 'btn-brass' : 'btn-stone'} btn-toggle"
                      data-action="toggle-sound"
                      aria-pressed="${settings.soundEnabled ? 'true' : 'false'}"
                    >
                      ${settings.soundEnabled ? '音效：已开启' : '音效：已静音'}
                    </button>
                    <button type="button" id="btn-test-sound" class="btn-stone btn-toggle" data-action="test-sound" ${settings.soundEnabled ? '' : 'disabled'}>
                      试听
                    </button>
                  </div>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">音效音量大小：<span id="settings-volume-label">${escapeHtml(settings.volume)}%</span></div>
                    <div class="settings-desc">拖动滑块实时调节合成音效响度。</div>
                  </div>
                  <div class="settings-slider-wrap">
                    <input
                      type="range"
                      id="input-sound-volume"
                      min="0"
                      max="100"
                      step="5"
                      value="${escapeHtml(settings.volume)}"
                      aria-label="音效音量百分比"
                    />
                  </div>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label label-with-icon">${getUiIconSvg('music', { size: 15 })}<span>背景氛围音乐（BGM）</span></div>
                    <div class="settings-desc">自适应暗黑奇幻氛围配乐（随幕数、精英/首领战、篝火与商店平滑转场，切后台自动静音）。</div>
                  </div>
                  <button
                    type="button"
                    id="btn-toggle-music"
                    class="${settings.musicEnabled !== false ? 'btn-brass' : 'btn-stone'} btn-toggle"
                    data-action="toggle-music"
                    aria-pressed="${settings.musicEnabled !== false ? 'true' : 'false'}"
                  >
                    ${settings.musicEnabled !== false ? '音乐：已开启' : '音乐：已关闭'}
                  </button>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">背景音乐音量：<span id="settings-music-volume-label">${escapeHtml(settings.musicVolume ?? 32)}%</span></div>
                    <div class="settings-desc">柔和低频混音不遮挡战斗音效，可随时独立微调。</div>
                  </div>
                  <div class="settings-slider-wrap">
                    <input
                      type="range"
                      id="input-music-volume"
                      min="0"
                      max="100"
                      step="5"
                      value="${escapeHtml(settings.musicVolume ?? 32)}"
                      aria-label="背景音乐音量百分比"
                      ${settings.musicEnabled === false ? 'disabled' : ''}
                    />
                  </div>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">音效与配乐引擎</div>
                    <div class="settings-desc">「管弦实录」启用 11 首交响循环配乐与 38 条拟音采样（离线未缓存或加载瞬间自动无缝回退合成）；「经典合成」切换回纯 Web Audio 零素材合成音色。</div>
                  </div>
                  <div class="segmented-group">
                    ${audioModeButtonsHtml}
                  </div>
                </div>

                ${(() => {
                  const catVols = {
                    map: settings.musicCategoryVolumes?.map ?? 100,
                    combat: settings.musicCategoryVolumes?.combat ?? 100,
                    boss: settings.musicCategoryVolumes?.boss ?? 100,
                  };
                  const activePreviewId = ui.jukeboxTrackId || null;
                  const disabledAttr = settings.musicEnabled === false ? 'disabled' : '';
                  const trackButtonsHtml = BGM_TRACK_ORDER.map((trackId) => {
                    const isPlaying = activePreviewId === trackId;
                    const label = BGM_TRACK_LABELS[trackId] || trackId;
                    const cat = BGM_TRACK_CATEGORIES[trackId] || '原声';
                    return `
                      <button
                        type="button"
                        class="music-room-track-btn${isPlaying ? ' is-playing' : ''}"
                        data-action="preview-music-track"
                        data-track-id="${escapeHtml(trackId)}"
                        aria-pressed="${isPlaying ? 'true' : 'false'}"
                      >
                        <span class="music-room-play-icon" aria-hidden="true">${isPlaying ? '■' : '▶'}</span>
                        <span class="music-room-track-meta">
                          <span class="music-room-track-name">${escapeHtml(label)}</span>
                          <span class="music-room-track-cat">${escapeHtml(cat)}</span>
                        </span>
                      </button>
                    `;
                  }).join('');
                  return `
                    <div class="settings-row" style="display:block;">
                      <div class="settings-label">分场景配乐平衡</div>
                      <div class="settings-desc">在总音乐音量基础上，分别微调地图探索、常规战斗与首领战配乐比例。</div>
                      <div class="music-room-mixer" id="settings-music-mixer">
                        <label class="music-mixer-channel">
                          <div class="music-mixer-head"><strong>地图 / 休整</strong><span id="settings-music-vol-map-label">${escapeHtml(catVols.map)}%</span></div>
                          <input type="range" id="input-music-vol-map" data-music-category="map" min="0" max="100" step="5" value="${escapeHtml(catVols.map)}" aria-label="地图配乐音量比例" ${disabledAttr} />
                        </label>
                        <label class="music-mixer-channel">
                          <div class="music-mixer-head"><strong>常规 / 精英战</strong><span id="settings-music-vol-combat-label">${escapeHtml(catVols.combat)}%</span></div>
                          <input type="range" id="input-music-vol-combat" data-music-category="combat" min="0" max="100" step="5" value="${escapeHtml(catVols.combat)}" aria-label="战斗配乐音量比例" ${disabledAttr} />
                        </label>
                        <label class="music-mixer-channel">
                          <div class="music-mixer-head"><strong>首领 / 心脏战</strong><span id="settings-music-vol-boss-label">${escapeHtml(catVols.boss)}%</span></div>
                          <input type="range" id="input-music-vol-boss" data-music-category="boss" min="0" max="100" step="5" value="${escapeHtml(catVols.boss)}" aria-label="首领配乐音量比例" ${disabledAttr} />
                        </label>
                      </div>
                    </div>

                    <div class="music-room-box" id="settings-music-room">
                      <div class="music-room-header">
                        <div>
                          <div class="settings-label">♪ 尖塔音乐室（11 首交响原声试听）</div>
                          <div class="settings-desc">${activePreviewId ? `正在试听：${escapeHtml(BGM_TRACK_LABELS[activePreviewId] || activePreviewId)}` : '点击任意曲目即可全频段试听，关闭设置自动恢复当前场景配乐。'}</div>
                        </div>
                        ${activePreviewId ? `<button type="button" id="btn-stop-music-preview" class="btn-stone" data-action="stop-music-preview">停止试听</button>` : ''}
                      </div>
                      <div class="music-room-grid">
                        ${trackButtonsHtml}
                      </div>
                    </div>
                  `;
                })()}
              </div>
            </section>

            <section class="settings-section" data-settings-section="display"${showSection('display') ? '' : ' hidden'}>
              <header class="settings-section-head">
                <h3 class="settings-section-title">${getUiIconSvg('lantern', { size: 15 })}<span>画面与演出</span></h3>
                <span class="settings-section-badge">4 项</span>
              </header>
              <div class="settings-section-items">
                <div class="settings-row">
                  <div>
                    <div class="settings-label">画面风格</div>
                    <div class="settings-desc">「简化手绘」启用手绘 WebP 立绘、卡图、场景与战斗粒子（未覆写或离线未缓存时自动回退矢量）；「经典矢量」切换回纯 SVG 轻量化画面。</div>
                  </div>
                  <div class="segmented-group">
                    ${artStyleButtonsHtml}
                  </div>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">动画速度</div>
                    <div class="settings-desc">调节出牌飞行、受击震动、发牌与护盾击碎动画节奏。</div>
                  </div>
                  <div class="segmented-group">
                    ${speedButtonsHtml}
                  </div>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">伤害与格挡飘字</div>
                    <div class="settings-desc">受击扣血、治疗回血、获得护盾与破盾时在角色上方弹出动态数字。</div>
                  </div>
                  <button
                    type="button"
                    id="btn-toggle-damage-numbers"
                    class="${settings.showDamageNumbers ? 'btn-brass' : 'btn-stone'} btn-toggle"
                    data-action="toggle-damage-numbers"
                    aria-pressed="${settings.showDamageNumbers ? 'true' : 'false'}"
                  >
                    ${settings.showDamageNumbers ? '飘字：显示' : '飘字：隐藏'}
                  </button>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">回合切换提示条</div>
                    <div class="settings-desc">新回合开始时在舞台边缘短暂展示精简的回合与抽弃牌浮条（不遮挡角色与意图，可按需彻底隐藏）。</div>
                  </div>
                  <button
                    type="button"
                    id="btn-toggle-turn-banner"
                    class="${settings.showTurnBanner !== false ? 'btn-brass' : 'btn-stone'} btn-toggle"
                    data-action="toggle-turn-banner"
                    aria-pressed="${settings.showTurnBanner !== false ? 'true' : 'false'}"
                  >
                    ${settings.showTurnBanner !== false ? '回合提示：已开启' : '回合提示：已隐藏'}
                  </button>
                </div>
              </div>
            </section>

            <section class="settings-section" data-settings-section="gameplay"${showSection('gameplay') ? '' : ' hidden'}>
              <header class="settings-section-head">
                <h3 class="settings-section-title">${getUiIconSvg('swords', { size: 15 })}<span>操作与玩法</span></h3>
                <span class="settings-section-badge">5 项</span>
              </header>
              <div class="settings-section-items">
                <div class="settings-row">
                  <div>
                    <div class="settings-label">二段点击确认出牌（防误触）</div>
                    <div class="settings-desc">开启后，点击手牌先高亮并预览斩杀/破盾与联动提示，再次点击该牌（或直接上滑拖出）才真正打出；非常适合手机端防误触。</div>
                  </div>
                  <button
                    type="button"
                    id="btn-toggle-mobile-tap-confirm"
                    class="${settings.mobileTapConfirm ? 'btn-brass' : 'btn-stone'} btn-toggle"
                    data-action="toggle-mobile-tap-confirm"
                    aria-pressed="${settings.mobileTapConfirm ? 'true' : 'false'}"
                  >
                    ${settings.mobileTapConfirm ? '二段确认：已开启' : '二段确认：已关闭'}
                  </button>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">手机端手牌排布</div>
                    <div class="settings-desc">「扇形堆叠」按手牌张数自适应轻度重叠，单屏可看 5–7 张牌，轻点或单指横滑可弹出完整卡面预览；「平铺横滑」保持无遮挡逐张平铺。</div>
                  </div>
                  <button
                    type="button"
                    id="btn-toggle-mobile-hand-layout"
                    class="${settings.mobileHandLayout !== 'spread' ? 'btn-brass' : 'btn-stone'} btn-toggle"
                    data-action="toggle-mobile-hand-layout"
                    aria-pressed="${settings.mobileHandLayout !== 'spread' ? 'true' : 'false'}"
                  >
                    ${settings.mobileHandLayout !== 'spread' ? '手牌排布：扇形堆叠' : '手牌排布：平铺横滑'}
                  </button>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">✨ 拓展角色（Mod 与续作英雄）</div>
                    <div class="settings-desc">${
                      EXPANSION_CHARACTER_IDS.length > 0
                        ? `开启后在选角、图鉴与生涯中解锁社区 Mod 与续作拓展英雄（当前含 ${EXPANSION_CHARACTER_IDS.map((id) => `【${CHARACTER_LIBRARY[id]?.name || id}】`).join('、')}）；关闭后回归原版四职业纯净体验，已保存进度与战绩不会丢失。`
                        : '开启后将在选角、图鉴与生涯中解锁拓展英雄；关闭后保持原版四职业纯净体验，已有进度与战绩不会丢失。'
                    }</div>
                  </div>
                  <button
                    type="button"
                    id="btn-toggle-expansion-characters"
                    class="${settings.enableExpansionCharacters ? 'btn-brass' : 'btn-stone'} btn-toggle"
                    data-action="toggle-expansion-characters"
                    aria-pressed="${settings.enableExpansionCharacters ? 'true' : 'false'}"
                  >
                    ${settings.enableExpansionCharacters ? '拓展角色：已开启' : '拓展角色：未开启'}
                  </button>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">新机制首次战斗提示</div>
                    <div class="settings-desc">首次遇到观者姿态、充能球、真言、剧毒/小刀、消耗或状态/诅咒牌时弹出简短浮动指引（不遮挡出牌）。</div>
                  </div>
                  <button
                    type="button"
                    id="btn-toggle-mechanic-tips"
                    class="${settings.showMechanicTips !== false ? 'btn-brass' : 'btn-stone'} btn-toggle"
                    data-action="toggle-mechanic-tips"
                    aria-pressed="${settings.showMechanicTips !== false ? 'true' : 'false'}"
                  >
                    ${settings.showMechanicTips !== false ? '机制提示：已开启' : '机制提示：已关闭'}
                  </button>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">新手引导与机制提示重置</div>
                    <div class="settings-desc">恢复第 1 层地图新手提示条，并重置所有首次机制浮动提示。</div>
                  </div>
                  <button type="button" id="btn-reset-tutorial" class="btn-stone btn-toggle" data-action="reset-tutorial">
                    重新开启新手提示
                  </button>
                </div>
              </div>
            </section>

            <section class="settings-section" data-settings-section="data"${showSection('data') ? '' : ' hidden'}>
              <header class="settings-section-head">
                <h3 class="settings-section-title">${getUiIconSvg('key', { size: 15 })}<span>对局与存档</span></h3>
                <span class="settings-section-badge">${activeRunSeedRowHtml ? '2 项' : '1 项'}</span>
              </header>
              <div class="settings-section-items">
                ${activeRunSeedRowHtml}
                <div class="settings-backup-box" id="settings-backup-box">
                  <div class="settings-backup-head">
                    <div>
                      <div class="settings-label">💾 存档备份与迁移（导出 / 导入）</div>
                      <div class="settings-desc">包含进阶解锁、生涯战绩、图鉴进度、设置偏好与当前进行中的对局；导入前自动执行格式与字段完整性校验。</div>
                    </div>
                  </div>
                  <div class="settings-backup-actions">
                    <button type="button" id="btn-export-save-file" class="btn-brass btn-compact" data-action="export-save-file">
                      💾 下载存档 (.json)
                    </button>
                    <button type="button" id="btn-copy-save-json" class="btn-stone btn-compact" data-action="copy-save-json">
                      📋 复制存档 JSON
                    </button>
                    <button type="button" id="btn-trigger-import-file" class="btn-stone btn-compact" data-action="trigger-import-save-file">
                      📂 选择文件导入
                    </button>
                    <input
                      type="file"
                      id="input-import-save-file"
                      accept=".json,application/json"
                      style="display:none;"
                      aria-label="选择 JSON 存档文件"
                    />
                  </div>
                  <div class="settings-backup-paste">
                    <textarea
                      id="input-import-save-json"
                      class="spire-textarea"
                      rows="3"
                      placeholder="也可在此粘贴已导出的 JSON 存档文本，然后点击下方「校验并导入存档」……"
                      aria-label="粘贴存档 JSON 文本"
                    >${escapeHtml(backupText)}</textarea>
                    <button type="button" id="btn-import-save-json" class="btn-stone btn-compact" data-action="import-save-json">
                      📥 校验并导入存档
                    </button>
                  </div>
                  ${
                    backupFeedback
                      ? `<div id="settings-backup-feedback" class="settings-backup-feedback tone-${backupTone}" role="status">${escapeHtml(backupFeedback)}</div>`
                      : ''
                  }
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  `;
}
