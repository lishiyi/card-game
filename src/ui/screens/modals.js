/**
 * Modal overlays aggregator:
 * - Meta / Ascension / Seeded Run / Run History (#meta-progression-modal)
 * - Settings: Audio Volume & Animation Speed (#settings-modal)
 * - Help: Keyword & Status Glossary + 3-Step Onboarding Tutorial (#help-glossary-modal)
 * - Compendium / Deck / Draw / Discard / Exhaust / Smith / Shop Purge / Unclaimed Loot Alert
 */

import { renderCompendiumModal } from './modals/compendium.js';
import {
  renderDiscardPileChoiceModal,
  renderRunModalContent,
  renderScryChoiceModal,
} from './modals/deck_piles.js';
import { renderGlossaryItemsHtml, renderHelpModal } from './modals/help.js';
import {
  renderHistoryDetailModal,
  renderMetaModal,
  renderSeedChallengeModal,
  renderStarterDeckModal,
} from './modals/meta_history.js';
import { renderSettingsModal } from './modals/settings.js';

export { renderGlossaryItemsHtml };

export function renderModal({ state, meta, settings, ui, animateEnter = true }) {
  const html = renderModalContent({ state, meta, settings, ui });
  if (!html || animateEnter) return html;
  return html.replace('<div class="modal-backdrop"', '<div class="modal-backdrop" data-modal-enter="false"');
}

function renderModalContent({ state, meta, settings, ui }) {
  if (!ui.modal) {
    if (state?.screen === 'combat' && state?.combat?.status === 'ongoing') {
      const pendingMode = state?.combat?.pendingCardChoice?.mode;
      if (pendingMode === 'scry') {
        return renderScryChoiceModal({ state });
      }
      if (
        pendingMode === 'discard_to_draw' ||
        pendingMode === 'retrieve_discard_retain' ||
        pendingMode === 'retrieve_discard_to_hand' ||
        pendingMode === 'retrieve_exhaust_to_hand' ||
        pendingMode === 'pick_from_draw' ||
        pendingMode === 'transform_draw_to' ||
        pendingMode === 'omniscience' ||
        pendingMode === 'cheat' ||
        pendingMode === 'discover_card' ||
        pendingMode === 'wish'
      ) {
        return renderDiscardPileChoiceModal({ state });
      }
    }
    return '';
  }

  if (ui.modal === 'meta') {
    return renderMetaModal({ state, meta, settings, ui });
  }

  if (ui.modal === 'compendium') {
    return renderCompendiumModal({ meta, settings, ui });
  }

  if (ui.modal === 'history_detail') {
    return renderHistoryDetailModal({ meta, settings, ui });
  }

  if (ui.modal === 'settings') {
    return renderSettingsModal({ settings, ui, state });
  }

  if (ui.modal === 'help') {
    return renderHelpModal({ ui });
  }

  if (ui.modal === 'seed_challenge') {
    return renderSeedChallengeModal({ meta, settings, ui });
  }

  if (ui.modal === 'starter_deck') {
    return renderStarterDeckModal({ meta, settings, ui });
  }

  return renderRunModalContent({ state, meta, settings, ui });
}
