import { canRemoveCard, canUpgradeCard, CARD_LIBRARY, getCardStats } from '../../../data/cards.js';
import { getCharacterDef, isExpansionCharacter } from '../../../data/characters.js';
import { getDailyChallengeSpec } from '../../../engine/daily.js';
import { formatRelicUpgradeSummary, getUnclaimedImportantRewards, getUpgradableDeckCards } from '../../../engine/game.js';
import { formatSeedCode } from '../../../engine/rng.js';
import { renderRelicArtMarkup } from '../../art_manifest.js';
import { escapeHtml, renderCardHtml, renderUpgradePreviewToggleHtml } from '../../helpers.js';
import { getUiIconSvg } from '../../icons.js';
import { getRelicSvg } from '../../lazy_art.js';
import { renderMapBoardHtml, renderMapTypeFilterBar } from '../map.js';

export function renderMapModal({ state, ui }) {
  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet modal-map-sheet" id="map-inspector-modal">
        <div class="modal-header map-modal-header">
          <h2 id="modal-title" class="stage-heading map-modal-title heading-with-icon">${getUiIconSvg('map', { size: 20 })}<span>尖塔地图</span></h2>
          <button type="button" id="btn-close-modal" class="btn-stone btn-compact" data-action="close-modal">关闭 (Esc / M)</button>
        </div>
        <div class="modal-body">
          ${renderMapTypeFilterBar(state, ui?.mapTypeFilter || null, {
            helpOpen: Boolean(ui?.mapHelpOpen),
            readonly: true,
          })}
          ${renderMapBoardHtml(state, { interactive: false, idPrefix: 'map-modal-node', compact: Boolean(ui?.mapCompact) })}
        </div>
      </div>
    </div>
  `;
}

export function renderScryChoiceModal({ state }) {
  const pending = state?.combat?.pendingCardChoice;
  if (!pending || pending.mode !== 'scry') return '';
  const candidates = Array.isArray(pending.candidates) ? pending.candidates : [];
  const selectedSet = new Set(pending.selectedIds || []);
  const discardCount = selectedSet.size;
  const keepCount = Math.max(0, candidates.length - discardCount);

  const cardsHtml = candidates
    .map((c, idx) =>
      renderCardHtml(c, {
        idPrefix: 'scry-card',
        action: 'toggle-scry-card',
        playable: true,
        scrySelectable: true,
        scryMarkedDiscard: selectedSet.has(c.instanceId),
        hotkey: idx < 9 ? idx + 1 : undefined,
        combatContext: {
          player: state.player,
          combat: state.combat,
        },
      })
    )
    .join('');

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="noop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet scry-modal-sheet" id="scry-choice-modal">
        <div class="modal-header scry-modal-header">
          <div class="scry-header-copy">
            <h2 id="modal-title" class="stage-heading">预见（Scry）· ${escapeHtml(pending.sourceName)}</h2>
            <p class="stage-subtitle">抽牌堆顶 ${escapeHtml(candidates.length)} 张牌（从左至右依次抽取）。点击标记弃置，未标记按原序保留。</p>
          </div>
          <button type="button" id="btn-confirm-scry" class="btn-brass scry-confirm-btn" data-action="confirm-scry-choice">
            确认预见（弃置 ${escapeHtml(discardCount)} · 保留 ${escapeHtml(keepCount)}）
          </button>
        </div>
        <div class="modal-body">
          <div class="card-showcase scry-showcase" id="scry-card-list">${cardsHtml}</div>
        </div>
      </div>
    </div>
  `;
}

