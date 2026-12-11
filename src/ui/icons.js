/**
 * Hand-crafted inline SVG illustrations and iconography for characters, monsters, nodes, and HUD.
 */

import {
  getEnemySvg,
  getPotionAccentColor,
  getPotionIconSvg,
  getUndiscoveredPotionSvg,
} from './lazy_art.js';

function scopeSvgIds(svg, suffix) {
  if (!svg || !suffix) return svg;
  return svg
    .replace(/\bid="([^"]+)"/g, (_, id) => `id="${id}-${suffix}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${id}-${suffix})`);
}

export function getCharacterSvg(artKey, mode = 'normal', idSuffix = '') {
  const raw = renderCharacterSvgRaw(artKey, mode);
  return idSuffix ? scopeSvgIds(raw, idSuffix) : raw;
}

function renderCharacterSvgRaw(artKey, mode = 'normal') {
  switch (artKey) {
    case 'ironclad':
      return `
        <svg viewBox="0 0 120 120" class="unit-svg hero-svg" aria-hidden="true">
          <defs>
            <radialGradient id="ic-aura" cx="52%" cy="54%" r="48%">
              <stop offset="0%" stop-color="hsla(12, 92%, 52%, 0.28)" />
              <stop offset="65%" stop-color="hsla(6, 78%, 34%, 0.1)" />
              <stop offset="100%" stop-color="hsla(0, 0%, 0%, 0)" />
            </radialGradient>
            <linearGradient id="ic-cape" x1="0" y1="0" x2="0.4" y2="1">
              <stop offset="0%" stop-color="hsl(6, 68%, 34%)" />
              <stop offset="55%" stop-color="hsl(2, 62%, 22%)" />
              <stop offset="100%" stop-color="hsl(354, 58%, 12%)" />
            </linearGradient>
            <linearGradient id="ic-armor" x1="0.15" y1="0" x2="0.85" y2="1">
              <stop offset="0%" stop-color="hsl(14, 56%, 50%)" />
              <stop offset="48%" stop-color="hsl(8, 52%, 34%)" />
              <stop offset="100%" stop-color="hsl(2, 48%, 16%)" />
            </linearGradient>
            <linearGradient id="ic-steel" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="hsl(38, 28%, 88%)" />
              <stop offset="48%" stop-color="hsl(30, 14%, 58%)" />
              <stop offset="100%" stop-color="hsl(24, 16%, 26%)" />
            </linearGradient>
            <linearGradient id="ic-horn" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="hsl(42, 48%, 90%)" />
              <stop offset="60%" stop-color="hsl(34, 34%, 64%)" />
              <stop offset="100%" stop-color="hsl(24, 28%, 34%)" />
            </linearGradient>
            <linearGradient id="ic-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="hsl(46, 94%, 74%)" />
              <stop offset="55%" stop-color="hsl(36, 78%, 48%)" />
              <stop offset="100%" stop-color="hsl(26, 66%, 26%)" />
            </linearGradient>
            <linearGradient id="ic-blade" x1="0" y1="0" x2="1" y2="0.6">
              <stop offset="0%" stop-color="hsl(38, 34%, 94%)" />
              <stop offset="48%" stop-color="hsl(28, 16%, 68%)" />
              <stop offset="100%" stop-color="hsl(22, 18%, 34%)" />
            </linearGradient>
          </defs>
          <circle cx="58" cy="60" r="52" fill="url(#ic-aura)" class="svg-pulse" />
          <ellipse cx="58" cy="109" rx="40" ry="7" fill="hsla(0,0%,0%,0.54)" />
          <ellipse cx="58" cy="109" rx="44" ry="8.5" fill="none" stroke="hsla(18, 96%, 58%, 0.44)" stroke-width="1.2" stroke-dasharray="7 5" />
          <!-- Tattered crimson war-cape -->
          <path d="M35 46 Q18 68 15 103 L28 98 L36 105 L48 97 L58 102 L48 48 Z" fill="url(#ic-cape)" stroke="hsl(6, 56%, 44%)" stroke-width="1.3" />
          <path d="M27 64 Q23 82 22 98" stroke="hsla(0,0%,0%,0.35)" stroke-width="2.2" fill="none" />
          <path d="M77 48 L90 98 L76 101 L68 52 Z" fill="hsl(356, 56%, 18%)" opacity="0.88" />
          <!-- Armored greaves & waist tassets -->
          <path d="M42 88 L54 88 L52 106 L40 105 Z" fill="url(#ic-steel)" stroke="hsl(24, 22%, 18%)" stroke-width="1.4" />
          <path d="M62 88 L74 88 L76 105 L64 106 Z" fill="url(#ic-steel)" stroke="hsl(24, 22%, 18%)" stroke-width="1.4" />
          <!-- Layered demonic cuirass -->
          <g class="svg-breathe">
            <path d="M35 47 Q58 37 81 47 L77 92 Q58 97 39 92 Z" fill="url(#ic-armor)" stroke="hsl(36, 46%, 64%)" stroke-width="1.9" />
            <!-- Cuirass rim-light & chest plates -->
            <path d="M39 50 Q58 42 77 50" stroke="hsla(42, 92%, 82%, 0.52)" stroke-width="1.7" fill="none" />
            <path d="M44 55 L58 63 L72 55 M46 65 L58 72 L70 65" stroke="hsl(36, 62%, 56%)" stroke-width="1.8" fill="none" stroke-linecap="round" />
            <path d="M58 46 L58 76" stroke="hsla(0,0%,0%,0.34)" stroke-width="2" />
            <!-- War belt & blazing ember buckle -->
            <rect x="39" y="77" width="38" height="9" rx="2.5" fill="hsl(20, 32%, 16%)" stroke="url(#ic-gold)" stroke-width="1.5" />
            <polygon points="58,74 64,81.5 58,89 52,81.5" fill="url(#ic-gold)" stroke="hsl(24, 48%, 20%)" stroke-width="1.2" />
            <circle cx="58" cy="81.5" r="2.6" fill="hsl(18, 100%, 62%)" />
            <!-- Spiked layered pauldrons -->
            <path d="M21 54 Q30 35 47 45 L42 63 Q28 65 21 54 Z" fill="url(#ic-steel)" stroke="hsl(24, 24%, 20%)" stroke-width="1.6" />
            <path d="M26 47 Q35 41 44 46" stroke="hsla(42, 86%, 92%, 0.65)" stroke-width="1.6" fill="none" />
            <polygon points="24,43 18,34 31,40" fill="url(#ic-horn)" stroke="hsl(26, 26%, 22%)" stroke-width="1.1" />
            <path d="M95 54 Q86 35 69 45 L74 63 Q88 65 95 54 Z" fill="url(#ic-steel)" stroke="hsl(24, 24%, 20%)" stroke-width="1.6" />
            <path d="M90 47 Q81 41 72 46" stroke="hsla(42, 86%, 92%, 0.5)" stroke-width="1.5" fill="none" />
            <polygon points="92,43 98,34 85,40" fill="url(#ic-horn)" stroke="hsl(26, 26%, 22%)" stroke-width="1.1" />
            <!-- Curved demon-ironclad horns with ridges & specular gleam -->
            <path d="M44 26 Q28 10 21 20 Q28 34 44 37 Z" fill="url(#ic-horn)" stroke="hsl(24, 28%, 22%)" stroke-width="1.4" />
            <path d="M41 25 Q30 14 23 20" stroke="hsla(46, 86%, 94%, 0.52)" stroke-width="1.2" fill="none" />
            <path d="M35 23 L32 30 M29 21 L27 27" stroke="hsla(24, 30%, 22%, 0.45)" stroke-width="1.3" />
            <path d="M72 26 Q88 10 95 20 Q88 34 72 37 Z" fill="url(#ic-horn)" stroke="hsl(24, 28%, 22%)" stroke-width="1.4" />
            <path d="M75 25 Q86 14 93 20" stroke="hsla(46, 86%, 94%, 0.45)" stroke-width="1.2" fill="none" />
            <path d="M81 23 L84 30 M87 21 L89 27" stroke="hsla(24, 30%, 22%, 0.45)" stroke-width="1.3" />
            <!-- Ironclad war-helm & glowing molten eyes -->
            <path d="M42 22 Q58 11 74 22 L76 44 Q58 52 40 44 Z" fill="url(#ic-steel)" stroke="hsl(24, 24%, 18%)" stroke-width="1.9" />
            <path d="M46 21 Q58 14 70 21" stroke="hsla(44, 78%, 94%, 0.72)" stroke-width="1.8" fill="none" />
            <path d="M58 15 L58 31" stroke="hsl(36, 70%, 58%)" stroke-width="2" stroke-linecap="round" />
            <path d="M45 31 L71 31 L67 42 L49 42 Z" fill="hsl(14, 48%, 12%)" stroke="hsl(34, 40%, 42%)" stroke-width="1.1" />
            <path d="M49 35 L56 37 L50 39 Z M67 35 L60 37 L66 39 Z" fill="hsl(38, 100%, 66%)" class="svg-pulse" />
            <path d="M53 42 L53 47 M58 42 L58 48 M63 42 L63 47" stroke="hsl(24, 22%, 24%)" stroke-width="1.5" />
          </g>
          <!-- Runed greatsword with fuller, molten edge & sparks -->
          <g>
            <path d="M92 14 L102 10 L98 78 L86 78 Z" fill="url(#ic-blade)" stroke="hsl(24, 24%, 20%)" stroke-width="1.5" />
            <path d="M101 12 L97.5 74" stroke="hsla(24, 100%, 64%, 0.75)" stroke-width="1.6" stroke-linecap="round" />
            <path d="M96 16 L93 74" stroke="hsla(0,0%,100%,0.68)" stroke-width="1.6" />
            <path d="M92 26 L96 29 M91 37 L95 40 M90 48 L94 51 M89 59 L93 62" stroke="hsl(22, 98%, 62%)" stroke-width="1.5" stroke-linecap="round" opacity="0.9" />
            <path d="M79 75 Q92 71 106 75 L104 82 Q92 80 81 82 Z" fill="url(#ic-gold)" stroke="hsl(24, 44%, 22%)" stroke-width="1.3" />
            <rect x="89" y="82" width="6.5" height="14" rx="2" fill="hsl(14, 42%, 24%)" stroke="hsl(34, 44%, 44%)" stroke-width="1.1" />
            <circle cx="92.2" cy="98" r="4.2" fill="url(#ic-gold)" stroke="hsl(24, 44%, 22%)" stroke-width="1.2" />
          </g>
          <!-- Floating battle embers & flame wisps -->
          <circle cx="20" cy="72" r="2.2" fill="hsl(26, 100%, 64%)" opacity="0.85" class="svg-float" />
          <circle cx="105" cy="34" r="2" fill="hsl(38, 100%, 74%)" opacity="0.85" class="svg-float" />
          <circle cx="108" cy="54" r="1.4" fill="hsl(16, 100%, 62%)" opacity="0.8" class="svg-float" />
          <circle cx="28" cy="28" r="1.6" fill="hsl(14, 100%, 62%)" opacity="0.75" />
        </svg>
      `;

    case 'silent':
      return `
        <svg viewBox="0 0 120 120" class="unit-svg hero-svg" aria-hidden="true">
          <defs>
            <radialGradient id="sl-aura" cx="50%" cy="54%" r="48%">
              <stop offset="0%" stop-color="hsla(146, 86%, 44%, 0.28)" />
              <stop offset="68%" stop-color="hsla(162, 72%, 22%, 0.1)" />
              <stop offset="100%" stop-color="hsla(0, 0%, 0%, 0)" />
            </radialGradient>
            <linearGradient id="sl-cloak" x1="0.1" y1="0" x2="0.9" y2="1">
              <stop offset="0%" stop-color="hsl(152, 50%, 38%)" />
              <stop offset="52%" stop-color="hsl(160, 48%, 22%)" />
              <stop offset="100%" stop-color="hsl(168, 52%, 10%)" />
            </linearGradient>
            <linearGradient id="sl-bone" x1="0" y1="0" x2="0.8" y2="1">
              <stop offset="0%" stop-color="hsl(44, 38%, 94%)" />
              <stop offset="65%" stop-color="hsl(38, 24%, 72%)" />
              <stop offset="100%" stop-color="hsl(32, 20%, 46%)" />
            </linearGradient>
            <linearGradient id="sl-blade" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="hsl(160, 44%, 94%)" />
              <stop offset="50%" stop-color="hsl(166, 22%, 64%)" />
              <stop offset="100%" stop-color="hsl(172, 24%, 30%)" />
            </linearGradient>
            <linearGradient id="sl-venom" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="hsl(126, 100%, 70%)" />
              <stop offset="100%" stop-color="hsl(148, 88%, 40%)" />
            </linearGradient>
          </defs>
          <circle cx="60" cy="60" r="52" fill="url(#sl-aura)" class="svg-pulse" />
          <ellipse cx="60" cy="109" rx="39" ry="7" fill="hsla(0,0%,0%,0.54)" />
          <ellipse cx="60" cy="109" rx="44" ry="8.5" fill="none" stroke="hsla(146, 92%, 54%, 0.42)" stroke-width="1.2" stroke-dasharray="6 5" />
          <!-- Windswept tattered shadow scarf -->
          <path d="M74 44 Q98 46 108 62 Q94 60 88 70 Q80 58 72 56 Z" fill="hsl(158, 46%, 18%)" stroke="hsl(148, 54%, 44%)" stroke-width="1.2" class="svg-float" />
          <g class="svg-breathe">
            <!-- Flowing hooded assassin mantle with layered folds -->
            <path d="M35 44 Q16 68 18 103 L36 96 L46 104 L60 98 L74 104 L85 96 L100 101 Q96 66 83 44 Z" fill="url(#sl-cloak)" stroke="hsl(148, 52%, 50%)" stroke-width="1.8" />
            <path d="M32 62 Q28 80 26 97 M86 62 Q90 80 93 96" stroke="hsla(0,0%,0%,0.36)" stroke-width="2" fill="none" />
            <path d="M40 48 Q60 40 78 48 L74 96 L44 96 Z" fill="hsl(168, 38%, 11%)" />
            <!-- Leather bandolier with poison vials & throwing shivs -->
            <path d="M43 52 L77 82" stroke="hsl(28, 38%, 36%)" stroke-width="4.2" stroke-linecap="round" />
            <path d="M77 52 L43 82" stroke="hsl(28, 34%, 28%)" stroke-width="3.2" stroke-linecap="round" />
            <!-- Glowing venom vials strapped to chest -->
            <rect x="49" y="57" width="4.5" height="9" rx="2" transform="rotate(-38 51 61)" fill="url(#sl-venom)" stroke="hsl(144, 80%, 80%)" stroke-width="0.9" />
            <rect x="59" y="65" width="4.5" height="9" rx="2" transform="rotate(-38 61 69)" fill="url(#sl-venom)" stroke="hsl(144, 80%, 80%)" stroke-width="0.9" />
            <polygon points="69,56 75,52 72,61" fill="url(#sl-blade)" />
            <!-- Layered assassin hood with lunar rim highlight -->
            <path d="M34 42 Q38 12 60 10 Q82 12 86 42 Q72 54 60 54 Q48 54 34 42 Z" fill="url(#sl-cloak)" stroke="hsl(146, 56%, 54%)" stroke-width="1.9" />
            <path d="M41 21 Q60 12 79 21" stroke="hsla(146, 92%, 82%, 0.55)" stroke-width="1.7" fill="none" />
            <!-- Curved hunter skull-horns -->
            <path d="M47 21 Q35 6 29 16 Q37 26 47 29 Z" fill="url(#sl-bone)" stroke="hsl(160, 26%, 20%)" stroke-width="1.3" />
            <path d="M73 21 Q85 6 91 16 Q83 26 73 29 Z" fill="url(#sl-bone)" stroke="hsl(160, 26%, 20%)" stroke-width="1.3" />
            <!-- Detailed Nemesis-style bone hunter skull mask -->
            <path d="M44 24 Q60 16 76 24 L73 43 Q66 50 60 49 Q54 50 47 43 Z" fill="url(#sl-bone)" stroke="hsl(164, 30%, 16%)" stroke-width="1.8" />
            <path d="M48 24 Q60 19 72 24" stroke="hsla(50, 90%, 98%, 0.7)" stroke-width="1.3" fill="none" />
            <path d="M60 19 L58 26 L61 28" stroke="hsl(164, 24%, 34%)" stroke-width="1.1" fill="none" opacity="0.65" />
            <!-- Eye sockets & piercing emerald slit glow -->
            <path d="M47 32 L58 34 L50 39 Z" fill="hsl(166, 52%, 10%)" />
            <path d="M73 32 L62 34 L70 39 Z" fill="hsl(166, 52%, 10%)" />
            <path d="M49 33 L56 35 L51 37.5 Z" fill="hsl(136, 100%, 64%)" class="svg-pulse" />
            <path d="M71 33 L64 35 L69 37.5 Z" fill="hsl(136, 100%, 64%)" class="svg-pulse" />
            <path d="M58 39 L60 43 L62 39 Z" fill="hsl(164, 34%, 22%)" />
            <path d="M53 45 L55 48 M58 45 L58 49 M62 45 L62 49 M66 45 L65 48" stroke="hsl(164, 28%, 26%)" stroke-width="1.2" />
          </g>
          <!-- Left curved kris dagger dripping venom with blade sheen -->
          <path d="M10 58 Q21 42 39 55 L31 65 Q21 58 10 58 Z" fill="url(#sl-blade)" stroke="hsl(164, 34%, 20%)" stroke-width="1.4" />
          <path d="M12 57 Q22 48 34 55" stroke="url(#sl-venom)" stroke-width="2.6" stroke-linecap="round" fill="none" />
          <path d="M15 54 Q23 47 32 52" stroke="hsla(0,0%,100%,0.7)" stroke-width="1" stroke-linecap="round" fill="none" />
          <path d="M31 62 L38 68" stroke="hsl(32, 46%, 44%)" stroke-width="3.2" stroke-linecap="round" />
          <path d="M16 64 Q14 70 17 72 Q20 70 16 64 Z" fill="url(#sl-venom)" class="svg-float" />
          <!-- Right curved venom kris -->
          <path d="M110 46 Q97 32 81 53 L89 61 Q99 52 110 46 Z" fill="url(#sl-blade)" stroke="hsl(164, 34%, 20%)" stroke-width="1.4" />
          <path d="M107 46 Q97 40 87 51" stroke="url(#sl-venom)" stroke-width="2.6" stroke-linecap="round" fill="none" />
          <path d="M104 43 Q96 38 88 47" stroke="hsla(0,0%,100%,0.65)" stroke-width="1" stroke-linecap="round" fill="none" />
          <path d="M88 58 L81 65" stroke="hsl(32, 46%, 44%)" stroke-width="3.2" stroke-linecap="round" />
          <path d="M101 56 Q99 63 102 65 Q105 63 101 56 Z" fill="url(#sl-venom)" class="svg-float" />
          <!-- Floating venom mist motes -->
          <circle cx="14" cy="40" r="1.8" fill="hsl(134, 100%, 68%)" opacity="0.78" class="svg-float" />
          <circle cx="106" cy="74" r="1.7" fill="hsl(148, 100%, 70%)" opacity="0.72" class="svg-float" />
        </svg>
      `;

    case 'watcher':
      return `
        <svg viewBox="0 0 120 120" class="unit-svg hero-svg" aria-hidden="true">
          <defs>
            <radialGradient id="wt-aura" cx="52%" cy="50%" r="50%">
              <stop offset="0%" stop-color="hsla(286, 86%, 60%, 0.3)" />
              <stop offset="65%" stop-color="hsla(266, 72%, 34%, 0.12)" />
              <stop offset="100%" stop-color="hsla(0, 0%, 0%, 0)" />
            </radialGradient>
            <linearGradient id="wt-robe" x1="0.1" y1="0" x2="0.9" y2="1">
              <stop offset="0%" stop-color="hsl(278, 56%, 46%)" />
              <stop offset="52%" stop-color="hsl(270, 52%, 28%)" />
              <stop offset="100%" stop-color="hsl(262, 56%, 13%)" />
            </linearGradient>
            <linearGradient id="wt-sash" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="hsl(48, 96%, 76%)" />
              <stop offset="55%" stop-color="hsl(38, 86%, 54%)" />
              <stop offset="100%" stop-color="hsl(28, 72%, 34%)" />
            </linearGradient>
            <linearGradient id="wt-staff" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="hsl(48, 96%, 78%)" />
              <stop offset="55%" stop-color="hsl(34, 68%, 48%)" />
              <stop offset="100%" stop-color="hsl(24, 52%, 24%)" />
            </linearGradient>
            <linearGradient id="wt-silk" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="hsl(46, 48%, 94%)" />
              <stop offset="100%" stop-color="hsl(36, 28%, 70%)" />
            </linearGradient>
          </defs>
          <circle cx="60" cy="58" r="52" fill="url(#wt-aura)" class="svg-pulse" />
          <ellipse cx="60" cy="109" rx="39" ry="7" fill="hsla(0,0%,0%,0.54)" />
          <ellipse cx="60" cy="109" rx="44" ry="8.5" fill="none" stroke="hsla(46, 96%, 72%, 0.45)" stroke-width="1.2" stroke-dasharray="5 4" />
          <!-- Sacred mandala halo behind head -->
          <g class="svg-spin-slow">
            <circle cx="60" cy="36" r="28" fill="none" stroke="hsla(46, 94%, 72%, 0.36)" stroke-width="1.3" stroke-dasharray="4 4" />
            <circle cx="60" cy="36" r="22" fill="none" stroke="hsla(292, 90%, 74%, 0.24)" stroke-width="1" />
            <polygon points="60,8 63,16 57,16" fill="hsla(48, 98%, 76%, 0.55)" />
            <polygon points="60,64 63,56 57,56" fill="hsla(48, 98%, 76%, 0.4)" />
            <polygon points="32,36 40,33 40,39" fill="hsla(48, 98%, 76%, 0.48)" />
            <polygon points="88,36 80,33 80,39" fill="hsla(48, 98%, 76%, 0.48)" />
          </g>
          <!-- Orbiting stance talismans: Calm (cyan), Divinity (gold), Wrath (crimson) -->
          <g class="svg-float">
            <circle cx="19" cy="44" r="6.5" fill="hsla(198, 92%, 64%, 0.24)" stroke="hsl(194, 96%, 72%)" stroke-width="1.5" />
            <polygon points="19,39.5 22.5,44 19,48.5 15.5,44" fill="hsl(194, 100%, 84%)" />
            <circle cx="24" cy="21" r="5.2" fill="hsla(46, 98%, 68%, 0.28)" stroke="hsl(46, 98%, 74%)" stroke-width="1.4" />
            <circle cx="24" cy="21" r="2.2" fill="hsl(50, 100%, 90%)" />
            <circle cx="101" cy="28" r="5.6" fill="hsla(352, 92%, 58%, 0.26)" stroke="hsl(352, 94%, 68%)" stroke-width="1.4" />
            <polygon points="101,24 104,28 101,32 98,28" fill="hsl(10, 100%, 76%)" />
          </g>
          <g class="svg-breathe">
            <!-- Flowing amethyst robe & wide monastic sleeves -->
            <path d="M35 46 Q17 68 22 103 L47 99 L60 106 L74 99 L96 103 Q93 68 79 46 Z" fill="url(#wt-robe)" stroke="hsl(284, 62%, 62%)" stroke-width="1.8" />
            <path d="M33 64 Q30 82 32 99 M85 64 Q88 82 86 99" stroke="hsla(0,0%,0%,0.34)" stroke-width="2" fill="none" />
            <path d="M38 48 Q60 41 78 48" stroke="hsla(292, 92%, 86%, 0.52)" stroke-width="1.6" fill="none" />
            <!-- Inner tunic, brocade sash & prayer-bead belt -->
            <path d="M44 48 Q60 43 74 48 L71 99 L47 99 Z" fill="hsl(266, 42%, 12%)" />
            <path d="M43 49 L75 68 L71 77 L45 58 Z" fill="url(#wt-sash)" stroke="hsl(32, 62%, 32%)" stroke-width="0.9" />
            <path d="M46 72 L73 72 L70 80 L48 80 Z" fill="hsl(338, 76%, 48%)" stroke="url(#wt-sash)" stroke-width="1.1" />
            <path d="M54 80 L51 98 M66 80 L69 98" stroke="url(#wt-sash)" stroke-width="2.2" stroke-linecap="round" />
            <circle cx="51" cy="76" r="2" fill="hsl(48, 96%, 78%)" /><circle cx="60" cy="76" r="2.4" fill="hsl(48, 96%, 82%)" /><circle cx="69" cy="76" r="2" fill="hsl(48, 96%, 78%)" />
            <!-- Hood & cowl -->
            <path d="M37 44 Q41 14 60 11 Q79 14 83 44 Q71 53 60 53 Q49 53 37 44 Z" fill="url(#wt-robe)" stroke="hsl(286, 64%, 66%)" stroke-width="1.8" />
            <path d="M44 20 Q60 13 76 20" stroke="hsla(296, 94%, 86%, 0.55)" stroke-width="1.6" fill="none" />
            <!-- Face & iconic embroidered silk blindfold -->
            <ellipse cx="60" cy="34" rx="13" ry="14" fill="hsl(30, 36%, 78%)" stroke="hsl(26, 24%, 42%)" stroke-width="1" />
            <path d="M45 29 Q60 25 75 29 L74 38 Q60 40 46 38 Z" fill="url(#wt-silk)" stroke="hsl(278, 52%, 48%)" stroke-width="1.4" />
            <!-- Windswept blindfold silk tails -->
            <path d="M45 31 Q30 34 21 43" stroke="url(#wt-silk)" stroke-width="3.2" stroke-linecap="round" fill="none" />
            <path d="M46 36 Q32 41 26 51" stroke="hsl(42, 34%, 76%)" stroke-width="2.2" stroke-linecap="round" fill="none" />
            <!-- Luminous Third-Eye lotus sigil -->
            <ellipse cx="60" cy="33" rx="6.5" ry="4.4" fill="hsla(294, 96%, 68%, 0.28)" class="svg-pulse" />
            <path d="M60 27.5 L65 33 L60 38.5 L55 33 Z" fill="hsl(294, 96%, 72%)" stroke="hsl(48, 100%, 82%)" stroke-width="1.2" />
            <circle cx="60" cy="33" r="1.8" fill="hsl(50, 100%, 92%)" />
          </g>
          <!-- Ornate gilded lotus martial staff with swirling mantra ribbon -->
          <path d="M98 30 Q107 48 92 64 Q82 76 96 90" fill="none" stroke="hsla(294, 94%, 74%, 0.55)" stroke-width="1.8" stroke-linecap="round" class="svg-float" />
          <line x1="95" y1="19" x2="84" y2="103" stroke="url(#wt-staff)" stroke-width="4.4" stroke-linecap="round" />
          <line x1="94" y1="22" x2="83.5" y2="100" stroke="hsla(50, 100%, 92%, 0.58)" stroke-width="1.3" />
          <path d="M95 9 Q106 16 101 27 Q95 22 95 9 Z" fill="hsl(294, 90%, 72%)" stroke="hsl(46, 98%, 74%)" stroke-width="1.3" />
          <path d="M95 9 Q84 16 89 27 Q95 22 95 9 Z" fill="hsl(294, 90%, 72%)" stroke="hsl(46, 98%, 74%)" stroke-width="1.3" />
          <circle cx="95" cy="20" r="5" fill="url(#wt-sash)" stroke="hsl(294, 88%, 76%)" stroke-width="1.2" />
          <circle cx="95" cy="20" r="2" fill="hsl(52, 100%, 94%)" />
          <circle cx="88" cy="35" r="2.2" fill="hsl(48, 96%, 76%)" />
          <circle cx="96" cy="37" r="2" fill="hsl(48, 96%, 76%)" />
        </svg>
      `;

    case 'defect':
      return `
        <svg viewBox="0 0 120 120" class="unit-svg hero-svg" aria-hidden="true">
          <defs>
            <radialGradient id="df-aura" cx="50%" cy="52%" r="48%">
              <stop offset="0%" stop-color="hsla(198, 96%, 56%, 0.32)" />
              <stop offset="65%" stop-color="hsla(216, 80%, 34%, 0.12)" />
              <stop offset="100%" stop-color="hsla(0, 0%, 0%, 0)" />
            </radialGradient>
            <linearGradient id="df-hull" x1="0.1" y1="0" x2="0.9" y2="1">
              <stop offset="0%" stop-color="hsl(206, 46%, 52%)" />
              <stop offset="50%" stop-color="hsl(214, 48%, 32%)" />
              <stop offset="100%" stop-color="hsl(222, 54%, 14%)" />
            </linearGradient>
            <linearGradient id="df-cape" x1="0" y1="0" x2="0.6" y2="1">
              <stop offset="0%" stop-color="hsl(28, 42%, 34%)" />
              <stop offset="58%" stop-color="hsl(22, 38%, 20%)" />
              <stop offset="100%" stop-color="hsl(18, 42%, 10%)" />
            </linearGradient>
            <linearGradient id="df-brass" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="hsl(46, 86%, 76%)" />
              <stop offset="55%" stop-color="hsl(36, 66%, 48%)" />
              <stop offset="100%" stop-color="hsl(26, 56%, 24%)" />
            </linearGradient>
            <radialGradient id="df-core" cx="44%" cy="40%" r="58%">
              <stop offset="0%" stop-color="hsl(52, 100%, 96%)" />
              <stop offset="42%" stop-color="hsl(190, 100%, 72%)" />
              <stop offset="100%" stop-color="hsl(210, 96%, 44%)" />
            </radialGradient>
          </defs>
          <circle cx="60" cy="60" r="52" fill="url(#df-aura)" class="svg-pulse" />
          <ellipse cx="60" cy="109" rx="39" ry="7" fill="hsla(0,0%,0%,0.54)" />
          <ellipse cx="60" cy="109" rx="44" ry="8.5" fill="none" stroke="hsla(196, 98%, 62%, 0.46)" stroke-width="1.2" stroke-dasharray="6 5" />
          <!-- Tattered mechanical shroud & hanging cables -->
          <path d="M34 48 Q16 70 19 102 L34 97 L43 104 L55 98 L46 48 Z" fill="url(#df-cape)" stroke="hsl(36, 54%, 48%)" stroke-width="1.2" />
          <path d="M84 48 Q98 68 95 100 L82 96 L74 103 L66 96 L74 48 Z" fill="url(#df-cape)" stroke="hsl(36, 48%, 42%)" stroke-width="1.2" opacity="0.92" />
          <!-- Articulated steel legs -->
          <path d="M44 86 L54 86 L51 106 L41 105 Z" fill="url(#df-hull)" stroke="hsl(200, 62%, 62%)" stroke-width="1.3" />
          <path d="M66 86 L76 86 L79 105 L69 106 Z" fill="url(#df-hull)" stroke="hsl(200, 62%, 62%)" stroke-width="1.3" />
          <circle cx="48" cy="94" r="2.6" fill="url(#df-brass)" />
          <circle cx="72" cy="94" r="2.6" fill="url(#df-brass)" />
          <g class="svg-breathe">
            <!-- Riveted automaton torso & cracked core chamber -->
            <path d="M36 46 Q60 37 84 46 L78 88 Q60 94 42 88 Z" fill="url(#df-hull)" stroke="hsl(198, 72%, 68%)" stroke-width="1.8" />
            <path d="M40 50 Q60 43 80 50" stroke="hsla(192, 100%, 88%, 0.62)" stroke-width="1.5" fill="none" />
            <!-- Cracked glowing energy core in chest -->
            <circle cx="60" cy="64" r="12.5" fill="hsl(222, 62%, 12%)" stroke="url(#df-brass)" stroke-width="2" />
            <circle cx="60" cy="64" r="9.2" fill="url(#df-core)" class="svg-pulse" />
            <path d="M54 57 L60 64 L57 71 M66 59 L61 64 L66 69" stroke="hsl(220, 62%, 14%)" stroke-width="1.4" fill="none" stroke-linecap="round" />
            <!-- Exposed copper conduits & waist gear -->
            <path d="M42 78 Q60 83 78 78" stroke="url(#df-brass)" stroke-width="2.6" fill="none" />
            <circle cx="60" cy="81" r="3" fill="hsl(194, 100%, 74%)" stroke="hsl(220, 56%, 18%)" stroke-width="1" />
            <!-- Layered automaton shoulders & claw gauntlets -->
            <path d="M21 56 Q28 38 44 46 L40 65 Q27 66 21 56 Z" fill="url(#df-hull)" stroke="url(#df-brass)" stroke-width="1.5" />
            <path d="M99 56 Q92 38 76 46 L80 65 Q93 66 99 56 Z" fill="url(#df-hull)" stroke="url(#df-brass)" stroke-width="1.5" />
            <path d="M22 65 L14 82 L22 78 L20 88 L28 79 L32 66 Z" fill="url(#df-hull)" stroke="hsl(194, 88%, 68%)" stroke-width="1.2" />
            <path d="M98 65 L106 82 L98 78 L100 88 L92 79 L88 66 Z" fill="url(#df-hull)" stroke="hsl(194, 88%, 68%)" stroke-width="1.2" />
            <!-- Iconic Defect angular automaton head, antenna & glowing golden-cyan eye -->
            <path d="M44 21 Q60 11 76 21 L78 41 Q60 49 42 41 Z" fill="url(#df-hull)" stroke="hsl(198, 76%, 70%)" stroke-width="1.8" />
            <path d="M48 20 Q60 14 72 20" stroke="hsla(192, 100%, 92%, 0.72)" stroke-width="1.6" fill="none" />
            <!-- Head crest & fractured brow antenna -->
            <path d="M60 13 L60 6 M60 6 L66 10" stroke="url(#df-brass)" stroke-width="2" stroke-linecap="round" fill="none" />
            <circle cx="60" cy="6" r="2.2" fill="hsl(48, 100%, 76%)" class="svg-pulse" />
            <path d="M46 28 L74 28 L71 38 L49 38 Z" fill="hsl(224, 58%, 10%)" stroke="url(#df-brass)" stroke-width="1.2" />
            <!-- Single radiant golden optic lens with cyan halo -->
            <circle cx="60" cy="33" r="6.2" fill="hsla(46, 100%, 66%, 0.28)" class="svg-pulse" />
            <circle cx="60" cy="33" r="4.1" fill="hsl(48, 100%, 72%)" stroke="hsl(192, 100%, 80%)" stroke-width="1.1" />
            <circle cx="59" cy="32" r="1.5" fill="hsl(54, 100%, 98%)" />
          </g>
          <!-- Mini orbiting elemental orb motes (Lightning, Frost, Dark) -->
          <g class="svg-float">
            <circle cx="20" cy="32" r="6" fill="hsl(48, 100%, 64%)" stroke="hsl(54, 100%, 92%)" stroke-width="1.1" opacity="0.92" />
            <polygon points="21,28 17.5,32.5 20.5,32.5 19,36.5 22.8,31.5 20,31.5" fill="hsl(216, 78%, 22%)" />
          </g>
          <g class="svg-float">
            <circle cx="100" cy="30" r="6" fill="hsl(194, 98%, 68%)" stroke="hsl(188, 100%, 94%)" stroke-width="1.1" opacity="0.92" />
            <polygon points="100,26 103.5,30 100,34 96.5,30" fill="hsl(0, 0%, 100%)" opacity="0.88" />
          </g>
          <circle cx="104" cy="52" r="3.2" fill="hsl(278, 86%, 56%)" stroke="hsl(286, 100%, 82%)" stroke-width="0.9" opacity="0.85" class="svg-pulse" />
        </svg>
      `;

    case 'hermit':
      return `
        <svg viewBox="0 0 120 120" class="unit-svg hero-svg" aria-hidden="true">
          <defs>
            <radialGradient id="hm-aura" cx="50%" cy="54%" r="48%">
              <stop offset="0%" stop-color="hsla(36, 94%, 56%, 0.30)" />
              <stop offset="65%" stop-color="hsla(24, 76%, 30%, 0.12)" />
              <stop offset="100%" stop-color="hsla(0, 0%, 0%, 0)" />
            </radialGradient>
            <linearGradient id="hm-poncho" x1="0.1" y1="0" x2="0.9" y2="1">
              <stop offset="0%" stop-color="hsl(22, 54%, 38%)" />
              <stop offset="52%" stop-color="hsl(14, 48%, 23%)" />
              <stop offset="100%" stop-color="hsl(8, 44%, 11%)" />
            </linearGradient>
            <linearGradient id="hm-hat" x1="0.15" y1="0" x2="0.85" y2="1">
              <stop offset="0%" stop-color="hsl(28, 36%, 32%)" />
              <stop offset="55%" stop-color="hsl(22, 34%, 18%)" />
              <stop offset="100%" stop-color="hsl(16, 36%, 9%)" />
            </linearGradient>
            <linearGradient id="hm-brass" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="hsl(48, 96%, 78%)" />
              <stop offset="55%" stop-color="hsl(36, 84%, 52%)" />
              <stop offset="100%" stop-color="hsl(26, 68%, 26%)" />
            </linearGradient>
            <linearGradient id="hm-steel" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="hsl(212, 24%, 82%)" />
              <stop offset="52%" stop-color="hsl(214, 16%, 48%)" />
              <stop offset="100%" stop-color="hsl(218, 20%, 20%)" />
            </linearGradient>
          </defs>
          <circle cx="60" cy="60" r="52" fill="url(#hm-aura)" class="svg-pulse" />
          <ellipse cx="60" cy="109" rx="40" ry="7" fill="hsla(0,0%,0%,0.56)" />
          <ellipse cx="60" cy="109" rx="45" ry="8.5" fill="none" stroke="hsla(38, 96%, 60%, 0.44)" stroke-width="1.2" stroke-dasharray="6 5" />
          <!-- Faint Dead On golden crosshair halo behind gunslinger -->
          <g class="svg-spin-slow" opacity="0.46">
            <circle cx="60" cy="40" r="29" fill="none" stroke="hsl(42, 96%, 68%)" stroke-width="1.1" stroke-dasharray="6 5" />
            <line x1="60" y1="6" x2="60" y2="15" stroke="hsl(44, 100%, 74%)" stroke-width="1.4" />
            <line x1="60" y1="65" x2="60" y2="74" stroke="hsl(44, 100%, 74%)" stroke-width="1.4" />
            <line x1="26" y1="40" x2="35" y2="40" stroke="hsl(44, 100%, 74%)" stroke-width="1.4" />
            <line x1="85" y1="40" x2="94" y2="40" stroke="hsl(44, 100%, 74%)" stroke-width="1.4" />
          </g>
          <!-- Windswept crimson outlaw scarf -->
          <path d="M73 43 Q96 42 108 55 Q95 57 90 66 Q80 56 71 54 Z" fill="hsl(4, 62%, 34%)" stroke="hsl(32, 76%, 56%)" stroke-width="1.2" class="svg-float" />
          <!-- Boots & long duster coattails -->
          <path d="M43 86 L54 86 L52 106 L40 105 Z" fill="hsl(22, 34%, 18%)" stroke="hsl(32, 44%, 42%)" stroke-width="1.3" />
          <path d="M66 86 L77 86 L80 105 L68 106 Z" fill="hsl(22, 34%, 18%)" stroke="hsl(32, 44%, 42%)" stroke-width="1.3" />
          <path d="M35 50 Q18 74 22 104 L41 98 L49 103 L58 96 L46 50 Z" fill="hsl(20, 36%, 15%)" stroke="hsl(32, 48%, 38%)" stroke-width="1.2" />
          <path d="M85 50 Q98 72 95 103 L79 98 L72 103 L64 96 L74 50 Z" fill="hsl(20, 36%, 15%)" stroke="hsl(32, 48%, 38%)" stroke-width="1.2" />
          <g class="svg-breathe">
            <!-- Rugged frontier poncho & woven trim -->
            <path d="M30 48 Q60 36 90 48 L84 84 Q60 95 36 84 Z" fill="url(#hm-poncho)" stroke="hsl(36, 72%, 58%)" stroke-width="1.8" />
            <path d="M36 74 L44 79 L52 74 L60 79 L68 74 L76 79 L84 74" fill="none" stroke="url(#hm-brass)" stroke-width="1.7" stroke-linejoin="round" />
            <!-- Cross-chest cartridge bandolier & glowing locket -->
            <path d="M41 47 L79 78" stroke="hsl(24, 36%, 18%)" stroke-width="5.2" stroke-linecap="round" />
            <rect x="46" y="49" width="3.2" height="6.8" rx="1" transform="rotate(-40 48 52)" fill="url(#hm-brass)" />
            <rect x="53" y="55" width="3.2" height="6.8" rx="1" transform="rotate(-40 55 58)" fill="url(#hm-brass)" />
            <rect x="60" y="61" width="3.2" height="6.8" rx="1" transform="rotate(-40 62 64)" fill="url(#hm-brass)" />
            <rect x="67" y="67" width="3.2" height="6.8" rx="1" transform="rotate(-40 69 70)" fill="url(#hm-brass)" />
            <circle cx="52" cy="67" r="4.2" fill="hsl(280, 36%, 18%)" stroke="url(#hm-brass)" stroke-width="1.4" />
            <circle cx="52" cy="67" r="1.8" fill="hsl(44, 100%, 74%)" class="svg-pulse" />
            <!-- Shadowed face & crimson outlaw bandana -->
            <path d="M46 31 L74 31 L71 48 Q60 54 49 48 Z" fill="hsl(24, 32%, 10%)" stroke="hsl(30, 42%, 34%)" stroke-width="1.2" />
            <path d="M47 40 Q60 44 73 40 L71 50 Q60 55 49 50 Z" fill="hsl(4, 58%, 30%)" stroke="hsl(34, 72%, 52%)" stroke-width="1.1" />
            <!-- Piercing amber gunslinger eyes beneath hat brim -->
            <path d="M51 35 L58 36.6 L52 38.2 Z" fill="hsl(44, 100%, 72%)" class="svg-pulse" />
            <path d="M69 35 L62 36.6 L68 38.2 Z" fill="hsl(44, 100%, 72%)" class="svg-pulse" />
            <!-- Wide-brimmed weathered frontier hat with brass band -->
            <path d="M24 31 Q60 21 96 31 Q60 39 24 31 Z" fill="url(#hm-hat)" stroke="hsl(36, 62%, 52%)" stroke-width="1.6" />
            <path d="M41 29 L45 14 Q60 9 75 14 L79 29 Q60 33 41 29 Z" fill="url(#hm-hat)" stroke="hsl(36, 56%, 48%)" stroke-width="1.5" />
            <path d="M42 26 Q60 30 78 26" fill="none" stroke="url(#hm-brass)" stroke-width="2.6" stroke-linecap="round" />
            <path d="M46 16 Q60 12 74 16" fill="none" stroke="hsla(44, 86%, 84%, 0.45)" stroke-width="1.2" />
          </g>
          <!-- Raised six-shooter revolver with smoking amber barrel -->
          <g>
            <path d="M84 57 L110 51 L111 56 L92 61 L88 69 L82 67 Z" fill="url(#hm-steel)" stroke="hsl(214, 24%, 20%)" stroke-width="1.3" stroke-linejoin="round" />
            <circle cx="91" cy="59" r="3.4" fill="hsl(216, 20%, 30%)" stroke="url(#hm-brass)" stroke-width="1.1" />
            <path d="M84 65 L79 75 L84 77 L89 67 Z" fill="hsl(22, 48%, 26%)" stroke="hsl(36, 64%, 48%)" stroke-width="1" />
            <!-- Muzzle spark & drifting gunsmoke wisps -->
            <circle cx="112" cy="53" r="3.2" fill="hsl(44, 100%, 76%)" opacity="0.88" class="svg-pulse" />
            <path d="M113 49 Q116 40 109 35 Q115 31 112 24" fill="none" stroke="hsla(36, 36%, 82%, 0.52)" stroke-width="1.8" stroke-linecap="round" class="svg-float" />
          </g>
          <!-- Left gloved hand poised on holster + amber dust sparks -->
          <path d="M15 62 L33 56 L36 62 L23 68 Z" fill="url(#hm-steel)" stroke="hsl(214, 24%, 20%)" stroke-width="1.2" />
          <circle cx="17" cy="46" r="1.9" fill="hsl(40, 100%, 72%)" opacity="0.82" class="svg-float" />
          <circle cx="104" cy="76" r="1.8" fill="hsl(32, 100%, 66%)" opacity="0.78" class="svg-float" />
        </svg>
      `;

    case 'regent':
      return `
        <svg viewBox="0 0 120 120" class="unit-svg hero-svg" aria-hidden="true">
          <defs>
            <radialGradient id="rg-aura" cx="50%" cy="52%" r="48%">
              <stop offset="0%" stop-color="hsla(214, 96%, 64%, 0.34)" />
              <stop offset="56%" stop-color="hsla(44, 96%, 60%, 0.14)" />
              <stop offset="100%" stop-color="hsla(236, 70%, 14%, 0)" />
            </radialGradient>
            <linearGradient id="rg-mantle" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="hsl(228, 66%, 34%)" />
              <stop offset="100%" stop-color="hsl(240, 62%, 14%)" />
            </linearGradient>
            <linearGradient id="rg-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="hsl(50, 100%, 84%)" />
              <stop offset="55%" stop-color="hsl(42, 94%, 58%)" />
              <stop offset="100%" stop-color="hsl(32, 82%, 38%)" />
            </linearGradient>
            <linearGradient id="rg-blade" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stop-color="hsl(210, 98%, 68%)" />
              <stop offset="55%" stop-color="hsl(48, 100%, 86%)" />
              <stop offset="100%" stop-color="hsl(54, 100%, 96%)" />
            </linearGradient>
          </defs>
          <ellipse cx="60" cy="64" rx="46" ry="44" fill="url(#rg-aura)" />
          <ellipse cx="60" cy="107" rx="34" ry="7.5" fill="rgba(0,0,0,0.44)" />
          <!-- Starlight royal cloak flowing behind -->
          <path d="M24 103 L35 50 Q60 40 85 50 L96 103 Q60 112 24 103 Z" fill="url(#rg-mantle)" stroke="url(#rg-gold)" stroke-width="1.8" stroke-linejoin="round" />
          <path d="M38 56 Q60 66 82 56 L77 101 Q60 106 43 101 Z" fill="hsl(232, 58%, 22%)" stroke="hsla(46, 94%, 72%, 0.55)" stroke-width="1.2" />
          <!-- Star speckles on cloak -->
          <circle cx="34" cy="86" r="1.4" fill="hsl(48, 100%, 84%)" opacity="0.85" />
          <circle cx="86" cy="84" r="1.5" fill="hsl(206, 100%, 84%)" opacity="0.85" />
          <circle cx="44" cy="94" r="1.2" fill="hsl(206, 100%, 84%)" opacity="0.72" />
          <circle cx="76" cy="92" r="1.3" fill="hsl(48, 100%, 84%)" opacity="0.78" />
          <!-- Royal pauldrons & star medallion -->
          <path d="M29 52 Q42 44 52 54 L46 65 Q34 62 29 52 Z" fill="url(#rg-gold)" stroke="hsl(32, 74%, 30%)" stroke-width="1.2" />
          <path d="M91 52 Q78 44 68 54 L74 65 Q86 62 91 52 Z" fill="url(#rg-gold)" stroke="hsl(32, 74%, 30%)" stroke-width="1.2" />
          <polygon points="60,55 63.5,63 72,66 63.5,69 60,77 56.5,69 48,66 56.5,63" fill="url(#rg-gold)" stroke="hsl(54, 100%, 94%)" stroke-width="1" />
          <circle cx="60" cy="66" r="2.4" fill="hsl(206, 100%, 82%)" />
          <!-- Regal crowned head -->
          <g class="svg-breathe">
            <ellipse cx="60" cy="38" rx="13" ry="14" fill="hsl(236, 48%, 16%)" stroke="url(#rg-gold)" stroke-width="1.5" />
            <path d="M51 36 L58 37.8 L52 39.4 Z" fill="hsl(204, 100%, 80%)" class="svg-pulse" />
            <path d="M69 36 L62 37.8 L68 39.4 Z" fill="hsl(204, 100%, 80%)" class="svg-pulse" />
            <!-- Celestial crown -->
            <path d="M44 29 L47 15 L54 23 L60 11 L66 23 L73 15 L76 29 Z" fill="url(#rg-gold)" stroke="hsl(52, 100%, 90%)" stroke-width="1.3" stroke-linejoin="round" />
            <circle cx="60" cy="11" r="2.4" fill="hsl(204, 100%, 84%)" class="svg-pulse" />
          </g>
          <!-- Floating Sovereign Blade on right -->
          <g class="svg-float">
            <polygon points="103,18 107,23 88,68 82,64" fill="url(#rg-blade)" stroke="hsl(50, 100%, 90%)" stroke-width="1.3" stroke-linejoin="round" />
            <line x1="85" y1="65" x2="104" y2="21" stroke="hsl(54, 100%, 98%)" stroke-width="1.1" opacity="0.88" />
            <path d="M77 62 L92 70 L89 74 L74 66 Z" fill="url(#rg-gold)" stroke="hsl(32, 74%, 30%)" stroke-width="1" />
            <line x1="82" y1="70" x2="77" y2="80" stroke="hsl(226, 68%, 42%)" stroke-width="3.2" stroke-linecap="round" />
            <circle cx="76" cy="81" r="2.6" fill="url(#rg-gold)" />
          </g>
          <!-- Orbiting celestial star on left -->
          <polygon points="21,34 23.6,41 30.5,43.5 23.6,46 21,53 18.4,46 11.5,43.5 18.4,41" fill="hsl(206, 100%, 80%)" stroke="hsl(52, 100%, 92%)" stroke-width="0.9" class="svg-pulse" />
          <circle cx="105" cy="54" r="2.1" fill="hsl(48, 100%, 84%)" opacity="0.85" class="svg-float" />
        </svg>
      `;

    default: {
      const enemySvg = getEnemySvg(artKey, mode);
      if (enemySvg) return enemySvg;
      return `
        <svg viewBox="0 0 120 120" class="unit-svg" aria-hidden="true">
          <circle cx="60" cy="60" r="36" fill="hsl(28, 20%, 32%)" stroke="hsl(36, 40%, 64%)" stroke-width="2" />
        </svg>
      `;
    }
  }
}

export function getOrbSvg(orbType, idSuffix = '') {
  let raw;
  switch (orbType) {
    case 'lightning':
      raw = `<svg viewBox="0 0 28 28" class="orb-svg orb-svg-lightning" data-orb-svg="lightning" aria-hidden="true"><defs><radialGradient id="orb-l-g" cx="38%" cy="32%" r="68%"><stop offset="0%" stop-color="hsl(54, 100%, 94%)"/><stop offset="48%" stop-color="hsl(46, 100%, 62%)"/><stop offset="100%" stop-color="hsl(204, 92%, 44%)"/></radialGradient></defs><circle cx="14" cy="14" r="12.2" fill="url(#orb-l-g)" stroke="hsl(50, 100%, 84%)" stroke-width="1.6"/><polygon points="15.8,5.4 9.6,15 13.8,15 11.8,22.6 18.8,12.6 14.6,12.6" fill="hsl(222, 68%, 16%)" stroke="hsl(54, 100%, 92%)" stroke-width="0.8" stroke-linejoin="round"/></svg>`;
      break;
    case 'frost':
      raw = `<svg viewBox="0 0 28 28" class="orb-svg orb-svg-frost" data-orb-svg="frost" aria-hidden="true"><defs><radialGradient id="orb-f-g" cx="38%" cy="32%" r="68%"><stop offset="0%" stop-color="hsl(190, 100%, 96%)"/><stop offset="52%" stop-color="hsl(196, 94%, 64%)"/><stop offset="100%" stop-color="hsl(216, 86%, 40%)"/></radialGradient></defs><circle cx="14" cy="14" r="12.2" fill="url(#orb-f-g)" stroke="hsl(188, 100%, 88%)" stroke-width="1.6"/><polygon points="14,5.4 19.6,14 14,22.6 8.4,14" fill="hsla(192, 100%, 96%, 0.72)" stroke="hsl(214, 78%, 28%)" stroke-width="1.1" stroke-linejoin="round"/><path d="M14 7.8 V20.2 M9.8 14 H18.2" stroke="hsl(212, 82%, 30%)" stroke-width="1.1" stroke-linecap="round"/></svg>`;
      break;
    case 'dark':
      raw = `<svg viewBox="0 0 28 28" class="orb-svg orb-svg-dark" data-orb-svg="dark" aria-hidden="true"><defs><radialGradient id="orb-d-g" cx="42%" cy="38%" r="66%"><stop offset="0%" stop-color="hsl(288, 92%, 64%)"/><stop offset="52%" stop-color="hsl(270, 78%, 28%)"/><stop offset="100%" stop-color="hsl(258, 72%, 9%)"/></radialGradient></defs><circle cx="14" cy="14" r="12.2" fill="url(#orb-d-g)" stroke="hsl(286, 94%, 74%)" stroke-width="1.6"/><circle cx="14" cy="14" r="5.6" fill="hsl(256, 72%, 8%)" stroke="hsl(292, 98%, 76%)" stroke-width="1.2"/><path d="M8.4 10.6 Q14 7.2 19.6 10.6 M8.4 17.4 Q14 20.8 19.6 17.4" fill="none" stroke="hsla(294, 100%, 84%, 0.72)" stroke-width="1.1" stroke-linecap="round"/></svg>`;
      break;
    case 'plasma':
      raw = `<svg viewBox="0 0 28 28" class="orb-svg orb-svg-plasma" data-orb-svg="plasma" aria-hidden="true"><defs><radialGradient id="orb-p-g" cx="40%" cy="36%" r="66%"><stop offset="0%" stop-color="hsl(54, 100%, 96%)"/><stop offset="44%" stop-color="hsl(36, 100%, 64%)"/><stop offset="82%" stop-color="hsl(188, 96%, 54%)"/><stop offset="100%" stop-color="hsl(214, 88%, 34%)"/></radialGradient></defs><circle cx="14" cy="14" r="12.2" fill="url(#orb-p-g)" stroke="hsl(48, 100%, 86%)" stroke-width="1.6"/><ellipse cx="14" cy="14" rx="9" ry="3.8" transform="rotate(-28 14 14)" fill="none" stroke="hsl(54, 100%, 94%)" stroke-width="1.2"/><ellipse cx="14" cy="14" rx="9" ry="3.8" transform="rotate(28 14 14)" fill="none" stroke="hsl(186, 100%, 86%)" stroke-width="1.2"/><circle cx="14" cy="14" r="2.8" fill="hsl(54, 100%, 98%)"/></svg>`;
      break;
    default:
      raw = `<svg viewBox="0 0 28 28" class="orb-svg orb-svg-empty" data-orb-svg="empty" aria-hidden="true"><circle cx="14" cy="14" r="11.2" fill="hsla(214, 34%, 14%, 0.45)" stroke="hsla(198, 72%, 64%, 0.48)" stroke-width="1.5" stroke-dasharray="3.2 2.6"/><circle cx="14" cy="14" r="3.4" fill="hsla(198, 64%, 58%, 0.2)"/></svg>`;
      break;
  }
  return idSuffix ? scopeSvgIds(raw, idSuffix) : raw;
}

export function getNodeIconSvg(type) {
  switch (type) {
    case 'combat':
      // Normal combat: ink-stamped slime/monster silhouette
      return `<svg viewBox="0 0 24 24" width="20" height="20" data-node-icon="combat" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 7L7.5 4M15 7l1.5-3"/><path d="M4 18c0-5.2 3.4-9 8-9s8 3.8 8 9c-2.4 1.2-5 1.5-8 1.5S6.4 19.2 4 18z" fill="currentColor" fill-opacity="0.22"/><circle cx="9.2" cy="13.5" r="1.4" fill="currentColor" stroke="none"/><circle cx="14.8" cy="13.5" r="1.4" fill="currentColor" stroke="none"/><path d="M9.5 16.6q2.5 1.4 5 0"/></svg>`;
    case 'elite':
      // Elite enemy: horned demon skull emblem
      return `<svg viewBox="0 0 24 24" width="20" height="20" data-node-icon="elite" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 9C3.5 7.5 2.5 4.2 4 2.8c1.2 2 2.8 3.2 4.8 3.7"/><path d="M17.5 9c3-1.5 4-4.8 2.5-6.2-1.2 2-2.8 3.2-4.8 3.7"/><path d="M6 10.5c0-2.5 2.7-4.5 6-4.5s6 2 6 4.5v5.5c0 2.2-2.7 4-6 4s-6-1.8-6-4z" fill="currentColor" fill-opacity="0.26"/><path d="M8.5 11.8l2.5 1.2M15.5 11.8L13 13"/><path d="M8.8 18.5l1.2-2.6 1.2 2.4M15.2 18.5L14 15.9l-1.2 2.4"/></svg>`;
    case 'rest':
      // Rest site: campfire flame & crossed logs
      return `<svg viewBox="0 0 24 24" width="20" height="20" data-node-icon="rest" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c2.6 3.2 4.8 5.8 4.8 9a4.8 4.8 0 0 1-9.6 0C7.2 8.8 9.4 6.2 12 3z" fill="currentColor" fill-opacity="0.26"/><path d="M12 9.5c1.4 1.8 1.8 2.4 1.8 3.6a1.8 1.8 0 0 1-3.6 0c0-1.2.8-2.2 1.8-3.6z"/><path d="M4.5 20.5l15-3M4.5 17.5l15 3"/></svg>`;
    case 'shop':
      // Merchant shop: cinched coin pouch
      return `<svg viewBox="0 0 24 24" width="20" height="20" data-node-icon="shop" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3.5h6l-1.3 3.2h-3.4L9 3.5z" fill="currentColor" fill-opacity="0.2"/><path d="M6 12.2C6 8.8 8.7 6.7 12 6.7s6 2.1 6 5.5c0 4.4-2.2 7.8-6 7.8s-6-3.4-6-7.8z" fill="currentColor" fill-opacity="0.22"/><path d="M12 10.2v5.6M10.2 11.8c0-.9.8-1.4 1.8-1.4s1.8.5 1.8 1.3-.8 1.2-1.8 1.4-1.8.5-1.8 1.4.8 1.4 1.8 1.4 1.8-.5 1.8-1.4"/></svg>`;
    case 'event':
      // Unknown room: arcane diamond & bold hand-inked question mark
      return `<svg viewBox="0 0 24 24" width="20" height="20" data-node-icon="event" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12,2.5 21.5,12 12,21.5 2.5,12" fill="currentColor" fill-opacity="0.18"/><path d="M9.6 9.2a2.4 2.4 0 0 1 4.6.9c0 1.5-2.2 2-2.2 3.5"/><circle cx="12" cy="17.1" r="1.15" fill="currentColor" stroke="none"/></svg>`;
    case 'treasure':
      // Ancient treasure: banded chest with clasp
      return `<svg viewBox="0 0 24 24" width="20" height="20" data-node-icon="treasure" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 10.5C3.5 7.5 6.5 5.5 12 5.5s8.5 2 8.5 5H3.5z" fill="currentColor" fill-opacity="0.28"/><rect x="3.5" y="10.5" width="17" height="8.5" rx="1.8" fill="currentColor" fill-opacity="0.2"/><rect x="10.3" y="9.2" width="3.4" height="4" rx="0.8" fill="currentColor"/></svg>`;
    case 'boss':
      // Act boss: crowned crest emblem
      return `<svg viewBox="0 0 24 24" width="22" height="22" data-node-icon="boss" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5L6.5 4l3.5 3 2-4 2 4 3.5-3L20 9.5z" fill="currentColor" fill-opacity="0.3"/><path d="M5 9.5h14l-1.4 8.5L12 21l-5.6-3z" fill="currentColor" fill-opacity="0.22"/><circle cx="9.4" cy="14" r="1.35" fill="currentColor" stroke="none"/><circle cx="14.6" cy="14" r="1.35" fill="currentColor" stroke="none"/></svg>`;
    default:
      return '';
  }
}

