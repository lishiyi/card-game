---
name: card-art-direction
description: Card & hero bitmap illustration guidelines for lishiyi/card-game across ALL characters (Ironclad, Silent, Watcher, Defect, Hermit, Regent, and future heroes). Mandatory reference whenever generating or revising card art or hero sprites.
---

# Card & Hero Art Direction (`lishiyi/card-game`)

Applies to **ALL characters** (vanilla, Downfall, Slay the Spire 2, and any future heroes).

## 1. Visual Style ("Simple Classic")

- 2D indie roguelike deckbuilder illustration: **clean bold uniform black ink outlines**, **crisp cel-shaded 2-tone shading with bright specular highlights**, vibrant saturated fantasy palette.
- **Full-bleed 4:3 (`400×300` RGB WebP, ≤ 25 KB)** for cards; **zero text, zero watermarks, zero inner borders/frames**.
- **Hero sprites**: full-body dynamic combat stance facing **RIGHT**, isolated on pure solid `#FFFFFF` white background (`512px` height RGBA WebP, ≤ 55 KB via `scripts/process-art.py sprite`).

## 2. Mandatory Card Composition Rule: Focal-Subject-First (Do NOT Force Full-Body Heroes!)

- **Card art does NOT need to show the character's full body.** Always put the card's **core subject, spell, weapon, object, or combat effect** front and center so it reads instantly at small hand-card size (`~110px–160px` wide).
- Choose one of three framing patterns based on what the card actually represents:
  1. **No character (pure subject / phenomenon / weapon / artifact)** — e.g., *Falling Star* focuses on the blazing celestial meteor itself; *Black Hole* focuses on the cosmic singularity; *Sovereign Blade* focuses on the forged sword; *Debris* focuses on jagged space rubble.
  2. **Partial character (hands, arm, cloak, weapon swing, silhouette, or tight close-up portrait)** — e.g., *Void Form* uses a tight dramatic close-up of the crowned hood and blazing eyes dissolving into cosmic rings; *Cloak of Stars* focuses on the billowing starry cloak and armored gauntlet deflecting attacks; *Venerate* focuses on raised hands cradling radiant stars.
  3. **Full figure ONLY when the card is specifically about a full-body action/pose or minion creature** (e.g., a leaping minion, a royal stance, or an iconic character-driven action) — and even then, crop dynamically for impact rather than standing stiffly in the distance.
- Keep silhouettes bold, high-contrast, and legible at mobile card thumbnail scale.
