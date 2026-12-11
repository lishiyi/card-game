/**
 * Hand-drawn charcoal / woodcut engraving boss emblems for the aged parchment Spire map.
 * Zero external dependencies, zero SVG <defs> IDs (safe for concurrent main map + modal + confirm bar mounts).
 */

export const BOSS_MAP_EMBLEM_IDS = Object.freeze([
  'guardian_boss',
  'hexaghost_boss',
  'slime_boss_enc',
  'automaton_boss',
  'collector_boss',
  'champ_boss',
  'time_eater_boss',
  'awakened_one_boss',
  'donu_deca_boss',
  'corrupt_heart_boss',
]);

const ACCENT = 'var(--boss-emblem-accent, #8f241c)';
const PAPER = 'var(--boss-emblem-paper, #e7d7b0)';

const BOSS_MAP_EMBLEM_BODIES = Object.freeze({
  // 1. The Guardian — angular spiked diamond-armored sentinel, brow cross-slit eye, fan of back blades, bottom claw-blades
  guardian_boss: `
    <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <!-- Radiating defensive floating blades behind shoulders -->
      <path d="M23 29L10 14L17 17L27 25Z" fill="currentColor" fill-opacity="0.22" stroke-width="2.1"/>
      <path d="M18 39L5 29L13 29L22 35Z" fill="currentColor" fill-opacity="0.2" stroke-width="2"/>
      <path d="M73 29L86 14L79 17L69 25Z" fill="currentColor" fill-opacity="0.22" stroke-width="2.1"/>
      <path d="M78 39L91 29L83 29L74 35Z" fill="currentColor" fill-opacity="0.2" stroke-width="2"/>
      <!-- Angular spiked armored diamond torso -->
      <path d="M48 11L66 24L80 44L68 69L48 83L28 69L16 44L30 24Z" fill="currentColor" fill-opacity="0.16" stroke-width="3.1"/>
      <!-- Shoulder spikes -->
      <path d="M26 27L19 19L32 22M70 27L77 19L64 22" fill="currentColor" fill-opacity="0.88" stroke-width="2"/>
      <path d="M17 44L9 46L19 52M79 44L87 46L77 52" fill="currentColor" fill-opacity="0.88" stroke-width="2"/>
      <!-- Heavy brow plate & beveled armor seams -->
      <path d="M31 25L48 33L65 25M22 45L36 51L48 47L60 51L74 45M33 66L48 59L63 66" stroke-width="2"/>
      <path d="M48 12V24M48 61V81" stroke-width="1.8" stroke-opacity="0.82"/>
      <!-- Cross-slit brow visor eye -->
      <path d="M37 32L48 36L59 32L55 39L48 44L41 39Z" fill="${PAPER}" stroke-width="2.2"/>
      <path d="M40 35H56M48 32V42" stroke="${ACCENT}" stroke-width="2.6"/>
      <!-- Armored chest core ring -->
      <circle cx="48" cy="54" r="6.8" fill="${PAPER}" stroke-width="2.2"/>
      <circle cx="48" cy="54" r="3" fill="${ACCENT}" stroke="none"/>
      <!-- Bottom claw-blades -->
      <path d="M30 71L23 86L35 76M66 71L73 86L61 76M42 79L48 91L54 79" fill="currentColor" fill-opacity="0.82" stroke-width="2.2"/>
      <!-- Woodcut cross-hatching on lower armor plates -->
      <path d="M24 51L33 58M27 57L35 63M72 51L63 58M69 57L61 63M35 20L41 25M61 20L55 25" stroke-width="1.15" stroke-opacity="0.58"/>
    </g>
  `,

  // 2. Hexaghost — hexagonal rune iron ring + 6 flickering ghost flames + stern central spirit face
  hexaghost_boss: `
    <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <!-- Outer & inner hexagonal iron rune ring -->
      <polygon points="48,17 75,32.5 75,63.5 48,79 21,63.5 21,32.5" fill="currentColor" fill-opacity="0.1" stroke-width="3"/>
      <polygon points="48,24 69,36 69,60 48,72 27,60 27,36" stroke-width="1.8" stroke-dasharray="6 3.5"/>
      <!-- Etched rune notches along the iron ring -->
      <path d="M34 25L37 30M62 25L59 30M74 48H69M22 48H27M34 71L37 66M62 71L59 66" stroke-width="1.6" stroke-opacity="0.72"/>
      <!-- 6 flickering ghost flame tongues around the hexagon vertices -->
      <path d="M48 4C53 10 55 15 52 19C50 21 46 21 44 19C41 15 43 10 48 4Z" fill="${ACCENT}" fill-opacity="0.72" stroke-width="2.1"/>
      <path d="M81 22C85 27 87 33 83 36C79 38 75 36 74 32C74 28 77 25 81 22Z" fill="${ACCENT}" fill-opacity="0.65" stroke-width="2"/>
      <path d="M82 59C86 64 87 70 83 73C79 75 75 73 74 69C74 65 78 62 82 59Z" fill="${ACCENT}" fill-opacity="0.65" stroke-width="2"/>
      <path d="M48 76C53 81 55 86 52 90C50 92 46 92 44 90C41 86 43 81 48 76Z" fill="${ACCENT}" fill-opacity="0.72" stroke-width="2.1"/>
      <path d="M14 59C10 64 9 70 13 73C17 75 21 73 22 69C22 65 18 62 14 59Z" fill="${ACCENT}" fill-opacity="0.65" stroke-width="2"/>
      <path d="M15 22C11 27 9 33 13 36C17 38 21 36 22 32C22 28 19 25 15 22Z" fill="${ACCENT}" fill-opacity="0.65" stroke-width="2"/>
      <!-- Inner flame core flicks -->
      <path d="M48 11V17M80 28L78 33M80 65L78 70M48 82V88M16 65L18 70M16 28L18 33" stroke="${PAPER}" stroke-width="1.5"/>
      <!-- Stern sculpted spectral mask & piercing spirit eye -->
      <path d="M48 31L60 39L57 59L48 66L39 59L36 39Z" fill="currentColor" fill-opacity="0.24" stroke-width="2.5"/>
      <path d="M40 43L46 46L41 49Z M56 43L50 46L55 49Z" fill="${PAPER}" stroke-width="1.7"/>
      <path d="M48 35V55M43 56H53M45 60H51" stroke-width="1.6"/>
      <circle cx="48" cy="46" r="2.2" fill="${ACCENT}" stroke="none"/>
      <!-- Cross-hatching inside spectral cheeks -->
      <path d="M39 52L44 55M57 52L52 55M41 37L46 34M55 37L50 34" stroke-width="1.1" stroke-opacity="0.55"/>
    </g>
  `,

  // 3. Slime Boss — tilted tall top hat + massive dripping ooze silhouette + jagged fanged grin
  slime_boss_enc: `
    <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <!-- Massive billowing dripping slime mound -->
      <path d="M24 44C21 54 14 62 12 72C10 80 17 85 25 83C29 88 38 89 45 84C51 89 62 88 67 83C75 86 85 81 84 72C83 62 76 54 72 44C69 34 61 28 49 28C36 28 28 34 24 44Z" fill="currentColor" fill-opacity="0.18" stroke-width="3.1"/>
      <!-- Tilted tall top hat perched jauntily on top-left -->
      <path d="M31 27L35 9L57 14L52 32Z" fill="currentColor" fill-opacity="0.82" stroke-width="2.6"/>
      <path d="M22 25C33 27 48 30 61 35" stroke-width="3.2"/>
      <path d="M33 22L53 27" stroke="${PAPER}" stroke-width="2.1"/>
      <!-- Hanging ooze drips & side droplets -->
      <path d="M18 61C15 66 15 71 19 72M78 58C81 63 81 69 77 70" stroke-width="1.8" stroke-opacity="0.72"/>
      <circle cx="11" cy="54" r="2.4" fill="currentColor" fill-opacity="0.75" stroke-width="1.4"/>
      <circle cx="85" cy="52" r="2.1" fill="currentColor" fill-opacity="0.75" stroke-width="1.4"/>
      <circle cx="29" cy="76" r="2.6" fill="${PAPER}" stroke-width="1.5"/>
      <circle cx="67" cy="74" r="3" fill="${PAPER}" stroke-width="1.5"/>
      <!-- Scowling sinister eyes -->
      <path d="M32 45L43 49L34 52Z" fill="${PAPER}" stroke-width="2.1"/>
      <path d="M64 45L53 49L62 52Z" fill="${PAPER}" stroke-width="2.1"/>
      <circle cx="37" cy="49" r="1.4" fill="${ACCENT}" stroke="none"/>
      <circle cx="59" cy="49" r="1.4" fill="${ACCENT}" stroke="none"/>
      <!-- Huge jagged fanged grin -->
      <path d="M26 59C34 56 62 56 70 59C68 71 58 75 48 75C38 75 28 71 26 59Z" fill="currentColor" fill-opacity="0.88" stroke-width="2.4"/>
      <path d="M31 59L34 66L38 58L43 66L48 58L53 66L58 58L62 66L65 59" fill="${PAPER}" stroke="currentColor" stroke-width="1.4"/>
      <path d="M36 72L40 67L45 73L51 67L56 73L60 67" stroke="${PAPER}" stroke-width="1.5"/>
      <!-- Woodcut ooze contour hatching -->
      <path d="M20 71L25 66M23 77L28 72M76 70L71 65M73 77L68 72M42 36H55" stroke-width="1.15" stroke-opacity="0.56"/>
    </g>
  `,

  // 4. Bronze Automaton — heavy mechanical helm & gear-toothed pauldrons + chest energy core + twin floating bronze orbs
  automaton_boss: `
    <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <!-- Twin symmetrical floating Bronze Orbs on left & right -->
      <circle cx="13" cy="46" r="9" fill="currentColor" fill-opacity="0.22" stroke-width="2.5"/>
      <circle cx="13" cy="46" r="3.6" fill="${ACCENT}" fill-opacity="0.86" stroke-width="1.5"/>
      <path d="M6 37C10 31 17 31 20 36M6 55C10 61 17 61 20 56" stroke-width="1.5" stroke-opacity="0.76"/>
      <circle cx="83" cy="46" r="9" fill="currentColor" fill-opacity="0.22" stroke-width="2.5"/>
      <circle cx="83" cy="46" r="3.6" fill="${ACCENT}" fill-opacity="0.86" stroke-width="1.5"/>
      <path d="M76 36C79 31 86 31 90 37M76 56C79 61 86 61 90 55" stroke-width="1.5" stroke-opacity="0.76"/>
      <!-- Heavy crested mechanical helm & glowing horizontal slit visor -->
      <path d="M37 10H59L62 25L56 32H40L34 25Z" fill="currentColor" fill-opacity="0.24" stroke-width="2.9"/>
      <path d="M39 20H57" stroke="${ACCENT}" stroke-width="3.4"/>
      <path d="M48 10V17M42 27H54" stroke-width="1.7"/>
      <!-- Colossal riveted pauldrons with mechanical gear notches & armored torso -->
      <path d="M22 33L36 29H60L74 33L77 56L65 62L62 85H34L31 62L19 56Z" fill="currentColor" fill-opacity="0.18" stroke-width="3.1"/>
      <path d="M25 34V57M71 34V57M34 68H62M36 77H60" stroke-width="2"/>
      <!-- Shoulder gear notches & rivets -->
      <path d="M22 38H18M20 46H17M74 38H78M76 46H79" stroke-width="2.1"/>
      <circle cx="29" cy="40" r="1.5" fill="currentColor" stroke="none"/>
      <circle cx="29" cy="50" r="1.5" fill="currentColor" stroke="none"/>
      <circle cx="67" cy="40" r="1.5" fill="currentColor" stroke="none"/>
      <circle cx="67" cy="50" r="1.5" fill="currentColor" stroke="none"/>
      <!-- Chest Hyperbeam power core ring -->
      <circle cx="48" cy="50" r="12" fill="${PAPER}" stroke-width="2.7"/>
      <circle cx="48" cy="50" r="7" fill="currentColor" fill-opacity="0.22" stroke-width="1.9"/>
      <circle cx="48" cy="50" r="3.4" fill="${ACCENT}" stroke="none"/>
      <path d="M48 37V41M48 59V63M35 50H39M57 50H61" stroke-width="1.9"/>
      <!-- Lower armor plate woodcut hatching -->
      <path d="M38 71L44 75M58 71L52 75M39 80L45 83M57 80L51 83" stroke-width="1.2" stroke-opacity="0.58"/>
    </g>
  `,

  // 5. The Collector — tall spiked crown + deep shadowed hood with glowing eyes + twin floating spirit torches
  collector_boss: `
    <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <!-- Twin floating spectral torches left & right -->
      <path d="M14 55L18 82M11 55H20L18 62H13Z" fill="currentColor" fill-opacity="0.28" stroke-width="2.1"/>
      <path d="M15.5 34C20 40 21 47 18 52C16 54 13 54 12 51C10 47 12 41 15.5 34Z" fill="${ACCENT}" fill-opacity="0.72" stroke-width="1.9"/>
      <path d="M15.5 42V50" stroke="${PAPER}" stroke-width="1.4"/>
      <path d="M82 55L78 82M76 55H85L83 62H78Z" fill="currentColor" fill-opacity="0.28" stroke-width="2.1"/>
      <path d="M80.5 34C76 40 75 47 78 52C80 54 83 54 84 51C86 47 84 41 80.5 34Z" fill="${ACCENT}" fill-opacity="0.72" stroke-width="1.9"/>
      <path d="M80.5 42V50" stroke="${PAPER}" stroke-width="1.4"/>
      <!-- Tall 5-spike monarch crown -->
      <path d="M33 30L29 14L40 23L48 8L56 23L67 14L63 30Z" fill="currentColor" fill-opacity="0.82" stroke-width="2.5"/>
      <circle cx="48" cy="24" r="2.2" fill="${PAPER}" stroke="none"/>
      <!-- Billowing dark hood & ragged cloak -->
      <path d="M31 31C23 42 22 60 25 83L37 78L48 86L59 78L71 83C74 60 73 42 65 31Z" fill="currentColor" fill-opacity="0.2" stroke-width="3"/>
      <!-- Deep pitch-black hood cavity -->
      <path d="M36 35C32 45 33 58 48 63C63 58 64 45 60 35Z" fill="currentColor" fill-opacity="0.9" stroke-width="2"/>
      <!-- Glowing eyes & spectral grin inside shadow -->
      <path d="M39 45L45 48L40 50Z M57 45L51 48L56 50Z" fill="${PAPER}" stroke="${ACCENT}" stroke-width="1.1"/>
      <path d="M43 56H53M45 54V58M48 54V58M51 54V58" stroke="${PAPER}" stroke-width="1.3" stroke-opacity="0.85"/>
      <!-- Cloak collar folds & woodcut hatching -->
      <path d="M29 63L48 73L67 63M32 71L48 79L64 71" stroke-width="1.7"/>
      <path d="M27 51L33 55M28 58L34 61M69 51L63 55M68 58L62 61" stroke-width="1.15" stroke-opacity="0.56"/>
    </g>
  `,

  // 6. The Champ — jagged crowned knight great-helm + crossed greatsword & heraldic shield behind
  champ_boss: `
    <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <!-- Crossed colossal greatsword diagonally behind helm -->
      <path d="M12 15L22 12L80 70L73 77L15 19Z" fill="currentColor" fill-opacity="0.18" stroke-width="2.3"/>
      <path d="M17 16L74 73" stroke-width="1.3" stroke-opacity="0.72"/>
      <path d="M69 83L85 67M77 75L87 85" stroke-width="3.2"/>
      <!-- Heraldic shield & opposing blade silhouette behind right/bottom -->
      <path d="M72 22L83 27V50C83 66 68 78 48 86C28 78 13 66 13 50V27L24 22" fill="currentColor" fill-opacity="0.1" stroke-width="2.4"/>
      <path d="M22 65L12 75M19 68L10 61" stroke-width="2.4"/>
      <!-- Jagged iron war-crown & horns -->
      <path d="M31 28L25 13L38 22L48 9L58 22L71 13L65 28Z" fill="currentColor" fill-opacity="0.84" stroke-width="2.4"/>
      <!-- Heavy knight great-helm -->
      <path d="M30 29H66V54C66 66 57 74 48 77C39 74 30 66 30 54Z" fill="${PAPER}" stroke-width="3.1"/>
      <path d="M30 29H66V54C66 66 57 74 48 77C39 74 30 66 30 54Z" fill="currentColor" fill-opacity="0.16" stroke="none"/>
      <!-- Bold T-shaped visor slit & breathing slots -->
      <path d="M34 42H62V47H51V69H45V47H34Z" fill="currentColor" fill-opacity="0.92" stroke-width="1.4"/>
      <path d="M39 44.5H45M51 44.5H57" stroke="${ACCENT}" stroke-width="2.2"/>
      <path d="M36 55H41M37 60H41M55 55H60M55 60H59" stroke-width="1.7"/>
      <!-- Woodcut steel bevel hatching -->
      <path d="M33 34H42M54 34H63M18 36L25 40M18 45L25 49M78 36L71 40M78 45L71 49" stroke-width="1.2" stroke-opacity="0.58"/>
    </g>
  `,

  // 7. Time Eater — gothic hooded mystic slug head with antennae + prominent cracked pocket watch dial & hands
  time_eater_boss: `
    <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <!-- Sharp peaked gothic cowl & draped slug mantle -->
      <path d="M12 69C11 45 19 23 39 10L53 19C62 23 68 31 69 40L35 76C23 76 14 73 12 69Z" fill="currentColor" fill-opacity="0.22" stroke-width="3"/>
      <!-- Deep hooded face cavity -->
      <path d="M24 31C28 23 39 20 50 24C54 32 52 43 44 50L26 49C22 43 22 36 24 31Z" fill="currentColor" fill-opacity="0.86" stroke-width="2"/>
      <!-- Slender curved slug antennae emerging above brow -->
      <path d="M31 24L25 14L20 15M44 22L48 12L54 13" stroke-width="2.1"/>
      <!-- Sinister slanted glowing eyes & sneering mouth inside hood -->
      <path d="M27 33L35 36L29 38Z M47 32L40 36L46 38Z" fill="${PAPER}" stroke="${ACCENT}" stroke-width="1"/>
      <path d="M30 44C35 46 40 45 44 43" stroke="${PAPER}" stroke-width="1.7"/>
      <!-- Cloak drape cross-hatching -->
      <path d="M17 53L28 57M16 61L28 65M18 68L29 71" stroke-width="1.25" stroke-opacity="0.62"/>
      <!-- Prominent antique cracked pocket watch in lower-right foreground -->
      <path d="M55 34H65M60 30V34" stroke-width="2.6"/>
      <circle cx="60" cy="27.5" r="3.8" stroke-width="2.1"/>
      <circle cx="60" cy="61" r="25" fill="${PAPER}" stroke-width="3.2"/>
      <circle cx="60" cy="61" r="20.5" fill="currentColor" fill-opacity="0.1" stroke-width="1.6"/>
      <!-- 12-hour dial tick marks -->
      <path d="M60 42V47M60 75V80M41 61H46M74 61H79M46.5 47.5L50 51M73.5 47.5L70 51M46.5 74.5L50 71M73.5 74.5L70 71" stroke-width="2.1"/>
      <!-- Jagged cracked watch glass fracture lines -->
      <path d="M43 48L53 56L49 67L42 74M69 44L64 53L73 59" stroke="${ACCENT}" stroke-width="1.7" stroke-opacity="0.92"/>
      <!-- Sharp crooked clock hands (12-card countdown motif) -->
      <path d="M60 61L60 46M60 61L72 67" stroke-width="3.1"/>
      <circle cx="60" cy="61" r="3.2" fill="${ACCENT}" stroke="currentColor" stroke-width="1.5"/>
    </g>
  `,

  // 8. Awakened One — dramatic 3/4-profile long-beaked raven skull + outstretched blade-wings + chest ritual dagger & 3-eye sigil
  awakened_one_boss: `
    <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <!-- Sweeping outstretched jagged feather-blade wings -->
      <path d="M36 42L8 21L16 35L6 39L18 49L10 57L26 62L22 72L37 64Z" fill="currentColor" fill-opacity="0.22" stroke-width="2.6"/>
      <path d="M60 42L88 21L80 35L90 39L78 49L86 57L70 62L74 72L59 64Z" fill="currentColor" fill-opacity="0.22" stroke-width="2.6"/>
      <!-- Feather blade rib hatching -->
      <path d="M16 30L32 45M15 44L32 53M18 56L33 59M80 30L64 45M81 44L64 53M78 56L63 59" stroke-width="1.25" stroke-opacity="0.62"/>
      <!-- Curved sweeping horns rising behind raven cranium -->
      <path d="M47 17C42 9 36 6 29 9M57 18C63 10 70 8 76 13" stroke-width="2.7"/>
      <!-- Unmistakable long-beaked raven skull in bold 3/4 profile (pointing left-down) -->
      <path d="M40 20C44 13 56 13 61 20C64 25 63 32 57 36L47 38L34 42L24 38L36 29Z" fill="${PAPER}" stroke-width="2.9"/>
      <!-- Long hooked predatory beak seam & hollow dark eye socket -->
      <path d="M25 38L39 33L47 34" stroke-width="2.1"/>
      <ellipse cx="49" cy="24.5" rx="4.2" ry="3.4" fill="currentColor" stroke-width="1.4"/>
      <circle cx="48.5" cy="24.5" r="1.4" fill="${ACCENT}" stroke="none"/>
      <path d="M56 26L60 28M55 31L59 32" stroke-width="1.2" stroke-opacity="0.62"/>
      <!-- Ritual dagger piercing straight through chest & occult three-eye triangle sigil -->
      <path d="M48 45L62 72H34Z" fill="currentColor" fill-opacity="0.16" stroke-width="2.3"/>
      <path d="M48 42V90M38 54H58" stroke-width="3.1"/>
      <path d="M44 82L48 91L52 82" fill="currentColor" stroke-width="1.8"/>
      <!-- Three-eye occult cult crest -->
      <circle cx="48" cy="60" r="2.6" fill="${ACCENT}" stroke="currentColor" stroke-width="1.3"/>
      <circle cx="41" cy="68" r="2.1" fill="${ACCENT}" stroke="currentColor" stroke-width="1.2"/>
      <circle cx="55" cy="68" r="2.1" fill="${ACCENT}" stroke="currentColor" stroke-width="1.2"/>
    </g>
  `,

  // 9. Donu and Deca — twin side-by-side monoliths: hollow circular ring (Donu, left) & faceted polyhedron (Deca, right)
  donu_deca_boss: `
    <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <!-- LEFT: Donu (hollow torus ring monolith with etched runes & stern brow) -->
      <path d="M27 24C14 24 6 35 6 49C6 63 14 74 27 74C40 74 47 63 47 49C47 35 40 24 27 24ZM27 40C32 40 35 44 35 49C35 54 32 58 27 58C22 58 19 54 19 49C19 44 22 40 27 40Z" fill="currentColor" fill-opacity="0.22" fill-rule="evenodd" stroke-width="3"/>
      <!-- Donu radial rune marks & fierce brow notches -->
      <path d="M27 25V33M27 65V73M7 49H15M39 49H46M14 33L19 38M40 33L35 38" stroke-width="1.6" stroke-opacity="0.72"/>
      <path d="M16 39L22 42M38 39L32 42" stroke="${ACCENT}" stroke-width="2.2"/>
      <!-- Donu stubby stone feet & fist -->
      <path d="M18 73L16 83H23M34 73L36 83H29" stroke-width="2.4"/>
      <path d="M10 60L15 56M38 62L43 58" stroke-width="1.15" stroke-opacity="0.56"/>

      <!-- RIGHT: Deca (angular 8-sided faceted crystal-stone polyhedron monolith) -->
      <polygon points="70,19 85,31 90,49 85,67 70,79 55,67 50,49 55,31" fill="currentColor" fill-opacity="0.18" stroke-width="3"/>
      <!-- Inner diamond facet planes -->
      <polygon points="70,30 80,49 70,68 60,49" fill="${PAPER}" fill-opacity="0.72" stroke-width="1.9"/>
      <path d="M70 19V30M85 31L80 49M90 49H80M85 67L80 49M70 79V68M55 67L60 49M50 49H60M55 31L60 49" stroke-width="1.5" stroke-opacity="0.78"/>
      <!-- Deca angular glyph eyes & stern mouth seam -->
      <path d="M63 45L68 47L64 50Z M77 45L72 47L76 50Z" fill="${ACCENT}" stroke="currentColor" stroke-width="1.1"/>
      <path d="M66 56H74" stroke-width="2"/>
      <!-- Deca stubby stone feet & facet cross-hatching -->
      <path d="M62 74L60 83H67M78 74L80 83H73" stroke-width="2.4"/>
      <path d="M55 57L60 61M85 57L80 61M56 38L62 35M84 38L78 35" stroke-width="1.15" stroke-opacity="0.56"/>
    </g>
  `,

  // 10. Corrupt Heart — thick crown of great arteries + colossal beating heart + coiled veins + central vertical slit pupil
  corrupt_heart_boss: `
    <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <!-- Thick crown of branching aorta & arterial vessels at top -->
      <path d="M35 28L31 11L41 9L44 25M48 25C49 12 58 6 66 11L61 28M63 29L74 17L81 24L71 36" fill="currentColor" fill-opacity="0.24" stroke-width="2.6"/>
      <!-- Colossal asymmetrical anatomical heart silhouette -->
      <path d="M48 26C33 20 18 30 18 47C18 65 34 78 48 88C62 78 78 65 78 47C78 31 64 21 48 26Z" fill="currentColor" fill-opacity="0.2" stroke-width="3.2"/>
      <!-- Writhing outer tendrils & coiled veins -->
      <path d="M21 58C11 61 9 70 15 76M75 58C85 61 87 70 81 76M28 73C22 80 24 88 31 89M68 73C74 80 72 88 65 89" stroke-width="2.1"/>
      <!-- Wrapped coronary veins across heart chambers -->
      <path d="M22 43C32 45 36 53 31 64M74 44C64 47 61 55 66 66M36 30C42 35 45 39 48 41M60 31C55 36 52 39 48 41" stroke-width="1.8" stroke-opacity="0.82"/>
      <!-- Central torn vertical slit-pupil eye -->
      <path d="M48 39C56 46 57 60 48 70C39 60 40 46 48 39Z" fill="${PAPER}" stroke="${ACCENT}" stroke-width="2.5"/>
      <path d="M48 43C51 50 51 58 48 66C45 58 45 50 48 43Z" fill="${ACCENT}" stroke="currentColor" stroke-width="1.4"/>
      <path d="M48 33V39M48 70V79" stroke="${ACCENT}" stroke-width="2.2"/>
      <!-- Dense woodcut anatomical hatching -->
      <path d="M24 50L31 53M26 57L33 60M72 50L65 53M70 57L63 60M35 72L41 76M61 72L55 76" stroke-width="1.15" stroke-opacity="0.6"/>
    </g>
  `,
});

