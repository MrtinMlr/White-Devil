# White Devil — Story Bible (v9)

Prose twin of the story data in `js/systems/narrative.js`
(`CENTRAL_QUESTION`, `FIVE_KINGDOMS`, `REGION_TRUTHS`, `HERO`,
`CHARACTERS`, `BOSS_MOTIVES`, `BOSS_DIALOGUE`, `FROSTFALL_BEATS`,
`ENDING_SCENES`). This consolidates existing canon — NPC dialogue,
decisions, codex, factions, region intros — it does not replace it.
Where this file and shipped dialogue disagree, shipped dialogue wins
and this file gets fixed.

## Central question: truth vs peace

> Tell the truth and break the peace, or keep the peace and live
> inside a half-truth?
> حقیقت را بگو و آرامش را بشکن، یا آرامش را نگه دار و با نیم‌حقیقت زندگی کن؟

Every land chose between knowing and sleeping and called it
salvation. The Gate feeds on that choice: the Light on mercy, the
Abyss on wrath, and both on forgetting. Kaveh's line is the thesis:
a half-truth is more dangerous than a lie, because you can pray
upon it. Yunes's confession is the same choice made playable in the
Ashen square (read it aloud / burn it; the city needs its sleep).

## The Pact of the Five Kingdoms

Five lands shut the Gate. Each gave one thing and keeps one lie.

| Land | Gave | Lie it keeps | Truth |
|---|---|---|---|
| Wardens of Frostfall Pass | The Gate Guardian, and the first Guardian's holy blood (the flasks) | "The Guardian protects us." | It protects the pact, not people; it reads hearts. |
| Order of Light, Hollow Cathedral | The bishop's confession, and the sacrificed city's name | "The Gate stays shut, at any price; it is called salvation." | The shrine was empty and the Order knew. |
| Thorn Court, Crimson Forest | Roots that hold the Gate shut from below | "The forest is neutral." | The forest witnessed the pact and keeps the names. A witness is not neutral, only patient. |
| The Ashen City | Itself: homes, forge, Niloofar's childhood | "The sacrifice was the city's choice." | The city had no vote. Its survivors are the Forsaken. |
| The Abyss Court | Its patience; it kept the ledger of souls | "We only name the price; the choice is yours." | It feeds on wrath and priced the White Devil's soul long ago. |

The pact was not a victory. It was a postponement, and its price
was paid by those who had no vote: the wounded man in the snow,
Kaveh, Niloofar, the Ashen City.

## Region truths

- **Frostfall Pass** — Snow covers footprints, not choices. The
  first mercy or first wrath starts the horns or the halo; the body
  betrays the choice before the mind admits it.
- **Hollow Cathedral** — God was not home. The bell still rings
  because people need its sound, not because anyone answers.
- **Crimson Forest** — The forest knows your name because its roots
  witnessed the pact beneath the Gate.
- **Ashen Fortress / City** — The city was sacrificed and called
  salvation. Here the confession either wakes it or puts it back
  to sleep.
- **The Abyss** — The Gate opens neither to heaven nor to hell; it
  opens to choice, and both crowns feed on yours.

## The hero

The White Devil is a name men gave him, before horns or halo were
complete. Both sides have already sold his soul — the Order prays
for it, the Abyss Court named its price — so he walks to the Gate
to make the choice his own and take his name back. His wound: his
body betrays his choices (mercilessness grows horns, mercy a halo).
His fear: that at the end he will no longer be a man, and no one
will be left to reach a hand toward him in the snow.

## Characters

- **Kaveh, the Wounded Knight** (knight) — Asked who pays the
  price; his own brothers answered with a wound. Wants to leave his
  oath with someone who asks the price, not only pays it.
- **Yunes, the Unburied Bishop** (priest) — Shut the Gate and
  called it salvation. His absolution is dead; his confession is
  not. Wants it carried to the city so he can find his grave.
- **Bahram, the Ashen Smith** (blacksmith) — Stayed because his
  forge was still warm, and called having nowhere to go "loyalty".
  Loyalty to people, not crowns. A clean sword does not make a
  clean man.
- **Niloofar, the Forsaken Child** (child) — Paid the price without
  a vote. Wants her doll and a hand that does not let go in the
  dark. Her mother's shadow still does not knock.
- **The Old Pilgrim** (companion) — Reached the shrine, found God
  not home, left his faith somewhere and walks to find it. Will
  not douse his lantern; that is companionship.
- **Layla, the Ash Merchant** — Broker between both sides. Names
  are cheap; lives are dear.

## Boss motives

- **Gate Guardian (Frostfall)** — A pact given flesh. Wants to keep
  the pact and read every heart. Fears the traveller with neither
  horns nor halo: the pact has no law for him. Dialogue (pre/mid/
  post) is fully written in `BOSS_DIALOGUE` and wired in loop.js:
  story card on wake, toast at phase 2, toast + pact codex on death.
- **The Pale Bishop (Cathedral)** — Voice of the faithless bell.
  Keeps the bell alive so the city never asks why the shrine was
  empty. Fears the bell's silence and a confession read aloud.
- **Ashen Warden** — Flame of the undying forge. Keeps the forge
  fed so the burned city neither sleeps nor wakes. Keeper of
  forgetting, not of the city.
- **Abyss Sovereign** — Crown beneath every ending. Wants to yield
  the throne and close the soul ledger. Fears the choice that feeds
  neither side: staying human.

Other bosses have pre/mid/post hook lines in the same voice
(`BOSS_DIALOGUE`), surfaced by the same loop.js path; full scenes
belong to their region slices.

## Frostfall slice beats (play order)

`FROSTFALL_BEATS` in narrative.js, completion derived from progress
by `quests.frostfallStoryBeats()`:

1. Arrival — only the shrines are still awake.
2. The wounded man (`wounded_man`) — first mercy/wrath.
3. The voice in the chest (`merchant_chest`, `price_of_ash`).
4. The pilgrims' lantern (`pilgrims_road`) — companionship.
5. Kaveh's fate (`knights_fate`, `knights_oath`) — the oath.
6. The Gate Guardian (`frost-guardian`) — the pact reads your heart.
7. The cathedral road — bells, far away. Holy Seal in hand.

## Endings

`ENDINGS` holds the main text; `ENDING_SCENES` adds a distinct
closing scene + epilogue per ending:

- **Ascension** — Footprints filled with light; the lantern, for
  once, not needed. An angel loses the right to err.
- **Damnation** — The Ashen City puts out its lights; the ledger
  closes. Power gave everything except the hand in the snow.
- **Humanity** — Footprints covered like any man's; a lantern stays
  lit in the pass. Staying human, every day anew.
- **Balance** — Both crowns shatter; silence is only silence. Keeper
  of the threshold, so no one else has to choose.

## Codex

New v9 entries: `crimson` (region, was missing), `five_kingdoms_pact`
(unlocked on Guardian death), `truth_vs_peace` (unlocked at the Last
Gate transition). Crimson region discovery now unlocks `crimson`
instead of `horns_and_halo` (that entry still unlocks via morality
form); revisiting Crimson unlocks the new entry for old saves.