export function getCardTypeIconSvg(cardType) {
  switch (cardType) {
    case 'attack':
      // 攻击牌：利剑图标 🗡
      return `<svg viewBox="0 0 16 16" width="13" height="13" class="card-type-icon" data-card-type-icon="attack" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.8 2.2L13.8 2.2 13.8 4.2 6.6 11.4 4.6 9.4z" fill="currentColor" fill-opacity="0.28"/><path d="M3.4 8.4l4.2 4.2"/><path d="M4.8 11.2L2.3 13.7"/></svg>`;
    case 'skill':
      // 技能牌：纹章护盾图标 🛡
      return `<svg viewBox="0 0 16 16" width="13" height="13" class="card-type-icon" data-card-type-icon="skill" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 1.8l5 2v4.1c0 3.3-2.1 5.4-5 6.5-2.9-1.1-5-3.2-5-6.5V3.8L8 1.8z" fill="currentColor" fill-opacity="0.24"/><path d="M8 4.8v6.2M5.8 7.4h4.4"/></svg>`;
    case 'power':
      // 能力牌：雷霆威能图标 ⚡
      return `<svg viewBox="0 0 16 16" width="13" height="13" class="card-type-icon" data-card-type-icon="power" fill="currentColor" fill-opacity="0.3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="9.2,1.6 3.8,8.8 7.8,8.8 6.8,14.4 12.2,7.2 8.2,7.2"/></svg>`;
    case 'status':
      // 状态牌：暗蚀咒印图标
      return `<svg viewBox="0 0 16 16" width="13" height="13" class="card-type-icon" data-card-type-icon="status" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4"/></svg>`;
    case 'curse':
      // 诅咒牌：深渊骷髅咒印图标
      return `<svg viewBox="0 0 16 16" width="13" height="13" class="card-type-icon" data-card-type-icon="curse" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.2 8.2a3.8 3.8 0 1 1 7.6 0c0 1.4-.6 2.3-1.3 2.9v2.1H5.5v-2.1c-.7-.6-1.3-1.5-1.3-2.9z" fill="currentColor" fill-opacity="0.26"/><circle cx="6.6" cy="7.8" r="0.8" fill="currentColor"/><circle cx="9.4" cy="7.8" r="0.8" fill="currentColor"/></svg>`;
    default:
      return '';
  }
}

