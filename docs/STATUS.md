# White Devil — status (v9.0, 2026-12-31)

Single version source: `VERSION` in `js/core/state.js` (menu badge,
service-worker cache name and docs follow it).

## Verified
- 206 unit tests across 8 suites + 30 headless-Chrome E2E checks green
  (`npm test`, `npm run e2e`). E2E includes portrait gate + touch
  emulation and gem touch-preview.
- Audio: 145 assets, LUFS/true-peak ceilings checked by
  `tools/check-lufs.py`.
- PWA shell precaches code/fonts/icons; audio cache-first versioned
  by release. Fonts self-hosted (Vazirmatn + Cinzel woff2, OFL).

## Awaiting Martin's phone test (acceptance)
- Touch feel: 44px floor, editor overlap rejection, stick sensitivity.
- Portrait gate on a real phone; PWA install + offline second visit.
- Gem tap-preview-then-confirm at a shrine.
- FA settings screen + text-size slider at 140%.

## Known limits
- Art: own frame sprite sheets (tools/gen-sprites.py) + procedural architecture; not hand-drawn Aseprite.
- Balance tuned by headless QA, not a full human playthrough.
- Debug/QA tools exist only on localhost or `?debug=1`, never on Pages.
