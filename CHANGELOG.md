# Changelog

## v9.0 — Foundation & Visual Overhaul (2026-12-31)
World x,y+support placement (fixed-GY killed), geometry validator, modular architecture/parallax/foreground, hero/enemy/boss frame sprite sheets per weapon, movement/combat feel tuning, spatial hash + adaptive quality, story bible + Frostfall narrative. No new systems.

## v8.3 — audit9 full pass (2026-12-30)
Three passes over the 116-item ninth audit.

Pass 3 (UI/UX/mobile/a11y/publishing):
- Menus fully keyboard + gamepad navigable (focus ring on every cell,
  D-pad/arrows, A/Enter confirm, B/Esc back, Start from main menu,
  Select starts, Tab only captured in play, Esc closes panel).
- Gem socket preview: pointerover/focus/touch tap-to-preview then
  tap-to-confirm; first gem previews by default (CI flake root cause).
- Reduced motion, text size, high contrast, colorblind cues, damage
  numbers and sound subtitles are real, wired settings.
- New Game overwrite confirm + difficulty select; delete-save
  double-tap; restore-backup; debounced autosave with pagehide flush,
  save indicator and quota warning; Continue falls back to newest slot.
- HUD scales with the stage; status chips localized with icon+timer;
  boss bar phase pips, posture and per-boss colour; continue/daily/
  trials cards on the main menu; ability unlock card; death summary;
  per-modality tutorial text; How to play / About in Extras.
- Full key remapping with conflict detection; controls guide per device.
- Mobile: any-pointer:coarse, safe-area insets, 44px touch floor,
  editor overlap rejection, stick sensitivity, iOS fullscreen relabel.
- PWA: manifest + service worker (offline shell, versioned audio
  cache), OG/meta/apple-touch-icon, global error handler with reload,
  self-hosted Vazirmatn + Cinzel woff2 (no Google CDN), CSP,
  modulepreload. Legacy/audits/progress moved under docs/.

Pass 1-2 (content/combat wiring): see docs/audits and git history.

## v8.2
Socket preview, touch layout editor, map pan, E2E playthrough.

## v8.1
Portrait gate, per-bus audio, HUD scale/mode, touch presets.

## v8.0 / v7.x
Five regions, four bosses, morality paths, arena/daily/rematch,
NG+, achievements, codex. See docs/progress.md.