export function getIntentIconSvg(intentType) {
  if (intentType && intentType.startsWith('attack')) {
    return `<svg viewBox="0 0 20 20" width="16" height="16" data-intent-icon="attack" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M14 3l3 3-9 9H5v-3l9-9z"/><path d="M3 17l3-3"/></svg>`;
  }
  if (intentType === 'defend' || intentType === 'defend_buff' || intentType === 'defend_debuff') {
    return `<svg viewBox="0 0 20 20" width="16" height="16" data-intent-icon="defend" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M10 2l6 2.5v5c0 4.2-2.6 6.9-6 8.5-3.4-1.6-6-4.3-6-8.5v-5L10 2z"/></svg>`;
  }
  if (intentType === 'buff') {
    return `<svg viewBox="0 0 20 20" width="16" height="16" data-intent-icon="buff" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M10 16V4M5 9l5-5 5 5"/></svg>`;
  }
  if (intentType === 'stun') {
    return `<svg viewBox="0 0 20 20" width="16" height="16" data-intent-icon="stun" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="10" cy="10.5" rx="7" ry="3.2" transform="rotate(-18 10 10.5)" stroke-opacity="0.72"/><path d="M10 3l.8 2.1L13 6l-2.2.8L10 9l-.8-2.2L7 6l2.2-.9z" fill="currentColor" fill-opacity="0.85" stroke="none"/><circle cx="15.8" cy="12.2" r="1.3" fill="currentColor" stroke="none"/><circle cx="4.5" cy="13.2" r="1.1" fill="currentColor" stroke="none"/></svg>`;
  }
  if (intentType === 'sleep') {
    return `<svg viewBox="0 0 20 20" width="16" height="16" data-intent-icon="sleep" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.8 13.4A5.8 5.8 0 0 1 6.6 6.2a5.8 5.8 0 1 0 7.2 7.2z" fill="currentColor" fill-opacity="0.22"/><path d="M12.2 4.2h3.4l-3.4 3.4h3.4"/></svg>`;
  }
  if (intentType === 'unknown') {
    return `<svg viewBox="0 0 20 20" width="16" height="16" data-intent-icon="unknown" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.4 7.4a2.8 2.8 0 1 1 4.4 2.3c-.9.6-1.8 1.2-1.8 2.4"/><circle cx="10" cy="15.4" r="1" fill="currentColor" stroke="none"/></svg>`;
  }
  return `<svg viewBox="0 0 20 20" width="16" height="16" data-intent-icon="debuff" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M7 7l6 6M13 7l-6 6"/></svg>`;
}