const DEFAULT_BOSS_EMBLEM_BODY = `
  <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
    <path d="M30 27L25 14L38 22L48 10L58 22L71 14L66 27Z" fill="currentColor" fill-opacity="0.8" stroke-width="2.4"/>
    <path d="M24 46C24 31 34 24 48 24C62 24 72 31 72 46C72 56 66 63 61 67V79H35V67C30 63 24 56 24 46Z" fill="currentColor" fill-opacity="0.18" stroke-width="3.1"/>
    <path d="M33 44L43 47L35 54Z M63 44L53 47L61 54Z" fill="${PAPER}" stroke-width="2.1"/>
    <path d="M48 53L44 61H52Z" fill="${ACCENT}" stroke="currentColor" stroke-width="1.4"/>
    <path d="M41 70V79M48 70V79M55 70V79M35 72H61" stroke-width="2"/>
    <path d="M28 53L34 57M68 53L62 57" stroke-width="1.2" stroke-opacity="0.56"/>
  </g>
`;

/**
 * Returns a hand-drawn charcoal woodcut inline SVG emblem for the given boss encounter ID.
 * Falls back gracefully to a generic crowned skull boss mark for unknown IDs.
 */
export function getBossMapEmblemSvg(bossEncounterId) {
  const known = typeof bossEncounterId === 'string' && Object.hasOwn(BOSS_MAP_EMBLEM_BODIES, bossEncounterId);
  const emblemKey = known ? bossEncounterId : 'default';
  const body = known ? BOSS_MAP_EMBLEM_BODIES[bossEncounterId] : DEFAULT_BOSS_EMBLEM_BODY;
  return `<svg class="boss-map-emblem-svg" data-node-icon="boss" data-boss-emblem="${emblemKey}" viewBox="0 0 96 96" aria-hidden="true">${body}</svg>`;
}