export function renderDiscardPileChoiceModal({ state }) {
  const pending = state?.combat?.pendingCardChoice;
  const MODAL_CHOICE_MODES = new Set([
    'discard_to_draw',
    'retrieve_discard_retain',
    'retrieve_discard_to_hand',
    'retrieve_exhaust_to_hand',
    'pick_from_draw',
    'transform_draw_to',
    'omniscience',
    'cheat',
    'discover_card',
    'wish',
  ]);
  if (!pending || !MODAL_CHOICE_MODES.has(pending.mode)) {
    return '';
  }
  const candidates = Array.isArray(pending.candidates) ? pending.candidates : [];
  const selectedSet = new Set(pending.selectedIds || []);
  const isMeditate = pending.mode === 'retrieve_discard_retain';
  const isDrawPick = pending.mode === 'pick_from_draw';
  const isTransformDraw = pending.mode === 'transform_draw_to';
  const isDiscardToHand = pending.mode === 'retrieve_discard_to_hand';
  const isExhaustPick = pending.mode === 'retrieve_exhaust_to_hand';
  const isOmniscience = pending.mode === 'omniscience';
  const isCheat = pending.mode === 'cheat';
  const isDiscover = pending.mode === 'discover_card';
  const isWish = pending.mode === 'wish';
  const transformDrawTargetName = isTransformDraw
    ? `${CARD_LIBRARY[pending.targetCardId]?.name || '仆从俯冲'}${pending.upgraded ? '+' : ''}`
    : '';

  const heading = isMeditate
    ? `冥想 · 从弃牌堆取回并保留（${pending.sourceName}）`
    : isDrawPick
      ? `${pending.sourceName} · 从抽牌堆检索`
      : isTransformDraw
        ? `${pending.sourceName} · 转化抽牌堆卡牌`
        : isOmniscience
          ? `通晓万物 · 从抽牌堆连续打出 2 次`
          : isCheat
            ? `${pending.sourceName} · 抽牌堆顶免费打出${pending.forceDeadOn ? '（精准！）' : ''}`
            : isExhaustPick
              ? pending.tempZeroCostTurn
                ? `${pending.sourceName} · 从消耗堆取回（0 费）`
                : `发掘 · 从消耗堆取回（${pending.sourceName}）`
              : isDiscover
                ? `${pending.sourceName} · 3 选 1 加入手牌`
                : isWish
                  ? `许愿 · 请选择一项愿望`
                  : isDiscardToHand
                    ? `全息取回 · 从弃牌堆加入手牌（${pending.sourceName}）`
                    : `弃牌置顶 · ${pending.sourceName}`;
  const subtitle = isMeditate
    ? `点击选择最多 ${pending.count} 张弃牌加入手牌并赋予本回合保留（已选 ${selectedSet.size}/${pending.count}），完成后点击确认。`
    : isDrawPick
      ? `点击选择 ${pending.remaining} 张抽牌堆中的卡牌直接加入手牌（已按费用与名称排序）。`
      : isTransformDraw
        ? `点击选择 ${pending.remaining} 张抽牌堆中的卡牌，将其转化为【${transformDrawTargetName}】。`
        : isOmniscience
          ? `从抽牌堆任选 1 张卡牌，免费连续打出 2 次并将其消耗（能力牌不会消耗）。`
          : isCheat
            ? `从抽牌堆顶 ${candidates.length} 张牌中选择 1 张免费打出${pending.forceDeadOn ? '；若选中【精准】牌，将强制触发精准效果' : ''}。`
            : isExhaustPick
              ? pending.tempZeroCostTurn
                ? `点击选择 ${pending.remaining} 张已消耗卡牌加入手牌，本回合费用变为 0。`
                : `点击选择 ${pending.remaining} 张已消耗卡牌发掘加入手牌。`
              : isDiscover
                ? `从下方 3 张随机候选卡牌中选择 1 张加入手牌${pending.tempZeroCostTurn ? '（本回合费用变为 0）' : ''}。`
                : isWish
                  ? `从「活命」、「成名」、「暴富」中选择一项立即生效。`
                  : isDiscardToHand
                    ? `点击选择 ${pending.remaining} 张弃牌直接加入手牌。`
                    : `点击选择 ${pending.remaining} 张弃牌直接置于抽牌堆顶（下一张抽到）。`;
  const pickLabel = isMeditate
    ? '点击取回保留'
    : isDrawPick
      ? '点击检索入手'
      : isTransformDraw
        ? '点击转化'
        : isOmniscience
          ? '连续打出×2'
          : isCheat
            ? '免费打出'
            : isExhaustPick
              ? pending.tempZeroCostTurn
                ? '0 费入手'
                : '点击发掘入手'
              : isDiscover
                ? '点击收入手牌'
                : isDiscardToHand
                  ? '点击取回入手'
                  : '点击置于牌堆顶';

  const bodyContentHtml = isWish
    ? `<div class="choice-list" id="discard-choice-card-list" style="display:flex;flex-direction:column;gap:10px;max-width:480px;margin:0 auto;">${candidates
        .map(
          (w, idx) => `
            <button
              type="button"
              id="wish-choice-${escapeHtml(w.instanceId)}"
              class="choice-btn"
              data-action="resolve-card-choice"
              data-instance-id="${escapeHtml(w.instanceId)}"
            >
              <span class="choice-title">[${idx + 1}] ${escapeHtml(w.title)}</span>
              <span class="choice-detail">${escapeHtml(w.subtitle)}</span>
            </button>
          `
        )
        .join('')}</div>`
    : `<div class="card-showcase scry-showcase" id="discard-choice-card-list">${candidates
        .map((c, idx) =>
          renderCardHtml(c, {
            idPrefix: 'discard-choice-card',
            action: isMeditate ? 'toggle-discard-choice-card' : 'resolve-card-choice',
            playable: true,
            selected: isMeditate && selectedSet.has(c.instanceId),
            discardPickSelectable: true,
            discardPickSelected: isMeditate && selectedSet.has(c.instanceId),
            discardPickLabel: pickLabel,
            hotkey: idx < 9 ? idx + 1 : undefined,
            combatContext: {
              player: state.player,
              combat: state.combat,
            },
          })
        )
        .join('')}</div>`;

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="noop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet scry-modal-sheet" id="discard-choice-modal" data-choice-mode="${escapeHtml(pending.mode)}">
        <div class="modal-header scry-modal-header">
          <div class="scry-header-copy">
            <h2 id="modal-title" class="stage-heading">${escapeHtml(heading)}</h2>
            <p class="stage-subtitle">${escapeHtml(subtitle)}</p>
          </div>
          ${
            isMeditate
              ? `<button type="button" id="btn-confirm-discard-choice" class="btn-brass scry-confirm-btn" data-action="confirm-discard-choice">
                  确认取回（已选 ${escapeHtml(selectedSet.size)}/${escapeHtml(pending.count)}）${pending.endTurnAfter ? '并结束回合' : ''}
                </button>`
              : ''
          }
        </div>
        <div class="modal-body">
          ${bodyContentHtml}
        </div>
      </div>
    </div>
  `;
}

export function renderRunModalContent({ state, meta, settings, ui }) {
  if (ui.modal === 'confirm_challenge') {
    const req = ui.pendingChallenge;
    if (!req || !state) {
      ui.modal = null;
      return '';
    }
    const curSeed = formatSeedCode(state.seed);
    const curAct = state.act ?? 1;
    const curFloor = Math.max(0, state.floor ?? 0);
    const curCharName = state.player?.name || getCharacterDef(state.characterId).name;

    let headingText = '收到好友种子挑战邀请！';
    let descHtml = '';
    if (req.isDaily && req.dailyDateKey) {
      const spec = getDailyChallengeSpec(req.dailyDateKey);
      headingText = `收到每日挑战邀请（${spec.dateKey}）！`;
      const modText = spec.modifiers.map((m) => `【${m.name}】`).join('、');
      descHtml = `挑战角色：<strong>${escapeHtml(spec.characterName)}</strong> · 难度：<strong>进阶 ${escapeHtml(spec.ascension)}</strong>（无鲸鱼赐福） · 日期种子：<strong style="font-family:var(--font-mono);color:var(--accent-brass);">${escapeHtml(spec.seedCode)}</strong> · 规则词条：<strong>${escapeHtml(modText)}</strong>。`;
    } else {
      const ascLabel = `进阶 ${req.ascension ?? 0}`;
      const reqCharDef = getCharacterDef(req.characterId);
      const expansionAutoNote =
        isExpansionCharacter(req.characterId) && !settings?.enableExpansionCharacters
          ? '；接受后将自动为你开启「✨ 拓展角色」以便游玩该英雄'
          : '';
      descHtml = `挑战角色：<strong>${escapeHtml(reqCharDef.name)}</strong> · 目标种子：<strong style="font-family:var(--font-mono);color:var(--accent-brass);">${escapeHtml(req.seedCode)}</strong> · 难度：<strong>${escapeHtml(ascLabel)}</strong>（本局与好友共享相同卡池与进阶难度，不影响你的生涯解锁进度${expansionAutoNote}）。`;
    }

    return `
      <div class="modal-backdrop" id="modal-backdrop" data-action="decline-challenge" role="alertdialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="challenge-invite-desc">
        <div class="modal-sheet modal-confirm-sheet" id="challenge-invite-modal">
          <div class="modal-header">
            <div>
              <h2 id="modal-title" class="stage-heading" style="color: var(--accent-brass);">${escapeHtml(headingText)}</h2>
              <p id="challenge-invite-desc" class="stage-subtitle" style="margin-top:6px;font-size:0.92rem;color:var(--text-ivory);line-height:1.55;">
                ${descHtml}
              </p>
            </div>
          </div>
          <div class="modal-body">
            <div class="challenge-current-save-note">
              你本地尚有一局进行中的存档（${escapeHtml(curCharName)} · 种子 <code>${escapeHtml(curSeed)}</code> · 第 ${escapeHtml(curAct)} 幕 · 第 ${escapeHtml(curFloor)} 层 · 生命 ${escapeHtml(state.player.hp)}/${escapeHtml(state.player.maxHp)}）。是否覆盖当前进度并接受挑战？
            </div>
            <div class="confirm-actions">
              <button type="button" id="btn-decline-challenge" class="btn-stone" data-action="decline-challenge">保留当前进度</button>
              <button type="button" id="btn-accept-challenge" class="btn-brass" data-action="accept-challenge">接受挑战并开新局 →</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (!state) return '';

  if (ui.modal === 'confirm_new_run') {
    const curAct = state.act ?? 1;
    const curFloor = Math.max(0, state.floor ?? 0);
    const curCharName = state.player?.name || getCharacterDef(state.characterId).name;
    const relicCount = state.player?.relics?.length ?? 0;
    const deckCount = state.player?.deck?.length ?? 0;
    return `
      <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="new-run-confirm-desc">
        <div class="modal-sheet modal-confirm-sheet" id="confirm-new-run-modal">
          <div class="modal-header">
            <div>
              <h2 id="modal-title" class="stage-heading" style="color: var(--accent-brass);">离开当前对局？</h2>
              <p id="new-run-confirm-desc" class="stage-subtitle" style="margin-top:6px;font-size:0.92rem;color:var(--text-ivory);line-height:1.55;">
                你正处于一局进行中的冒险，前往角色选择界面后，仍可点击顶部「继续当前对局」随时回来。确认暂离并前往选角 / 开新局吗？
              </p>
            </div>
          </div>
          <div class="modal-body">
            <div class="challenge-current-save-note">
              当前对局：<strong>${escapeHtml(curCharName)}</strong> · 第 ${escapeHtml(curAct)} 幕 F${escapeHtml(curFloor)} · 生命 <strong>${escapeHtml(state.player.hp)}/${escapeHtml(state.player.maxHp)}</strong> · 金币 ${escapeHtml(state.player.gold)} · 遗物 ${escapeHtml(relicCount)} 件 · 牌组 ${escapeHtml(deckCount)} 张
            </div>
            <div class="confirm-actions">
              <button type="button" id="btn-cancel-new-run" class="btn-stone" data-action="close-modal">继续当前对局 (Esc)</button>
              <button type="button" id="btn-confirm-new-run" class="btn-brass" data-action="confirm-new-run">前往选择角色 / 开启新局 →</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (ui.modal === 'map') {
    return renderMapModal({ state, ui });
  }

  if (ui.modal === 'neow_action') {
    const action = state.neowState?.pendingAction;
    if (!action) {
      ui.modal = null;
      return '';
    }

    let cards = [];
    let showUpgradePreview = false;
    const isPickCard = action.type === 'pick_card';
    if (isPickCard) {
      cards = action.cards || [];
      showUpgradePreview = Boolean(ui?.showCardUpgradePreview);
    } else if (action.type === 'upgrade') {
      cards = getUpgradableDeckCards(state);
      showUpgradePreview = true;
    } else {
      cards = state.player.deck.filter((c) => canRemoveCard(c));
    }
    const hasUpgradableNeowCard = isPickCard && cards.some((c) => canUpgradeCard(c));

    const cardsHtml =
      cards.length > 0
        ? cards
            .map((c) =>
              renderCardHtml(c, {
                idPrefix: 'neow-card',
                action: 'complete-neow-action',
                playable: true,
                disabled: false,
                showUpgradePreview,
                allowUpgradeInspect: isPickCard,
                characterId: state?.characterId,
              })
            )
            .join('')
        : '<p class="stage-subtitle">当前没有可选卡牌。</p>';

    const headerActions = [];
    if (hasUpgradableNeowCard) {
      headerActions.push(
        renderUpgradePreviewToggleHtml(showUpgradePreview, { id: 'btn-neow-toggle-upgrade' })
      );
    }
    if (isPickCard) {
      headerActions.push(
        `<button type="button" id="btn-neow-skip-card" class="btn-stone" data-action="skip-neow-card">跳过卡牌</button>`
      );
    } else if (action.allowCancel) {
      headerActions.push(
        `<button type="button" id="btn-cancel-neow-action" class="btn-stone" data-action="cancel-neow-action">返回重选赐福 (Esc)</button>`
      );
    }

    return `
      <div class="modal-backdrop" id="modal-backdrop" data-action="${action.allowCancel ? 'cancel-neow-action' : 'noop'}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal-sheet" id="neow-action-modal">
          <div class="modal-header">
            <div>
              <h2 id="modal-title" class="stage-heading">${escapeHtml(action.title)}</h2>
              ${action.subtitle ? `<p class="stage-subtitle">${escapeHtml(action.subtitle)}</p>` : ''}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">${headerActions.join('')}</div>
          </div>
          <div class="modal-body">
            <div class="card-showcase">${cardsHtml}</div>
          </div>
        </div>
      </div>
    `;
  }

  if (ui.modal === 'confirm_skip_reward') {
    const check = getUnclaimedImportantRewards(state);
    if (!check.hasUnclaimed) {
      ui.modal = null;
      return '';
    }
    return `
      <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="reward-skip-desc">
        <div class="modal-sheet modal-confirm-sheet" id="reward-unclaimed-modal">
          <div class="modal-header">
            <div>
              <h2 id="modal-title" class="stage-heading" style="color: var(--accent-brass);">还有战利品未拾取！</h2>
              <p id="reward-skip-desc" class="stage-subtitle" style="margin-top:6px;font-size:0.94rem;color:var(--text-ivory);">
                ${escapeHtml(check.message)}
              </p>
            </div>
          </div>
          <div class="modal-body">
            <div class="confirm-actions">
              <button type="button" id="btn-cancel-skip-reward" class="btn-stone" data-action="close-modal">返回拾取</button>
              <button type="button" id="btn-claim-and-proceed" class="btn-brass" data-action="claim-important-and-proceed">一键拾取并继续 →</button>
              <button type="button" id="btn-confirm-skip-reward" class="btn-stone btn-danger-subtle" data-action="confirm-proceed-reward">放弃并继续</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (ui.modal === 'relic_upgrade_reveal') {
    const pickup = ui.relicUpgradeReveal || state?.lastRelicPickup;
    if (!pickup || !pickup.upgradeType) {
      ui.modal = null;
      return '';
    }
    const summaryText = formatRelicUpgradeSummary(pickup);
    const upgradedDeckCards = (pickup.upgradedCards || []).map((entry) => {
      return (
        state?.player?.deck?.find((c) => c.instanceId === entry.instanceId) || {
          instanceId: entry.instanceId,
          cardId: entry.cardId,
          upgraded: true,
        }
      );
    });
    const cardsHtml =
      upgradedDeckCards.length > 0
        ? `<div class="card-showcase" id="relic-upgrade-reveal-cards">${upgradedDeckCards
            .map((c) =>
              renderCardHtml(c, {
                idPrefix: 'relic-upgraded-card',
                action: 'noop',
                playable: false,
                disabled: false,
                characterId: state?.characterId,
              })
            )
            .join('')}</div>`
        : '<p class="stage-subtitle" style="margin:6px 0 0;">当前牌组中暂无尚未升级的对应类型卡牌。</p>';

    return `
      <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="relic-upgrade-reveal-summary">
        <div class="modal-sheet modal-upgrade-reveal-sheet" id="relic-upgrade-reveal-modal">
          <div class="modal-header">
            <div>
              <h2 id="modal-title" class="stage-heading modal-heading-with-relic" style="color: var(--jade-upgrade);">
                <span class="relic-modal-icon" aria-hidden="true">${renderRelicArtMarkup(pickup.relicId, () => getRelicSvg(pickup.relicId, { scope: 'reveal', className: 'relic-svg-lg' }), { scope: 'reveal', className: 'relic-svg-lg' })}</span>
                <span>【${escapeHtml(pickup.relicName)}】升级卡牌</span>
              </h2>
              <p id="relic-upgrade-reveal-summary" class="stage-subtitle" style="margin-top:6px;font-size:0.92rem;color:var(--text-ivory);">
                ${escapeHtml(summaryText)}
              </p>
            </div>
            <button type="button" id="btn-close-upgrade-reveal" class="btn-brass" style="white-space:nowrap;" data-action="close-modal">
              确认 (Esc)
            </button>
          </div>
          <div class="modal-body">
            ${cardsHtml}
          </div>
        </div>
      </div>
    `;
  }

  let title = '牌组总览';
  let subtitle = '';
  let cards = [];
  let cardAction = 'noop';
  let playable = false;
  let showUpgradePreview = false;
  const isDrawPile = ui.modal === 'draw';

  if (ui.modal === 'deck') {
    title = `🃏 当前总牌组（${state.player.deck.length} 张）`;
    cards = state.player.deck;
  } else if (ui.modal === 'draw' && state.combat) {
    title = `抽牌堆（${state.combat.drawPile.length} 张）`;
    subtitle = '为保持策略公平性，抽牌堆不会按真实抽牌顺序展示。';
    cards = state.combat.drawPile;
  } else if (ui.modal === 'discard' && state.combat) {
    title = `弃牌堆（${state.combat.discardPile.length} 张）`;
    cards = state.combat.discardPile;
  } else if (ui.modal === 'exhaust' && state.combat) {
    title = `消耗堆（${state.combat.exhaustPile.length} 张）`;
    cards = state.combat.exhaustPile;
  } else if (ui.modal === 'smith') {
    cards = getUpgradableDeckCards(state);
    title = `🔨 铁砧锻造 · 选择 1 张卡牌永久升级（可选 ${cards.length} 张）`;
    subtitle = '底部预览中以绿色突出“升级后”及发生变化的数值与效果。点击卡牌即可完成锻造。';
    cardAction = 'confirm-smith';
    playable = true;
    showUpgradePreview = true;
  } else if (ui.modal === 'shop_purge') {
    cards = state.player.deck.filter((c) => canRemoveCard(c));
    title = `移除卡牌（花费 ${state.shop?.purgeCost ?? 75} 金币）`;
    subtitle = '点击任意一张卡牌将其从牌组中永久移除。';
    cardAction = 'confirm-shop-purge';
    playable = true;
  } else if (ui.modal === 'rest_toke') {
    cards = state.player.deck.filter((c) => canRemoveCard(c));
    title = `🪈 宁静烟斗 · 选择 1 张卡牌永久移除（共 ${cards.length} 张）`;
    subtitle = '点击任意一张卡牌将其从牌组中永久移除（合并堆点击将移除其中 1 张）。';
    cardAction = 'confirm-rest-toke';
    playable = true;
  }

  // Deck / pile composition summary
  let atkCount = 0;
  let sklCount = 0;
  let pwrCount = 0;
  let curseStatusCount = 0;
  let upgradedCount = 0;
  let costSum = 0;
  let costCardCount = 0;
  for (const c of cards) {
    const st = getCardStats(c);
    if (st.type === 'attack') atkCount += 1;
    else if (st.type === 'skill') sklCount += 1;
    else if (st.type === 'power') pwrCount += 1;
    else curseStatusCount += 1;
    if (c.upgraded) upgradedCount += 1;
    if (!st.unplayable && !st.isXCost && typeof st.cost === 'number') {
      costSum += st.cost;
      costCardCount += 1;
    }
  }
  const avgCostText = costCardCount > 0 ? (costSum / costCardCount).toFixed(2) : '—';

  const activeSort =
    isDrawPile && (!ui.deckSort || ui.deckSort === 'order')
      ? 'type'
      : ui.deckSort || (isDrawPile ? 'type' : 'order');
  const stackCopies = ui.deckStack !== false;

  const TYPE_SORT_WEIGHT = { attack: 0, skill: 1, power: 2, status: 3, curse: 4 };
  const RARITY_SORT_WEIGHT = {
    rare: 0,
    uncommon: 1,
    common: 2,
    starter: 3,
    special: 4,
    curse: 5,
    status: 6,
  };

  const indexedCards = cards.map((card, origIdx) => ({ card, origIdx, stats: getCardStats(card) }));
  const costKey = (st) =>
    st.unplayable ? 99 : st.isXCost ? 50 : typeof st.cost === 'number' ? st.cost : 98;

  indexedCards.sort((a, b) => {
    if (activeSort === 'order') {
      return a.origIdx - b.origIdx;
    }
    if (activeSort === 'type') {
      return (
        (TYPE_SORT_WEIGHT[a.stats.type] ?? 9) - (TYPE_SORT_WEIGHT[b.stats.type] ?? 9) ||
        costKey(a.stats) - costKey(b.stats) ||
        a.stats.name.localeCompare(b.stats.name, 'zh-CN')
      );
    }
    if (activeSort === 'cost') {
      return (
        costKey(a.stats) - costKey(b.stats) ||
        (TYPE_SORT_WEIGHT[a.stats.type] ?? 9) - (TYPE_SORT_WEIGHT[b.stats.type] ?? 9) ||
        a.stats.name.localeCompare(b.stats.name, 'zh-CN')
      );
    }
    if (activeSort === 'rarity') {
      return (
        (RARITY_SORT_WEIGHT[a.stats.rarity] ?? 9) - (RARITY_SORT_WEIGHT[b.stats.rarity] ?? 9) ||
        (TYPE_SORT_WEIGHT[a.stats.type] ?? 9) - (TYPE_SORT_WEIGHT[b.stats.type] ?? 9) ||
        a.stats.name.localeCompare(b.stats.name, 'zh-CN')
      );
    }
    return a.origIdx - b.origIdx;
  });

  const displayItems = [];
  if (stackCopies) {
    const bucketMap = new Map();
    for (const entry of indexedCards) {
      const c = entry.card;
      const key = `${c.cardId}|${c.upgraded ? '1' : '0'}|${c.combatDamageMod ?? 0}|${c.combatBlockMod ?? 0}|${c.retainedCostDiscount ?? 0}|${c.combatCost ?? ''}`;
      const existing = bucketMap.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        const item = { card: c, count: 1 };
        bucketMap.set(key, item);
        displayItems.push(item);
      }
    }
  } else {
    for (const entry of indexedCards) {
      displayItems.push({ card: entry.card, count: 1 });
    }
  }

  const sortOptions = [
    ...(isDrawPile ? [] : [{ id: 'order', label: '获得顺序' }]),
    { id: 'type', label: '按类型' },
    { id: 'cost', label: '按费用' },
    { id: 'rarity', label: '按稀有度' },
  ];

  const sortChipsHtml = sortOptions
    .map(
      (opt) => `
        <button
          type="button"
          id="btn-deck-sort-${escapeHtml(opt.id)}"
          class="filter-chip ${activeSort === opt.id ? 'active' : ''}"
          data-action="set-deck-sort"
          data-sort="${escapeHtml(opt.id)}"
        >${escapeHtml(opt.label)}</button>
      `
    )
    .join('');

  const isSmithModal = ui.modal === 'smith';
  const effectiveShowUpgradePreview = isSmithModal
    ? true
    : Boolean(ui?.showCardUpgradePreview);
  const hasUpgradableDeckCard = !isSmithModal && cards.some((c) => canUpgradeCard(c));

  const deckToolbarHtml =
    cards.length > 0
      ? `
        <div class="deck-modal-toolbar" id="deck-modal-toolbar">
          <div class="deck-stats-bar" id="deck-stats-bar">
            <span class="deck-stat-chip stat-attack">⚔️ 攻击 <strong>${escapeHtml(atkCount)}</strong></span>
            <span class="deck-stat-chip stat-skill">🛡️ 技能 <strong>${escapeHtml(sklCount)}</strong></span>
            <span class="deck-stat-chip stat-power">⚡ 能力 <strong>${escapeHtml(pwrCount)}</strong></span>
            ${
              curseStatusCount > 0
                ? `<span class="deck-stat-chip stat-curse">💀 诅咒/状态 <strong>${escapeHtml(curseStatusCount)}</strong></span>`
                : ''
            }
            <span class="deck-stat-chip stat-cost">📈 均费 <strong>${escapeHtml(avgCostText)}</strong></span>
            <span class="deck-stat-chip stat-upg">✨ 已升级 <strong>${escapeHtml(upgradedCount)}</strong></span>
          </div>
          <div class="deck-controls-bar">
            <div class="glossary-filter-chips" role="group" aria-label="排序方式">${sortChipsHtml}</div>
            <div class="deck-controls-toggles">
              ${
                hasUpgradableDeckCard
                  ? renderUpgradePreviewToggleHtml(effectiveShowUpgradePreview, {
                      id: 'btn-deck-toggle-upgrade',
                    })
                  : ''
              }
              <button
                type="button"
                id="btn-toggle-deck-stack"
                class="filter-chip filter-chip-toggle ${stackCopies ? 'active' : ''}"
                data-action="toggle-deck-stack"
                aria-pressed="${stackCopies ? 'true' : 'false'}"
              >${stackCopies ? '✓ 合并同名 (×N)' : '展开全部单张'}</button>
            </div>
          </div>
        </div>
      `
      : '';

  const cardsHtml =
    displayItems.length > 0
      ? displayItems
          .map((item) =>
            renderCardHtml(item.card, {
              idPrefix: 'modal-card',
              action: cardAction,
              playable,
              disabled: !playable,
              showUpgradePreview: effectiveShowUpgradePreview,
              allowUpgradeInspect: !isSmithModal,
              stackCount: stackCopies ? item.count : undefined,
              characterId: state?.characterId,
            })
          )
          .join('')
      : '<p class="stage-subtitle">此处当前没有任何卡牌。</p>';

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet">
        <div class="modal-header">
          <div>
            <h2 id="modal-title" class="stage-heading">${escapeHtml(title)}</h2>
            ${subtitle ? `<p class="stage-subtitle">${escapeHtml(subtitle)}</p>` : ''}
          </div>
          <button type="button" id="btn-close-modal" class="btn-stone" data-action="close-modal">关闭 (Esc)</button>
        </div>
        <div class="modal-body">
          ${deckToolbarHtml}
          <div class="card-showcase">${cardsHtml}</div>
        </div>
      </div>
    </div>
  `;
}