export function getLootIconSvg(kind) {
  switch (kind) {
    case 'gold':
      // 战利品金币：层叠闪烁金币与星芒
      return `<svg viewBox="0 0 28 28" width="28" height="28" data-loot-icon="gold" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <ellipse cx="11.5" cy="18.5" rx="7" ry="3.2" fill="currentColor" fill-opacity="0.28"/>
        <path d="M4.5 18.5v3.2c0 1.8 3.1 3.2 7 3.2s7-1.4 7-3.2v-3.2" fill="currentColor" fill-opacity="0.18"/>
        <ellipse cx="16.5" cy="12.5" rx="7" ry="3.2" fill="currentColor" fill-opacity="0.34"/>
        <path d="M9.5 12.5v3.2c0 1.8 3.1 3.2 7 3.2s7-1.4 7-3.2v-3.2" fill="currentColor" fill-opacity="0.22"/>
        <ellipse cx="14" cy="7.2" rx="6.5" ry="2.9" fill="currentColor" fill-opacity="0.42"/>
        <path d="M23.5 4.2v3.2M21.9 5.8h3.2" stroke-width="1.6"/>
      </svg>`;
    case 'relic':
      // 战利品遗物：镶宝远古圣徽与光环
      return `<svg viewBox="0 0 28 28" width="28" height="28" data-loot-icon="relic" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polygon points="14,2.8 20.5,8.2 18.2,17.2 9.8,17.2 7.5,8.2" fill="currentColor" fill-opacity="0.26"/>
        <polygon points="14,6.4 17.4,9.5 16.1,14.2 11.9,14.2 10.6,9.5" fill="currentColor" fill-opacity="0.45"/>
        <path d="M9.5 20.5h9l1.8 3.8H7.7l1.8-3.8z" fill="currentColor" fill-opacity="0.24"/>
        <path d="M14 17.2v3.3M4.2 11.5l2-0.5M23.8 11.5l-2-0.5"/>
      </svg>`;
    case 'potion':
      // 战利品药水：圆底炼金魔药瓶与气泡
      return `<svg viewBox="0 0 28 28" width="28" height="28" data-loot-icon="potion" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="11" y="3" width="6" height="3.2" rx="1" fill="currentColor" fill-opacity="0.38"/>
        <path d="M12 6.2v3.6l-5.6 7.8a6.2 6.2 0 0 0 5.1 9.7h5a6.2 6.2 0 0 0 5.1-9.7L16 9.8V6.2" fill="currentColor" fill-opacity="0.16"/>
        <path d="M6.8 17.5q3.6-1.8 7.2 0t7.2 0a5.8 5.8 0 0 1-5 6.8h-4.4a5.8 5.8 0 0 1-5-6.8z" fill="currentColor" fill-opacity="0.38"/>
        <circle cx="12" cy="20.5" r="1.1" fill="currentColor"/>
        <circle cx="16.2" cy="19.2" r="0.9" fill="currentColor"/>
      </svg>`;
    case 'chest':
      // 远古秘宝宝箱：镶金古铜宝箱与星芒
      return `<svg viewBox="0 0 28 28" width="28" height="28" data-loot-icon="chest" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4.5 11.5h19v11a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-11z" fill="currentColor" fill-opacity="0.22"/>
        <path d="M4 11.5V9.2C4 6.6 8.2 5 14 5s10 1.6 10 4.2v2.3H4z" fill="currentColor" fill-opacity="0.36"/>
        <path d="M10 5.6v18.9M18 5.6v18.9" stroke-opacity="0.65"/>
        <rect x="12" y="10.2" width="4" height="4.8" rx="1" fill="currentColor" fill-opacity="0.72"/>
        <path d="M23.5 3.4v2.8M22.1 4.8h2.8" stroke-width="1.5"/>
      </svg>`;
    default:
      return '';
  }
}

