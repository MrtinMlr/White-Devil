# White Devil — Suno prompts (future audio upgrade)

Copy-ready prompts to replace/upgrade the rendered library
(`assets/audio/`, built by `tools/render-audio.py`) with Suno-generated
masters later. Keep the same file names and the manager needs no changes:
export from Suno, trim to a seamless loop (same bar count/tempo/key as
below), encode Opus ~80 kbps, drop in as `assets/audio/music/<name>.ogg`.

Global settings for every prompt: **Instrumental ON** (no vocals except
wordless choir where stated), style box = the "Style" line, lyrics box =
`[Instrumental]` plus the section tags shown. Generate 2–4 takes, pick the
one whose intro/outro chord matches (loop point = bar 1).

---

## 1. Frostfall — explore (`music/frostfall.ogg`, D harmonic minor, 62 BPM, 16 bars ≈ 62 s)
Style: `dark fantasy ambient, sparse felt piano, bowed cello and viola ensemble, distant church bell, cold wind, slow 62 bpm, D harmonic minor, melancholic, cinematic game soundtrack, seamless loop, no drums`
Lyrics box:
```
[Instrumental]
[Intro: solo felt piano, single notes with long reverb]
[Verse: low strings enter, slow chord swells]
[Bridge: distant bell tolls, piano motif returns]
[Outro: strings fade to the opening chord]
```

## 2. Hollow Cathedral — explore (`music/cathedral.ogg`, F dorian, 56 BPM, 16 bars ≈ 69 s)
Style: `gothic cathedral ambient, pipe organ pedal, wordless male choir chanting dorian mode, huge stone reverb, distant bell, 56 bpm, F dorian, sacred and hollow, dark souls inspired, seamless loop, no drums`
Lyrics box:
```
[Instrumental]
[Intro: organ pedal drone, choir hum]
[Verse: choir chant melody, organ chords]
[Bridge: bell tolls over choir]
[Outro: choir resolves to opening chord]
```

## 3. Crimson Forest — explore (`music/crimson.ogg`, E phrygian, 72 BPM, 20 bars ≈ 67 s)
Style: `dark forest ambient, duduk solo with pitch bends, phrygian mode, harp arpeggios, bowed strings, thorn and blood mood, 72 bpm, E phrygian, exotic lament, seamless loop, light hand percussion only`
Lyrics box:
```
[Instrumental]
[Intro: duduk lament over harp]
[Verse: strings swell, harp arpeggio]
[Bridge: duduk ornamented phrase, tension]
[Outro: return to opening lament]
```

## 4. Ashen Fortress — explore (`music/ashen.ogg`, C harmonic minor, 84 BPM, 24 bars ≈ 69 s)
Style: `besieged fortress, driving low strings ostinato, war drums far away, anvil strikes, ash and fire, 84 bpm, C harmonic minor, tense military dark fantasy, seamless loop`
Lyrics box:
```
[Instrumental]
[Intro: low string pulse, distant anvil]
[Verse: string ostinato builds, taiko heartbeat]
[Bridge: brass-like swell, drums closer]
[Outro: pulse returns to opening]
```

## 5. The Abyss — explore (`music/abyss.ogg`, Bb locrian, 48 BPM, 12 bars ≈ 60 s)
Style: `void ambient, reversed string swells, sparse dissonant piano, deep sub pulses, locrian mode, weightless dread, 48 bpm, Bb locrian, cosmic horror game soundtrack, seamless loop, no drums`
Lyrics box:
```
[Instrumental]
[Intro: reversed strings, single piano notes]
[Verse: sub pulse, dissonant cluster swells]
[Outro: dissolve back to opening swell]
```

## 6. Combat stems (one per region: `music/<region>-combat.ogg`)
Same key/tempo/length as that region's explore track — it layers ON TOP,
so ask for drums + ostinato only, no lead melody.
Style template (swap key/tempo): `adaptive game combat layer, taiko war drums, low string ostinato eighth notes, chain shaker, no melody, no choir, KEY, TEMPO bpm, dark fantasy, seamless loop, stems only`
Keys/tempos: Frostfall D harmonic minor 62 · Cathedral F dorian 56 ·
Crimson E phrygian 72 · Ashen C harmonic minor 84 · Abyss Bb locrian 48.

## 7. Boss stems (one per region: `music/<region>-boss.ogg`)
Style template: `epic boss battle layer, half-time huge war drums, wordless choir cluster with tritone, church bell tolls, deep sub pulses, tremolo strings, KEY, TEMPO bpm, dark souls boss theme, seamless loop, no lead melody`
Per-boss flavour to append: Frost Guardian `+ frozen ice cracks` ·
Pale Bishop `+ pipe organ cluster` · Ashen Warden `+ furnace roar, anvil` ·
Abyss Sovereign `+ reversed choir, void drone`.

## 8. Morality stems (`music/morality-angel.ogg` / `music/morality-devil.ogg`, 32 s)
Angel style: `celestial wordless choir, bright major harmonies, soft bells, warm light, slow, seamless loop, no drums`
Devil style: `detuned low drone, tritone bell tolls, dark choir whisper, sub bass, oppressive, slow, seamless loop, no drums`

## 9. Ambience beds (`ambience/<region>-wind|creatures|tone.ogg`, 28 s loops)
Suno is weak at pure ambience; prefer field-recording libraries for these.
If generating anyway:
- Frostfall: `arctic wind gusts over snowfield, distant wolf howl, ice cracks, no music, seamless loop`
- Cathedral: `cold air in ruined cathedral, doves fluttering, distant bell, stone room tone, no music`
- Crimson: `wind in thorn forest canopy, crows, insects, dripping sap, no music`
- Ashen: `forge fire crackle, ash wind, distant hammer on anvil, chains, no music`
- Abyss: `deep void drone, reversed whispers, crystal chimes, heartbeat pulse, no music`

## 10. Dialogue / voice acting (future)
Current NPC voices are formant-synth blips (`dialogue/voice-*.ogg`).
For real voice lines, record or generate per NPC with these directions:
wounded knight (low, weary, breath between words) · pilgrim (mid, gentle,
hopeful) · thorn witch (high, nasal, amused menace) · smith (gravel-deep,
few words) · confessor (soft, veiled, slow) · mirror-self (hero's voice,
detuned double, calm). Keep lines short, dry recording, then add the
manager's dialogue-bus ducking (already wired via `playDialogue`).