export function getVitalIconSvg(kind) {
  switch (kind) {
    case 'hp':
      return `<svg viewBox="0 0 20 20" width="16" height="16" class="vital-icon-svg" data-vital-icon="hp" aria-hidden="true">
        <defs>
          <radialGradient id="hud-vital-hp-grad" cx="38%" cy="32%" r="68%">
            <stop offset="0%" stop-color="hsl(6, 100%, 74%)" />
            <stop offset="55%" stop-color="hsl(356, 88%, 54%)" />
            <stop offset="100%" stop-color="hsl(346, 82%, 32%)" />
          </radialGradient>
        </defs>
        <path
          d="M10 17.6C9.6 17.6 3 13 3 7.6A3.9 3.9 0 0 1 10 5.1a3.9 3.9 0 0 1 7 2.5C17 13 10.4 17.6 10 17.6Z"
          fill="url(#hud-vital-hp-grad)"
          stroke="hsl(8, 92%, 78%)"
          stroke-width="1.2"
          stroke-linejoin="round"
        />
        <path d="M5.6 7.4a1.9 1.9 0 0 1 2.2-1.7" fill="none" stroke="hsla(0, 0%, 100%, 0.72)" stroke-width="1.3" stroke-linecap="round" />
      </svg>`;
    case 'gold':
      return `<svg viewBox="0 0 20 20" width="16" height="16" class="vital-icon-svg" data-vital-icon="gold" aria-hidden="true">
        <defs>
          <radialGradient id="hud-vital-gold-grad" cx="36%" cy="32%" r="68%">
            <stop offset="0%" stop-color="hsl(50, 100%, 82%)" />
            <stop offset="55%" stop-color="hsl(42, 92%, 56%)" />
            <stop offset="100%" stop-color="hsl(32, 76%, 32%)" />
          </radialGradient>
        </defs>
        <circle cx="10" cy="10" r="7.5" fill="url(#hud-vital-gold-grad)" stroke="hsl(48, 96%, 78%)" stroke-width="1.2" />
        <circle cx="10" cy="10" r="5" fill="none" stroke="hsl(28, 62%, 28%)" stroke-width="1.1" opacity="0.72" />
        <polygon points="10,6.6 12.6,10 10,13.4 7.4,10" fill="hsl(48, 100%, 84%)" stroke="hsl(28, 60%, 28%)" stroke-width="0.9" />
      </svg>`;
    default:
      return '';
  }
}

export function getKeyIconSvg(keyColor, { collected = true, size = 26 } = {}) {
  const palette = {
    ruby: {
      fill: 'hsl(352, 88%, 54%)',
      hi: 'hsl(12, 100%, 78%)',
      stroke: 'hsl(350, 92%, 72%)',
      glow: 'hsla(352, 92%, 56%, 0.45)',
    },
    emerald: {
      fill: 'hsl(148, 78%, 44%)',
      hi: 'hsl(136, 98%, 74%)',
      stroke: 'hsl(142, 92%, 68%)',
      glow: 'hsla(146, 92%, 52%, 0.45)',
    },
    sapphire: {
      fill: 'hsl(212, 88%, 54%)',
      hi: 'hsl(196, 100%, 78%)',
      stroke: 'hsl(206, 96%, 74%)',
      glow: 'hsla(210, 96%, 58%, 0.45)',
    },
  }[keyColor] || {
    fill: 'hsl(42, 84%, 56%)',
    hi: 'hsl(50, 100%, 82%)',
    stroke: 'hsl(44, 92%, 72%)',
    glow: 'hsla(42, 90%, 56%, 0.4)',
  };

  const dimFill = 'hsla(224, 14%, 22%, 0.65)';
  const dimStroke = 'hsla(224, 14%, 44%, 0.55)';
  const mainFill = collected ? palette.fill : dimFill;
  const mainStroke = collected ? palette.stroke : dimStroke;
  const innerHi = collected ? palette.hi : 'hsla(224, 12%, 34%, 0.4)';

  if (keyColor === 'ruby') {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="spire-key-svg key-ruby ${collected ? 'collected' : 'missing'}" data-key-icon="ruby" aria-hidden="true">
      <polygon points="12,2.4 20.4,9.6 17.2,21.2 6.8,21.2 3.6,9.6" fill="${mainFill}" stroke="${mainStroke}" stroke-width="1.5" stroke-linejoin="round"/>
      <polygon points="12,6.2 16.4,10.2 14.6,17.4 9.4,17.4 7.6,10.2" fill="${innerHi}" fill-opacity="${collected ? '0.45' : '0.2'}"/>
      <path d="M12 2.8 L12 20.6" stroke="${innerHi}" stroke-width="0.9" opacity="${collected ? '0.6' : '0.2'}"/>
    </svg>`;
  }
  if (keyColor === 'emerald') {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="spire-key-svg key-emerald ${collected ? 'collected' : 'missing'}" data-key-icon="emerald" aria-hidden="true">
      <polygon points="12,2.2 19.6,7.2 19.6,16.8 12,21.8 4.4,16.8 4.4,7.2" fill="${mainFill}" stroke="${mainStroke}" stroke-width="1.5" stroke-linejoin="round"/>
      <polygon points="12,5.8 16.2,8.8 16.2,15.2 12,18.2 7.8,15.2 7.8,8.8" fill="${innerHi}" fill-opacity="${collected ? '0.45' : '0.2'}"/>
      <path d="M8.5 12 H15.5" stroke="${innerHi}" stroke-width="1" opacity="${collected ? '0.65' : '0.2'}"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="spire-key-svg key-sapphire ${collected ? 'collected' : 'missing'}" data-key-icon="sapphire" aria-hidden="true">
    <polygon points="12,2.2 21,12 12,21.8 3,12" fill="${mainFill}" stroke="${mainStroke}" stroke-width="1.5" stroke-linejoin="round"/>
    <polygon points="12,6.4 16.8,12 12,17.6 7.2,12" fill="${innerHi}" fill-opacity="${collected ? '0.48' : '0.2'}"/>
    <circle cx="12" cy="12" r="1.8" fill="${innerHi}" opacity="${collected ? '0.9' : '0.25'}"/>
  </svg>`;
}

export function getKeysEmblemSvg(keys = {}) {
  const r = Boolean(keys?.ruby);
  const g = Boolean(keys?.emerald);
  const b = Boolean(keys?.sapphire);
  return `<svg viewBox="0 0 26 26" width="20" height="20" class="spire-keys-emblem ${r && g && b ? 'all-keys-lit' : ''}" data-keys-emblem="true" aria-hidden="true">
    <polygon points="13,2 22.8,7.8 22.8,18.2 13,24 3.2,18.2 3.2,7.8" fill="hsla(228, 22%, 12%, 0.85)" stroke="${r && g && b ? 'hsl(46, 96%, 72%)' : 'hsla(38, 30%, 54%, 0.55)'}" stroke-width="1.2"/>
    <polygon points="13,3.6 17.6,10.6 8.4,10.6" fill="${r ? 'hsl(352, 92%, 56%)' : 'hsla(224, 14%, 26%, 0.65)'}" stroke="${r ? 'hsl(12, 100%, 78%)' : 'hsla(224, 14%, 44%, 0.45)'}" stroke-width="0.9"/>
    <polygon points="5,17 12.2,12.2 12.2,21.8" fill="${g ? 'hsl(146, 82%, 46%)' : 'hsla(224, 14%, 26%, 0.65)'}" stroke="${g ? 'hsl(138, 98%, 74%)' : 'hsla(224, 14%, 44%, 0.45)'}" stroke-width="0.9"/>
    <polygon points="21,17 13.8,12.2 13.8,21.8" fill="${b ? 'hsl(210, 92%, 56%)' : 'hsla(224, 14%, 26%, 0.65)'}" stroke="${b ? 'hsl(196, 100%, 78%)' : 'hsla(224, 14%, 44%, 0.45)'}" stroke-width="0.9"/>
  </svg>`;
}

export function getUiIconSvg(name, { size = 18 } = {}) {
  const s = Number.isFinite(size) ? size : 18;
  const wrap = (inner) =>
    `<svg viewBox="0 0 24 24" width="${s}" height="${s}" class="ui-icon-svg ui-icon-${name}" data-ui-icon="${name}" fill="none" aria-hidden="true">${inner}</svg>`;

  switch (name) {
    case 'play':
      return wrap(
        `<path d="M7.5 5.2L19.2 12L7.5 18.8V5.2Z" fill="hsl(44, 92%, 72%)" stroke="hsl(36, 78%, 42%)" stroke-width="1.5" stroke-linejoin="round"/>
         <path d="M9 8.1L15.8 12L9 15.9V8.1Z" fill="hsl(48, 100%, 88%)" fill-opacity="0.45"/>`
      );
    case 'swords':
      return wrap(
        `<path d="M5 19L15.6 8.4L19.4 4.6L19.4 8.4L8.8 19" stroke="hsl(42, 86%, 76%)" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>
         <path d="M19 19L8.4 8.4L4.6 4.6L4.6 8.4L15.2 19" stroke="hsl(36, 74%, 64%)" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>
         <path d="M4.5 15.8L8.2 19.5M19.5 15.8L15.8 19.5" stroke="hsl(44, 96%, 72%)" stroke-width="1.8" stroke-linecap="round"/>
         <circle cx="12" cy="12" r="1.4" fill="hsl(46, 100%, 84%)"/>`
      );
    case 'daily':
      return wrap(
        `<circle cx="12" cy="12" r="7.4" fill="hsla(334, 62%, 34%, 0.42)" stroke="hsl(338, 86%, 74%)" stroke-width="1.6"/>
         <circle cx="12" cy="12" r="4.1" stroke="hsl(42, 92%, 76%)" stroke-width="1.2" stroke-dasharray="2.2 1.8"/>
         <path d="M12 2.4V5.2M12 18.8V21.6M2.4 12H5.2M18.8 12H21.6" stroke="hsl(44, 94%, 78%)" stroke-width="1.6" stroke-linecap="round"/>
         <polygon points="12,8.4 14.3,12 12,15.6 9.7,12" fill="hsl(46, 100%, 82%)"/>`
      );
    case 'key':
      return wrap(
        `<circle cx="8.2" cy="12" r="4.3" fill="hsla(176, 56%, 32%, 0.42)" stroke="hsl(174, 84%, 72%)" stroke-width="1.7"/>
         <circle cx="8.2" cy="12" r="1.6" fill="hsl(44, 96%, 78%)"/>
         <path d="M12.5 12H20.6M17.2 12V15.4M20.2 12V14.8" stroke="hsl(174, 86%, 74%)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
      );
    case 'trophy':
      return wrap(
        `<path d="M7.5 4.5H16.5V9.8C16.5 12.6 14.5 14.7 12 14.7C9.5 14.7 7.5 12.6 7.5 9.8V4.5Z" fill="hsla(40, 74%, 44%, 0.36)" stroke="hsl(42, 90%, 72%)" stroke-width="1.6" stroke-linejoin="round"/>
         <path d="M7.5 6.4H4.7C4.7 9.3 5.8 10.9 7.7 11.2M16.5 6.4H19.3C19.3 9.3 18.2 10.9 16.3 11.2" stroke="hsl(38, 82%, 64%)" stroke-width="1.5" stroke-linecap="round"/>
         <path d="M12 14.7V18.6M8.4 19.2H15.6" stroke="hsl(42, 88%, 72%)" stroke-width="1.7" stroke-linecap="round"/>`
      );
    case 'tome':
      return wrap(
        `<path d="M4.8 5.6C7.5 4.8 10.2 5.2 12 6.6C13.8 5.2 16.5 4.8 19.2 5.6V18.4C16.5 17.6 13.8 18 12 19.4C10.2 18 7.5 17.6 4.8 18.4V5.6Z" fill="hsla(214, 42%, 34%, 0.34)" stroke="hsl(38, 76%, 72%)" stroke-width="1.6" stroke-linejoin="round"/>
         <path d="M12 6.6V19.2" stroke="hsl(42, 86%, 68%)" stroke-width="1.5"/>
         <path d="M7.3 9.5H9.8M7.3 12.5H9.8M14.2 9.5H16.7M14.2 12.5H16.7" stroke="hsl(44, 72%, 82%)" stroke-width="1.3" stroke-linecap="round"/>`
      );
    case 'lantern':
      return wrap(
        `<path d="M9.5 4.5H14.5M12 2.8V4.5" stroke="hsl(40, 78%, 68%)" stroke-width="1.6" stroke-linecap="round"/>
         <path d="M8.2 6.4H15.8L17.1 14.8L14.8 18.2H9.2L6.9 14.8L8.2 6.4Z" fill="hsla(42, 86%, 48%, 0.28)" stroke="hsl(42, 92%, 74%)" stroke-width="1.6" stroke-linejoin="round"/>
         <path d="M12 9.2C13.3 10.8 13.4 12.5 12 14.2C10.6 12.5 10.7 10.8 12 9.2Z" fill="hsl(48, 100%, 80%)"/>
         <path d="M9.2 20.4H14.8" stroke="hsl(38, 74%, 64%)" stroke-width="1.6" stroke-linecap="round"/>`
      );
    case 'gear':
      return wrap(
        `<circle cx="12" cy="12" r="3.1" fill="hsla(210, 28%, 54%, 0.28)" stroke="hsl(38, 66%, 74%)" stroke-width="1.6"/>
         <path d="M12 3.2V5.6M12 18.4V20.8M3.2 12H5.6M18.4 12H20.8M5.8 5.8L7.5 7.5M16.5 16.5L18.2 18.2M18.2 5.8L16.5 7.5M7.5 16.5L5.8 18.2" stroke="hsl(38, 56%, 70%)" stroke-width="1.9" stroke-linecap="round"/>
         <circle cx="12" cy="12" r="6.3" stroke="hsl(38, 52%, 68%)" stroke-width="1.5"/>`
      );
    case 'deck':
      return wrap(
        `<rect x="5.2" y="5.4" width="9.8" height="13.8" rx="2" fill="hsla(34, 34%, 24%, 0.55)" stroke="hsl(38, 64%, 64%)" stroke-width="1.5"/>
         <rect x="9" y="3.8" width="9.8" height="13.8" rx="2" fill="hsla(26, 28%, 16%, 0.9)" stroke="hsl(42, 86%, 74%)" stroke-width="1.5"/>
         <polygon points="13.9,8.2 15.9,10.7 13.9,13.2 11.9,10.7" fill="hsl(44, 96%, 76%)"/>`
      );
    case 'map':
      return wrap(
        `<path d="M4.2 6.4L9.4 4.6L14.6 6.4L19.8 4.6V17.6L14.6 19.4L9.4 17.6L4.2 19.4V6.4Z" fill="hsla(36, 42%, 30%, 0.34)" stroke="hsl(40, 82%, 72%)" stroke-width="1.55" stroke-linejoin="round"/>
         <path d="M9.4 4.8V17.4M14.6 6.6V19.2" stroke="hsl(38, 60%, 60%)" stroke-width="1.2" stroke-dasharray="2 1.6"/>
         <path d="M6.8 14.8L11.6 11.5L16.8 9.2" stroke="hsl(46, 98%, 78%)" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>`
      );
    case 'seed':
      return wrap(
        `<path d="M12 19.5V10.5M12 12.2C12 8.2 15.2 5.6 19.2 5.8C19 9.8 16.2 12.4 12 12.2ZM12 14.5C12 11.2 9.2 9 5.5 9.2C5.7 12.6 8.3 14.7 12 14.5Z" fill="hsla(152, 62%, 38%, 0.36)" stroke="hsl(152, 76%, 68%)" stroke-width="1.55" stroke-linejoin="round" stroke-linecap="round"/>`
      );
    case 'restart':
      return wrap(
        `<path d="M6.2 9.4A6.8 6.8 0 1 1 6.4 15.4" stroke="hsl(40, 82%, 74%)" stroke-width="1.75" stroke-linecap="round"/>
         <path d="M5.6 5.4V9.8H10" stroke="hsl(44, 92%, 78%)" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>`
      );
    case 'new_run':
      return wrap(
        `<path d="M5.6 10.2A6.8 6.8 0 0 1 17.6 7.4M18.4 13.8A6.8 6.8 0 0 1 6.4 16.6" stroke="hsl(40, 82%, 74%)" stroke-width="1.7" stroke-linecap="round"/>
         <path d="M17.8 4.4V7.8H14.4M6.2 19.6V16.2H9.6" stroke="hsl(44, 92%, 78%)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`
      );
    case 'campfire':
      return wrap(
        `<path d="M12.2 3.4C14.8 6.6 17.6 9.3 17.6 13.1C17.6 16.2 15.1 18.6 12 18.6C8.9 18.6 6.4 16.2 6.4 13.1C6.4 10.6 7.8 8.6 9.4 7.1C9.4 9.1 10.4 9.8 10.8 9.8C10.5 7.4 11.2 5.1 12.2 3.4Z" fill="hsla(24, 94%, 54%, 0.42)" stroke="hsl(32, 98%, 68%)" stroke-width="1.6" stroke-linejoin="round"/>
         <path d="M12 11.2C13.4 12.6 14 13.8 14 15.1C14 16.4 13.1 17.3 12 17.3C10.9 17.3 10 16.4 10 15.1C10 13.8 10.8 12.6 12 11.2Z" fill="hsl(48, 100%, 80%)"/>
         <path d="M6.4 20.6L17.6 18.8M6.4 18.8L17.6 20.6" stroke="hsl(26, 48%, 54%)" stroke-width="1.7" stroke-linecap="round"/>`
      );
    case 'anvil':
      return wrap(
        `<path d="M4.2 8.2H18.4L19.8 10.6C17.4 11.2 16 12.3 15.6 13.8H9.2C8.6 12.2 6.6 11.2 4.2 10.8V8.2Z" fill="hsla(212, 24%, 44%, 0.42)" stroke="hsl(38, 72%, 74%)" stroke-width="1.6" stroke-linejoin="round"/>
         <path d="M9.6 13.8L8.4 17.8H16.4L15.2 13.8M6.4 19.6H18.4" stroke="hsl(40, 76%, 68%)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
         <path d="M12 3.2V5.6M9.4 4.2L10.6 5.8M14.6 4.2L13.4 5.8" stroke="hsl(46, 100%, 78%)" stroke-width="1.5" stroke-linecap="round"/>`
      );
    case 'music':
      return wrap(
        `<path d="M9.6 17.2V6.6L18.4 4.8V15.4" stroke="hsl(42, 88%, 74%)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
         <circle cx="7.4" cy="17.4" r="2.4" fill="hsla(42, 88%, 56%, 0.4)" stroke="hsl(44, 94%, 78%)" stroke-width="1.5"/>
         <circle cx="16.2" cy="15.6" r="2.4" fill="hsla(42, 88%, 56%, 0.4)" stroke="hsl(44, 94%, 78%)" stroke-width="1.5"/>`
      );
    case 'copy':
      return wrap(
        `<rect x="8.2" y="7.2" width="10.4" height="12.6" rx="2" fill="hsla(36, 36%, 24%, 0.48)" stroke="hsl(42, 84%, 74%)" stroke-width="1.55"/>
         <path d="M6.4 15.8H5.8C4.8 15.8 4.2 15.1 4.2 14.2V5.6C4.2 4.7 4.9 4 5.8 4H13.6C14.5 4 15.2 4.7 15.2 5.6V6.2" stroke="hsl(38, 62%, 62%)" stroke-width="1.5" stroke-linecap="round"/>`
      );
    case 'shield':
      return wrap(
        `<path d="M12 3.4L19 6.2V11.6C19 15.8 15.9 19.2 12 20.6C8.1 19.2 5 15.8 5 11.6V6.2L12 3.4Z" fill="hsla(176, 56%, 36%, 0.34)" stroke="hsl(174, 82%, 72%)" stroke-width="1.65" stroke-linejoin="round"/>
         <path d="M9.4 11.8L11.2 13.7L14.8 9.8" stroke="hsl(172, 94%, 84%)" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>`
      );
    case 'skull':
      return wrap(
        `<path d="M6.2 11.4C6.2 7.5 8.8 4.6 12 4.6C15.2 4.6 17.8 7.5 17.8 11.4C17.8 13.6 16.8 15.2 15.4 16.1V18.4C15.4 19 14.9 19.4 14.3 19.4H9.7C9.1 19.4 8.6 19 8.6 18.4V16.1C7.2 15.2 6.2 13.6 6.2 11.4Z" fill="hsla(8, 72%, 34%, 0.4)" stroke="hsl(32, 96%, 76%)" stroke-width="1.55" stroke-linejoin="round"/>
         <circle cx="9.7" cy="11.6" r="1.35" fill="hsl(42, 100%, 84%)"/>
         <circle cx="14.3" cy="11.6" r="1.35" fill="hsl(42, 100%, 84%)"/>
         <path d="M10.8 19.2V17.1M13.2 19.2V17.1" stroke="hsl(36, 86%, 72%)" stroke-width="1.3" stroke-linecap="round"/>`
      );
    default:
      return '';
  }
}

export function getCampfireSceneSvg() {
  return `<svg class="outpost-scene-svg campfire-scene-svg" viewBox="0 0 360 76" aria-hidden="true">
    <ellipse cx="180" cy="64" rx="116" ry="12" fill="hsla(24, 88%, 48%, 0.16)"/>
    <ellipse cx="180" cy="61" rx="64" ry="8" fill="hsla(28, 96%, 54%, 0.24)"/>
    <path d="M36 66 Q92 48 148 64 M212 64 Q268 48 324 66" stroke="hsla(32, 24%, 38%, 0.38)" stroke-width="1.4" fill="none"/>
    <g class="campfire-anvil-sil" opacity="0.72">
      <path d="M266 52 H296 L302 57 C295 58 291 60 290 63 H274 C273 60 269 58 264 57 Z" fill="hsla(220, 14%, 22%, 0.9)" stroke="hsla(38, 52%, 58%, 0.55)" stroke-width="1.1"/>
      <rect x="271" y="63" width="22" height="4" rx="1.2" fill="hsla(220, 14%, 18%, 0.95)"/>
    </g>
    <g class="campfire-stones" fill="hsla(28, 14%, 22%, 0.92)" stroke="hsla(34, 24%, 40%, 0.55)" stroke-width="1">
      <ellipse cx="144" cy="62" rx="11" ry="5.5"/>
      <ellipse cx="164" cy="66" rx="12" ry="5"/>
      <ellipse cx="196" cy="66" rx="12" ry="5"/>
      <ellipse cx="216" cy="62" rx="11" ry="5.5"/>
    </g>
    <g stroke-linecap="round">
      <line x1="154" y1="61" x2="206" y2="54" stroke="hsl(24, 42%, 30%)" stroke-width="5.5"/>
      <line x1="155" y1="54" x2="205" y2="61" stroke="hsl(22, 46%, 24%)" stroke-width="5.5"/>
    </g>
    <g class="campfire-flame-outer">
      <path d="M180 12 C194 26 202 39 199 52 C197 59 189 62 180 62 C171 62 163 59 161 52 C158 39 167 27 174 20 C173 27 177 29 178 29 C177 21 178 16 180 12 Z" fill="hsla(20, 94%, 52%, 0.88)"/>
    </g>
    <g class="campfire-flame-inner">
      <path d="M180 26 C189 36 192 45 190 54 C188 58 184 60 180 60 C176 60 172 58 170 54 C168 45 172 36 180 26 Z" fill="hsl(44, 100%, 72%)"/>
    </g>
    <g class="campfire-embers" fill="hsl(42, 100%, 78%)">
      <circle class="cf-ember cf-e1" cx="171" cy="24" r="1.7"/>
      <circle class="cf-ember cf-e2" cx="191" cy="19" r="1.4"/>
      <circle class="cf-ember cf-e3" cx="183" cy="10" r="1.3"/>
      <circle class="cf-ember cf-e4" cx="163" cy="34" r="1.2"/>
    </g>
  </svg>`;
}

export function getShopSceneSvg() {
  return `<svg class="outpost-scene-svg shop-scene-svg" viewBox="0 0 1200 56" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path d="M0 0 H1200 V22 Q1170 34 1140 22 Q1110 34 1080 22 Q1050 34 1020 22 Q990 34 960 22 Q930 34 900 22 Q870 34 840 22 Q810 34 780 22 Q750 34 720 22 Q690 34 660 22 Q630 34 600 22 Q570 34 540 22 Q510 34 480 22 Q450 34 420 22 Q390 34 360 22 Q330 34 300 22 Q270 34 240 22 Q210 34 180 22 Q150 34 120 22 Q90 34 60 22 Q30 34 0 22 Z" fill="hsla(336, 48%, 22%, 0.72)" stroke="hsla(42, 74%, 58%, 0.58)" stroke-width="1.2"/>
    <path d="M0 16 H1200" stroke="hsla(42, 78%, 62%, 0.34)" stroke-width="1" stroke-dasharray="6 4"/>
    <g fill="hsl(42, 86%, 64%)" opacity="0.78">
      <circle cx="120" cy="24" r="2.1"/>
      <circle cx="240" cy="24" r="2.1"/>
      <circle cx="360" cy="24" r="2.1"/>
      <circle cx="480" cy="24" r="2.2"/>
      <circle cx="540" cy="24" r="2.2"/>
      <circle cx="600" cy="24" r="2.6"/>
      <circle cx="660" cy="24" r="2.2"/>
      <circle cx="720" cy="24" r="2.2"/>
      <circle cx="840" cy="24" r="2.1"/>
      <circle cx="960" cy="24" r="2.1"/>
      <circle cx="1080" cy="24" r="2.1"/>
    </g>
    <g class="shop-lantern-sway">
      <line x1="600" y1="24" x2="600" y2="31" stroke="hsl(40, 76%, 64%)" stroke-width="1.3"/>
      <polygon points="594,31 606,31 608,43 603,48 597,48 592,43" fill="hsla(42, 92%, 52%, 0.34)" stroke="hsl(42, 90%, 70%)" stroke-width="1.3"/>
      <circle cx="600" cy="39" r="3.4" fill="hsl(48, 100%, 80%)" opacity="0.88"/>
    </g>
    <g opacity="0.58" stroke="hsla(40, 62%, 66%, 0.65)" stroke-width="1.1" fill="hsla(26, 26%, 16%, 0.8)">
      <rect x="462" y="34" width="16" height="20" rx="2"/>
      <rect x="484" y="36" width="16" height="18" rx="2"/>
      <circle cx="714" cy="44" r="7"/>
      <path d="M732 36 H742 L744 49 H730 Z"/>
    </g>
    <g opacity="0.34" stroke="hsla(40, 62%, 66%, 0.55)" stroke-width="1" fill="hsla(26, 26%, 16%, 0.72)">
      <rect x="250" y="37" width="34" height="12" rx="6"/>
      <circle cx="932" cy="44" r="6"/>
      <circle cx="948" cy="46" r="4.5"/>
    </g>
  </svg>`;
}

export { getPotionAccentColor, getPotionIconSvg, getUndiscoveredPotionSvg };
