// White Devil v6 — progression data + pure stat math.
// PURE MODULE: no DOM, no imports, no game state. Safe to import from Node
// tests and from the browser alike. Treat exported tables as read-only.
//
// Conventions (aligned with the live demo tuning):
//  - Times are seconds. Distances/ranges are world px (canvas is 640x360).
//  - Longsword combo/heavy/air/plunge mirror world/level.js T + player.js
//    (15/17/25, heavy 40, air 16, plunge 30; light 13 stamina, heavy 24,
//    range 78 / heavy 92 / plunge 64), so swapping it in changes nothing.
//  - Morality is -100 (devil) .. +100 (angel); forms use morality.js
//    thresholds: devil < -25, angel > +25, else human.
//  - Enemy soul gains mirror player.js: husk 60, cult 90, wraith 80,
//    brute 160, boss 600.
//  - Effect values: "*Mul" keys are additive fractions (0.12 = +12%),
//    "critChance"/"defense"/"statusResist" are fractions (0.05 = 5%),
//    everything else is a flat add in its natural unit. See EFFECT_KEYS.
//  - Resistances are damage-taken multipliers: 1 neutral, 0.5 = takes
//    half, 1.25 = weak (takes +25%), 0 = immune.

export const DEFAULT_RELIC_SLOTS = 4;
export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

// Shared effect vocabulary for RELICS and SKILLS. computeStats() sums these.
export const EFFECT_KEYS = [
  'maxHp', 'maxStamina', 'staminaRegen', 'moveSpeedMul', 'rollCostMul',
  'flaskCount', 'flaskHeal', 'relicSlots', 'poise', 'defense',
  'damageMul', 'physicalDamageMul', 'holyDamageMul', 'abyssalDamageMul',
  'fireDamageMul', 'frostDamageMul', 'curseDamageMul',
  'critChance', 'critMul', 'counterMul', 'parryWindow', 'soulsGainMul',
  'bleedBuildup', 'frostBuildup', 'burnBuildup', 'curseBuildup',
  'corruptionBuildup', 'statusResist',
];

// ---------------------------------------------------------------- weapons
// Attack def: { startup, active, recovery, damage, poise, stamina, range,
//   lunge, damageType, statusBuildup:{status:amount}|null,
//   cancel:{ at, into:[...] } }
// `cancel.at` is seconds from attack start when the listed actions may
// interrupt recovery (normally startup+active, i.e. once the hit is out).
const atk = (startup, active, recovery, damage, poise, stamina, range,
  lunge, cancelInto, statusBuildup = null, damageType = 'physical') => ({
  startup, active, recovery, damage, poise, stamina, range, lunge,
  damageType, statusBuildup,
  cancel: { at: +(startup + active).toFixed(3), into: cancelInto },
});
const LIGHT_CANCEL = ['combo', 'roll', 'block'];
const END_CANCEL = ['roll', 'block'];

export const WEAPONS = {
  greatsword: {
    id: 'greatsword', class: 'greatsword',
    name: { fa: 'شمشیر بزرگِ سپید', en: 'Pale Greatsword' },
    desc: {
      fa: 'تیغه‌ای سنگین که با هر ضربه استخوان می‌شکند؛ کند، اما هیچ‌کس جلویش نمی‌ایستد.',
      en: 'A heavy blade that breaks bone with every swing; slow, but nothing stands before it.',
    },
    // Attribute scaling: attack-power fraction gained per point above 10.
    scaling: { strength: 0.014, dexterity: 0.002, faith: 0.004, abyss: 0.006 },
    element: { type: 'abyssal', share: 0.25 }, // share of damage dealt as element
    combo: [
      atk(0.140, 0.110, 0.300, 24, 3, 22, 96, 120, LIGHT_CANCEL),
      atk(0.140, 0.110, 0.320, 27, 3, 22, 96, 140, LIGHT_CANCEL),
      atk(0.180, 0.120, 0.440, 38, 5, 26, 100, 190, END_CANCEL),
    ],
    heavy: atk(0.260, 0.140, 0.520, 58, 7, 38, 104, 230, END_CANCEL),
    air: atk(0.090, 0.110, 0.240, 26, 3, 20, 92, 110, ['roll']),
    plunge: atk(0.080, 0.300, 0.360, 46, 6, 30, 76, 0, END_CANCEL),
  },
  longsword: {
    id: 'longsword', class: 'longsword',
    name: { fa: 'شمشیر بلندِ زائر', en: "Pilgrim's Longsword" },
    desc: {
      fa: 'شمشیر متعادل زائران قدیم؛ نه سنگین، نه سبک، همیشه آماده.',
      en: 'The balanced blade of the old pilgrims; neither heavy nor light, always ready.',
    },
    scaling: { strength: 0.006, dexterity: 0.006, faith: 0.008, abyss: 0.002 },
    element: { type: 'holy', share: 0.20 },
    combo: [
      atk(0.060, 0.090, 0.140, 15, 1, 13, 78, 150, LIGHT_CANCEL),
      atk(0.060, 0.090, 0.150, 17, 1, 13, 78, 172, LIGHT_CANCEL),
      atk(0.075, 0.100, 0.240, 25, 2, 13, 82, 212, END_CANCEL),
    ],
    heavy: atk(0.160, 0.120, 0.340, 40, 4, 24, 92, 250, END_CANCEL),
    air: atk(0.050, 0.100, 0.160, 16, 1, 12, 78, 130, ['roll']),
    plunge: atk(0.060, 0.300, 0.220, 30, 3, 18, 64, 0, END_CANCEL),
  },
  daggers: {
    id: 'daggers', class: 'daggers',
    name: { fa: 'خنجرهای دوقلوی خون', en: 'Twin Blood Daggers' },
    desc: {
      fa: 'دو خنجر کوتاه برای رقص نزدیک؛ هر برش، زخمی عمیق‌تر از قبلی باز می‌کند.',
      en: 'Twin short blades for a close dance; every cut opens a deeper wound than the last.',
    },
    scaling: { strength: 0.002, dexterity: 0.014, faith: 0.002, abyss: 0.006 },
    element: { type: 'abyssal', share: 0.15 },
    combo: [
      atk(0.035, 0.060, 0.080, 8, 1, 8, 56, 170, LIGHT_CANCEL, { bleed: 12 }),
      atk(0.035, 0.060, 0.080, 8, 1, 8, 56, 185, LIGHT_CANCEL, { bleed: 12 }),
      atk(0.040, 0.065, 0.090, 10, 1, 9, 58, 200, LIGHT_CANCEL, { bleed: 16 }),
      atk(0.055, 0.075, 0.200, 14, 2, 11, 60, 225, END_CANCEL, { bleed: 22 }),
    ],
    heavy: atk(0.110, 0.090, 0.300, 20, 2, 18, 62, 240, END_CANCEL, { bleed: 30 }),
    air: atk(0.030, 0.070, 0.110, 9, 1, 8, 56, 150, ['roll'], { bleed: 10 }),
    plunge: atk(0.045, 0.260, 0.200, 22, 2, 15, 52, 0, END_CANCEL, { bleed: 26 }),
  },
};

// ----------------------------------------------------------------- relics
// { id, slotCost, rarity, affinity, effect:{key,value}, name, desc }
// affinity ('holy'|'abyssal'|'human'|'any') is flavour/UI tint only;
// equipRelic() gates on slots alone.
const relic = (id, slotCost, rarity, affinity, key, value, fa, en, dfa, den) => ({
  id, slotCost, rarity, affinity, effect: { key, value },
  name: { fa, en }, desc: { fa: dfa, en: den },
});

export const RELICS = {
  halo_shard: relic('halo_shard', 2, 'rare', 'holy', 'holyDamageMul', 0.12,
    'تکهٔ هاله', 'Halo Shard',
    'تکه‌ای از هالهٔ فرشته‌ای سقوط‌کرده؛ آسیب مقدس را ۱۲٪ بیشتر می‌کند.',
    'A fragment of a fallen angel\u2019s halo; holy damage +12%.'),
  horn_fragment: relic('horn_fragment', 2, 'rare', 'abyssal', 'abyssalDamageMul', 0.12,
    'تکهٔ شاخ', 'Horn Fragment',
    'شاخ شکستهٔ شیطانی که نامش را کسی به یاد ندارد؛ آسیب مغاکی را ۱۲٪ بیشتر می‌کند.',
    'The broken horn of a devil whose name no one remembers; abyssal damage +12%.'),
  saints_heart: relic('saints_heart', 3, 'epic', 'holy', 'maxHp', 25,
    'قلب قدیس', "Saint's Heart",
    'هنوز می‌تپد. حداکثر جان +۲۵.',
    'It still beats. Max HP +25.'),
  iron_vow: relic('iron_vow', 2, 'uncommon', 'human', 'poise', 15,
    'پیمان آهنین', 'Iron Vow',
    'سوگندی که روی آهن حک شده؛ تعادل و ایستادگی +۱۵.',
    'An oath carved into iron; poise +15.'),
  pilgrim_boots: relic('pilgrim_boots', 1, 'common', 'human', 'moveSpeedMul', 0.06,
    'چکمهٔ زائر', "Pilgrim's Boots",
    'هزار فرسنگ برف را دیده‌اند؛ سرعت حرکت +۶٪.',
    'They have seen a thousand leagues of snow; move speed +6%.'),
  blood_chalice: relic('blood_chalice', 2, 'rare', 'abyssal', 'flaskHeal', 18,
    'جام خون', 'Blood Chalice',
    'خون مقدس در آن غلیظ‌تر می‌شود؛ درمان هر جرعه +۱۸.',
    'Holy blood thickens within it; flask healing +18.'),
  soul_lantern: relic('soul_lantern', 1, 'uncommon', 'any', 'soulsGainMul', 0.15,
    'فانوس روح', 'Soul Lantern',
    'ارواح سرگردان به نورش جذب می‌شوند؛ روح دریافتی +۱۵٪.',
    'Wandering souls are drawn to its light; souls gained +15%.'),
  frost_seal: relic('frost_seal', 2, 'rare', 'any', 'frostBuildup', 10,
    'مهر یخبندان', 'Frost Seal',
    'سرمای دره در آن زندانی است؛ هر ضربه +۱۰ انباشت سرمازدگی.',
    'The valley\u2019s cold is imprisoned in it; +10 frost buildup per hit.'),
  ember_seal: relic('ember_seal', 2, 'rare', 'any', 'burnBuildup', 10,
    'مهر اخگر', 'Ember Seal',
    'اخگری که هرگز خاموش نمی‌شود؛ هر ضربه +۱۰ انباشت سوختگی.',
    'An ember that never dies; +10 burn buildup per hit.'),
  grave_bell: relic('grave_bell', 1, 'uncommon', 'any', 'statusResist', 0.20,
    'زنگ گور', 'Grave Bell',
    'صدایش نفرین‌ها را دور می‌کند؛ مقاومت در برابر وضعیت‌ها +۲۰٪.',
    'Its tolling keeps curses at bay; status resistance +20%.'),
  quickstep_charm: relic('quickstep_charm', 1, 'uncommon', 'human', 'rollCostMul', -0.15,
    'طلسم گام سبک', 'Quickstep Charm',
    'غلتیدن سبک‌تر می‌شود؛ هزینهٔ استقامت غلت −۱۵٪.',
    'Rolling feels lighter; roll stamina cost \u221215%.'),
  executioners_mark: relic('executioners_mark', 2, 'epic', 'abyssal', 'counterMul', 0.25,
    'نشان جلاد', "Executioner's Mark",
    'ضربهٔ پس از دفع یا گریز بی‌نقص، ۲۵٪ مرگبارتر است.',
    'Counter hits after a parry or perfect dodge deal +25% damage.'),
};

// ----------------------------------------------------------------- skills
// Three trees, 6 nodes each. Shape per tree: root -> two branches ->
// capstone requiring both branch ends. cost is in souls; requires lists
// node ids that must already be owned. Morality is NOT gated here (the
// trees are the temptation); canUnlock() checks ownership + souls only.
const skill = (id, tree, tier, cost, requires, key, value, fa, en, dfa, den) => ({
  id, tree, tier, cost, requires, effect: { key, value },
  name: { fa, en }, desc: { fa: dfa, en: den },
});

export const SKILLS = {
  holy: [
    skill('holy_radiant_edge', 'holy', 1, 120, [], 'holyDamageMul', 0.08,
      'تیغهٔ تابان', 'Radiant Edge',
      'نور بر لبهٔ شمشیر می‌نشیند؛ آسیب مقدس +۸٪.', 'Light settles on the blade\u2019s edge; holy damage +8%.'),
    skill('holy_mending', 'holy', 2, 200, ['holy_radiant_edge'], 'flaskHeal', 12,
      'التیام', 'Mending',
      'دعای کوتاه، درمان عمیق‌تر؛ درمان هر جرعه +۱۲.', 'A short prayer, a deeper cure; flask healing +12.'),
    skill('holy_aegis', 'holy', 2, 200, ['holy_radiant_edge'], 'defense', 0.06,
      'سپر نور', 'Aegis of Light',
      'نوری نامرئی ضربه‌ها را می‌گیرد؛ آسیب دریافتی −۶٪.', 'Unseen light catches blows; damage taken \u22126%.'),
    skill('holy_dawn_step', 'holy', 3, 350, ['holy_mending'], 'staminaRegen', 8,
      'گام سپیده‌دم', 'Dawn Step',
      'نفس با طلوع هماهنگ می‌شود؛ بازیابی استقامت +۸ در ثانیه.', 'Breath keeps time with the dawn; stamina regen +8/s.'),
    skill('holy_absolution', 'holy', 3, 350, ['holy_aegis'], 'statusResist', 0.25,
      'آمرزش', 'Absolution',
      'گناهان شسته می‌شوند؛ مقاومت در برابر وضعیت‌ها +۲۵٪.', 'Sins are washed away; status resistance +25%.'),
    skill('holy_seraph', 'holy', 4, 800, ['holy_dawn_step', 'holy_absolution'], 'holyDamageMul', 0.22,
      'سرافیم', 'Seraph',
      'بال‌ها از نور روییده‌اند؛ آسیب مقدس +۲۲٪.', 'Wings grown from light; holy damage +22%.'),
  ],
  abyssal: [
    skill('abyss_hunger', 'abyssal', 1, 120, [], 'damageMul', 0.06,
      'گرسنگی', 'Hunger',
      'مغاک از درون می‌خورد و قوی‌تر می‌کند؛ همهٔ آسیب‌ها +۶٪.', 'The abyss eats from within and makes you stronger; all damage +6%.'),
    skill('abyss_blood_rite', 'abyssal', 2, 200, ['abyss_hunger'], 'bleedBuildup', 10,
      'آیین خون', 'Blood Rite',
      'هر برش، خون بیشتری می‌طلبد؛ هر ضربه +۱۰ انباشت خون‌ریزی.', 'Every cut demands more blood; +10 bleed buildup per hit.'),
    skill('abyss_shadow_step', 'abyssal', 2, 200, ['abyss_hunger'], 'rollCostMul', -0.20,
      'گام سایه', 'Shadow Step',
      'سایه جلوتر از تن می‌غلتد؛ هزینهٔ غلت −۲۰٪.', 'The shadow rolls ahead of the body; roll cost \u221220%.'),
    skill('abyss_devour', 'abyssal', 3, 350, ['abyss_blood_rite'], 'soulsGainMul', 0.20,
      'بلعیدن', 'Devour',
      'هیچ روحی هدر نمی‌رود؛ روح دریافتی +۲۰٪.', 'No soul goes to waste; souls gained +20%.'),
    skill('abyss_corrupt_touch', 'abyssal', 3, 350, ['abyss_shadow_step'], 'corruptionBuildup', 12,
      'لمس فساد', 'Corrupt Touch',
      'فساد از نوک انگشتان می‌چکد؛ هر ضربه +۱۲ انباشت فساد.', 'Corruption drips from your fingertips; +12 corruption buildup per hit.'),
    skill('abyss_white_devil', 'abyssal', 4, 800, ['abyss_devour', 'abyss_corrupt_touch'], 'abyssalDamageMul', 0.22,
      'شیطان سپید', 'White Devil',
      'نامت همان چیزی شد که از آن می‌ترسیدی؛ آسیب مغاکی +۲۲٪.', 'Your name became the thing you feared; abyssal damage +22%.'),
  ],
  human: [
    skill('human_vigor', 'human', 1, 100, [], 'maxHp', 15,
      'توان', 'Vigor',
      'تن انسان، سرسخت‌تر از آن است که فکر می‌کنند؛ حداکثر جان +۱۵.', 'The human body is hardier than they think; max HP +15.'),
    skill('human_endurance', 'human', 2, 180, ['human_vigor'], 'maxStamina', 20,
      'استقامت', 'Endurance',
      'نفس عمیق‌تر، گام بلندتر؛ حداکثر استقامت +۲۰.', 'Deeper breath, longer stride; max stamina +20.'),
    skill('human_footwork', 'human', 2, 180, ['human_vigor'], 'moveSpeedMul', 0.07,
      'چابکی پا', 'Footwork',
      'برف زیر پا کمتر می‌لغزد؛ سرعت حرکت +۷٪.', 'The snow slips less underfoot; move speed +7%.'),
    skill('human_opportunist', 'human', 3, 320, ['human_endurance'], 'critChance', 0.08,
      'فرصت‌طلب', 'Opportunist',
      'چشم، نقطهٔ ضعف را پیدا می‌کند؛ شانس ضربهٔ بحرانی +۸٪.', 'The eye finds the weak point; crit chance +8%.'),
    skill('human_parry_master', 'human', 3, 320, ['human_footwork'], 'parryWindow', 0.06,
      'استاد دفع', 'Parry Master',
      'زمان، یک لحظه می‌ایستد؛ پنجرهٔ دفع +۰٫۰۶ ثانیه.', 'Time stands still for a moment; parry window +0.06s.'),
    skill('human_undying', 'human', 4, 700, ['human_opportunist', 'human_parry_master'], 'flaskCount', 1,
      'نامیرا', 'Undying',
      'یک جرعهٔ دیگر، یک شانس دیگر؛ +۱ فلاسک.', 'One more draught, one more chance; +1 flask.'),
  ],
};

// Flat id -> node lookup (built once; SKILLS stays the tree-shaped export).
export const SKILL_BY_ID = Object.fromEntries(
  Object.values(SKILLS).flat().map((s) => [s.id, s]));

// ------------------------------------------------------------------ items
// kind: 'consumable' | 'key' | 'material' | 'bossSoul'
// effect is null for keys/materials; soulValue is what consuming/selling
// grants (boss souls are worth consuming only by choice — keep or spend).
const item = (id, kind, rarity, stack, effect, soulValue, fa, en, dfa, den) => ({
  id, kind, rarity, stack, effect, soulValue,
  name: { fa, en }, desc: { fa: dfa, en: den },
});

export const ITEMS = {
  holy_blood_flask: item('holy_blood_flask', 'consumable', 'common', 3,
    { key: 'heal', value: 42 }, 0,
    'فلاسک خون مقدس', 'Flask of Holy Blood',
    'جرعه‌ای که زخم را می‌بندد؛ ۴۲ جان برمی‌گرداند.', 'A draught that closes wounds; restores 42 HP.'),
  stamina_tonic: item('stamina_tonic', 'consumable', 'common', 5,
    { key: 'staminaRegenBuff', value: 20, duration: 30 }, 20,
    'معجون نفس', 'Breath Tonic',
    'نفس را تند می‌کند؛ بازیابی استقامت +۲۰ برای ۳۰ ثانیه.', 'Quickens the breath; stamina regen +20 for 30s.'),
  cleansing_salt: item('cleansing_salt', 'consumable', 'uncommon', 5,
    { key: 'cleanseStatus', value: 1 }, 30,
    'نمک تطهیر', 'Cleansing Salt',
    'همهٔ انباشت وضعیت‌ها را پاک می‌کند.', 'Clears all status buildup.'),
  throwing_knife: item('throwing_knife', 'consumable', 'common', 20,
    { key: 'throwDamage', value: 18, damageType: 'physical', statusBuildup: { bleed: 15 } }, 5,
    'کارد پرتابی', 'Throwing Knife',
    'برای فاصله‌ای که شمشیر نمی‌رسد؛ ۱۸ آسیب و خون‌ریزی.', 'For the distance a sword cannot reach; 18 damage and bleed.'),
  firebomb: item('firebomb', 'consumable', 'uncommon', 10,
    { key: 'throwDamage', value: 34, damageType: 'fire', statusBuildup: { burn: 40 } }, 25,
    'بمب آتشین', 'Firebomb',
    'آتش در شیشه؛ ۳۴ آسیب آتشین.', 'Fire in a bottle; 34 fire damage.'),
  frost_bomb: item('frost_bomb', 'consumable', 'uncommon', 10,
    { key: 'throwDamage', value: 26, damageType: 'frost', statusBuildup: { frost: 45 } }, 25,
    'بمب یخی', 'Frost Bomb',
    'سرمای دره، فشرده در شیشه؛ ۲۶ آسیب سرما.', 'The valley\u2019s cold, bottled; 26 frost damage.'),
  soul_shard: item('soul_shard', 'consumable', 'common', 99,
    { key: 'gainSouls', value: 100 }, 100,
    'تکهٔ روح', 'Soul Shard',
    'روحی کوچک و سرگردان؛ مصرفش ۱۰۰ روح می‌دهد.', 'A small wandering soul; consume for 100 souls.'),
  gate_key: item('gate_key', 'key', 'rare', 1, null, 0,
    'کلید دروازه', 'Gate Key',
    'کلید سنگین دروازهٔ نگهبان؛ سردتر از برف است.', 'The heavy key to the Guardian\u2019s gate; colder than snow.'),
  shrine_key: item('shrine_key', 'key', 'epic', 1, null, 0,
    'کلید زیارتگاه', 'Shrine Key',
    'درهای بستهٔ زیارتگاه‌های قدیم را باز می‌کند.', 'Opens the sealed doors of the old shrines.'),
  pale_iron: item('pale_iron', 'material', 'uncommon', 99, null, 40,
    'آهن سپید', 'Pale Iron',
    'فلزی رنگ‌پریده برای ارتقای سلاح.', 'Pale metal for upgrading weapons.'),
  grave_ash: item('grave_ash', 'material', 'common', 99, null, 15,
    'خاکستر گور', 'Grave Ash',
    'خاکستر مردگانی که آرام نگرفتند.', 'Ash of the dead who never rested.'),
  frost_crystal: item('frost_crystal', 'material', 'rare', 99, null, 90,
    'بلور یخبندان', 'Frost Crystal',
    'در دست ذوب نمی‌شود؛ برای آغشتن سلاح به سرما.', 'It does not melt in the hand; used to imbue weapons with frost.'),
  ember_heart: item('ember_heart', 'material', 'rare', 99, null, 90,
    'قلب اخگر', 'Ember Heart',
    'هنوز گرم است؛ برای آغشتن سلاح به آتش.', 'Still warm; used to imbue weapons with fire.'),
  gate_guardian_soul: item('gate_guardian_soul', 'bossSoul', 'legendary', 1,
    { key: 'gainSouls', value: 1500 }, 1500,
    'روح نگهبان دروازه', 'Soul of the Gate Guardian',
    'روح نگهبانی که قرن‌ها جلوی دروازه ایستاد؛ مصرفش ۱۵۰۰ روح می‌دهد، یا نگهش دار.',
    'Soul of the guardian who stood at the gate for centuries; consume for 1500 souls, or keep it.'),
  nameless_saint_soul: item('nameless_saint_soul', 'bossSoul', 'legendary', 1,
    { key: 'gainSouls', value: 2500 }, 2500,
    'روح قدیس بی‌نام', 'Soul of the Nameless Saint',
    'قدیسی که نامش را از تاریخ پاک کردند؛ مصرفش ۲۵۰۰ روح می‌دهد، یا نگهش دار.',
    'A saint whose name was erased from history; consume for 2500 souls, or keep it.'),
};

// ------------------------------------------------------------- enemy loot
// souls: fixed grant matching player.js (min==max today; range-ready).
// drops: chance is 0..1 per kill; guaranteed drops use chance 1.
export const ENEMY_LOOT = {
  husk: { souls: { min: 60, max: 60 }, drops: [
    { item: 'grave_ash', chance: 0.45, min: 1, max: 2 },
    { item: 'throwing_knife', chance: 0.15, min: 1, max: 3 },
    { item: 'pale_iron', chance: 0.08, min: 1, max: 1 },
  ] },
  cult: { souls: { min: 90, max: 90 }, drops: [
    { item: 'soul_shard', chance: 0.30, min: 1, max: 1 },
    { item: 'cleansing_salt', chance: 0.20, min: 1, max: 1 },
    { item: 'firebomb', chance: 0.12, min: 1, max: 2 },
  ] },
  wraith: { souls: { min: 80, max: 80 }, drops: [
    { item: 'grave_ash', chance: 0.35, min: 1, max: 2 },
    { item: 'frost_crystal', chance: 0.10, min: 1, max: 1 },
    { item: 'soul_shard', chance: 0.15, min: 1, max: 1 },
  ] },
  brute: { souls: { min: 160, max: 160 }, drops: [
    { item: 'pale_iron', chance: 0.65, min: 1, max: 2 },
    { item: 'stamina_tonic', chance: 0.25, min: 1, max: 1 },
    { item: 'ember_heart', chance: 0.12, min: 1, max: 1 },
  ] },
  boss: { souls: { min: 600, max: 600 }, drops: [
    { item: 'gate_guardian_soul', chance: 1, min: 1, max: 1 },
    { item: 'gate_key', chance: 1, min: 1, max: 1 },
    { item: 'pale_iron', chance: 1, min: 3, max: 3 },
  ] },
};

// ------------------------------------------------------------ status defs
// Buildup model: hits add buildup; at `threshold` the status procs, buildup
// resets, and the effect runs for `duration`. Buildup decays after
// `decayDelay` seconds without a new hit. procDamagePct is a fraction of
// the victim's max HP (bleed/frost burst); tickDamagePerSec is flat DoT.
// modifiers apply while active (fractions, e.g. moveSpeedMul -0.35).
export const STATUS_DEFS = {
  bleed: {
    id: 'bleed', name: { fa: 'خون‌ریزی', en: 'Bleed' }, color: '#c81e1e',
    threshold: 100, decayPerSec: 6, decayDelay: 2.5, duration: 0,
    procDamagePct: 0.12, tickDamagePerSec: 0, modifiers: {},
    desc: { fa: 'زخم باز می‌شود؛ ۱۲٪ از حداکثر جان را یکجا می‌گیرد.',
      en: 'The wound bursts open; deals 12% of max HP at once.' },
  },
  frost: {
    id: 'frost', name: { fa: 'سرمازدگی', en: 'Frostbite' }, color: '#9fd4ff',
    threshold: 100, decayPerSec: 8, decayDelay: 2.0, duration: 4,
    procDamagePct: 0.06, tickDamagePerSec: 0,
    modifiers: { moveSpeedMul: -0.35, staminaRegenMul: -0.40, damageTakenMul: 0.15 },
    desc: { fa: 'تن یخ می‌زند؛ کندتر حرکت می‌کند و آسیب بیشتری می‌گیرد.',
      en: 'The body freezes; moves slower and takes more damage.' },
  },
  burn: {
    id: 'burn', name: { fa: 'سوختگی', en: 'Burn' }, color: '#ff8a3a',
    threshold: 100, decayPerSec: 10, decayDelay: 1.5, duration: 5,
    procDamagePct: 0, tickDamagePerSec: 4,
    modifiers: { defenseMul: -0.10 },
    desc: { fa: 'آتش می‌سوزاند؛ ۴ آسیب در ثانیه برای ۵ ثانیه.',
      en: 'Fire keeps burning; 4 damage per second for 5 seconds.' },
  },
  curse: {
    id: 'curse', name: { fa: 'نفرین', en: 'Curse' }, color: '#b48ae0',
    threshold: 100, decayPerSec: 4, decayDelay: 3.0, duration: 12,
    procDamagePct: 0, tickDamagePerSec: 0,
    modifiers: { maxHpMul: -0.25, healMul: -0.50 },
    desc: { fa: 'نفرین جان را می‌خورد؛ حداکثر جان −۲۵٪ و درمان نصف می‌شود.',
      en: 'The curse eats at life; max HP \u221225% and healing halved.' },
  },
  corruption: {
    id: 'corruption', name: { fa: 'فساد', en: 'Corruption' }, color: '#7de08a',
    threshold: 100, decayPerSec: 5, decayDelay: 3.0, duration: 10,
    procDamagePct: 0, tickDamagePerSec: 2,
    modifiers: { damageTakenMul: 0.20, moralityPerSec: -1 },
    desc: { fa: 'فساد مغاک در رگ‌ها می‌دود؛ آسیب دریافتی +۲۰٪ و اخلاق به سوی شیطان می‌لغزد.',
      en: 'Abyssal corruption runs in the veins; damage taken +20% and morality slides toward devil.' },
  },
};

// --------------------------------------------------------- damage & resists
export const DAMAGE_TYPES = {
  physical: { id: 'physical', name: { fa: 'فیزیکی', en: 'Physical' }, color: '#e8ddc8' },
  holy: { id: 'holy', name: { fa: 'مقدس', en: 'Holy' }, color: '#f0d48a' },
  abyssal: { id: 'abyssal', name: { fa: 'مغاکی', en: 'Abyssal' }, color: '#e0483a' },
  fire: { id: 'fire', name: { fa: 'آتش', en: 'Fire' }, color: '#ff8a3a' },
  frost: { id: 'frost', name: { fa: 'سرما', en: 'Frost' }, color: '#9fd4ff' },
  curse: { id: 'curse', name: { fa: 'نفرین', en: 'Curse' }, color: '#b48ae0' },
};

// Damage-taken multiplier per enemy type (see header). Missing type = 1.
export const ENEMY_RESISTANCES = {
  husk:   { physical: 1.00, holy: 1.25, abyssal: 0.85, fire: 1.15, frost: 0.90, curse: 1.00 },
  cult:   { physical: 1.00, holy: 0.70, abyssal: 1.20, fire: 1.00, frost: 1.00, curse: 0.60 },
  wraith: { physical: 0.55, holy: 1.40, abyssal: 0.80, fire: 1.10, frost: 0.70, curse: 1.15 },
  brute:  { physical: 0.80, holy: 1.00, abyssal: 1.00, fire: 0.90, frost: 1.20, curse: 0.90 },
  boss:   { physical: 0.90, holy: 1.10, abyssal: 1.10, fire: 0.85, frost: 0.85, curse: 0.50 },
};

// ------------------------------------------------------------ pure helpers
const num = (v, d) => (Number.isFinite(+v) ? +v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const asIdSet = (owned) => {
  if (!owned) return new Set();
  if (owned instanceof Set) return new Set(owned);
  if (Array.isArray(owned)) return new Set(owned.map((o) => (o && o.id) || o));
  if (typeof owned === 'object') return new Set(Object.keys(owned).filter((k) => owned[k]));
  return new Set();
};
export function moralityFormOf(morality) {
  if (typeof morality === 'string') return morality; // 'devil'|'angel'|'human'
  const m = clamp(num(morality, 0), -100, 100);
  return m < -25 ? 'devil' : m > 25 ? 'angel' : 'human';
}
export function damageAfterResistance(damage, damageType, enemyType) {
  const table = ENEMY_RESISTANCES[enemyType];
  const mul = table && Number.isFinite(table[damageType]) ? table[damageType] : 1;
  return +(Math.max(0, num(damage, 0)) * mul).toFixed(4);
}

// Detailed unlock check; canUnlock() is its boolean form.
// skill: node id or node object. owned: array/Set/map of owned node ids.
export function unlockCheck(skill, owned, souls) {
  const node = typeof skill === 'string' ? SKILL_BY_ID[skill] : skill;
  if (!node || !SKILL_BY_ID[node.id]) return { ok: false, reason: 'unknown-skill', missing: [], cost: 0 };
  const have = asIdSet(owned);
  if (have.has(node.id)) return { ok: false, reason: 'already-owned', missing: [], cost: node.cost };
  const missing = node.requires.filter((r) => !have.has(r));
  if (missing.length) return { ok: false, reason: 'missing-requires', missing, cost: node.cost };
  if (num(souls, 0) < node.cost) return { ok: false, reason: 'not-enough-souls', missing: [], cost: node.cost };
  return { ok: true, reason: 'ok', missing: [], cost: node.cost };
}
export function canUnlock(skill, owned, souls) {
  return unlockCheck(skill, owned, souls).ok;
}

// Relic slot validation. equipped: array of relic ids (or objects).
// Returns a NEW equipped list on success; never mutates the input.
export function equipRelic(equipped, relicId, maxSlots = DEFAULT_RELIC_SLOTS) {
  const list = (Array.isArray(equipped) ? equipped : []).map((r) => (r && r.id) || r);
  const cap = Math.max(0, Math.floor(num(maxSlots, DEFAULT_RELIC_SLOTS)));
  const used = list.reduce((sum, id) => sum + (RELICS[id] ? RELICS[id].slotCost : 0), 0);
  const relic = RELICS[relicId && relicId.id ? relicId.id : relicId];
  if (!relic) return { ok: false, reason: 'unknown-relic', equipped: list, used, maxSlots: cap };
  if (list.includes(relic.id)) return { ok: false, reason: 'already-equipped', equipped: list, used, maxSlots: cap };
  if (used + relic.slotCost > cap) return { ok: false, reason: 'not-enough-slots', equipped: list, used, maxSlots: cap };
  return { ok: true, reason: 'ok', equipped: [...list, relic.id], used: used + relic.slotCost, maxSlots: cap };
}
export function canEquipRelic(equipped, relicId, maxSlots = DEFAULT_RELIC_SLOTS) {
  return equipRelic(equipped, relicId, maxSlots).ok;
}

// ------------------------------------------------------------- stat math
// computeStats(base, weapon, relics, skills, attrs, morality)
//   base:     partial { maxHp, maxStamina, staminaRegen, moveSpeed,
//             rollCost, flaskCount, flaskHeal, relicSlots, poise, defense }
//             (defaults = live demo: 100 HP, 100 stamina, 3 flasks,
//             heal 42, roll 19, run 262)
//   weapon:   weapon id or WEAPONS entry (default 'longsword')
//   relics:   array of relic ids/objects        skills: array/Set of ids
//   attrs:    { vitality, endurance, strength, dexterity, faith, abyss }
//             (aliases vit/end/str/dex/fai; default 10 each)
//   morality: -100..100 or 'devil'|'angel'|'human'
// Unknown ids are ignored and reported in `unknown`, never thrown on.
// Form bonuses mirror player.js: devil +18% damage; angel flask heal
// 58 instead of 42 (+16) and +10% holy; human +5% souls, +4 stamina regen.
export function computeStats(base = {}, weapon = 'longsword', relics = [],
  skills = [], attrs = {}, morality = 0) {
  base = base && typeof base === 'object' ? base : {};
  attrs = attrs && typeof attrs === 'object' ? attrs : {};
  const unknown = [];
  const wpn = (typeof weapon === 'string' ? WEAPONS[weapon] : weapon) || WEAPONS.longsword;
  if (typeof weapon === 'string' && !WEAPONS[weapon]) unknown.push(weapon);

  const fx = {}; // summed effect bag
  const addFx = (effect) => {
    if (effect && typeof effect.key === 'string')
      fx[effect.key] = (fx[effect.key] || 0) + num(effect.value, 0);
  };
  const relicIds = (Array.isArray(relics) ? relics : []).map((r) => (r && r.id) || r);
  for (const id of relicIds) (RELICS[id] ? addFx(RELICS[id].effect) : unknown.push(id));
  for (const id of asIdSet(skills)) (SKILL_BY_ID[id] ? addFx(SKILL_BY_ID[id].effect) : unknown.push(id));
  const F = (key) => fx[key] || 0;

  const attr = (name, alias) => clamp(num(attrs[name] ?? attrs[alias], 10), 1, 99);
  const A = {
    vitality: attr('vitality', 'vit'), endurance: attr('endurance', 'end'),
    strength: attr('strength', 'str'), dexterity: attr('dexterity', 'dex'),
    faith: attr('faith', 'fai'), abyss: attr('abyss', 'aby'),
  };
  const form = moralityFormOf(morality);
  const formFx = form === 'devil' ? { damageMul: 0.18 }
    : form === 'angel' ? { flaskHeal: 16, holyDamageMul: 0.10 }
    : { soulsGainMul: 0.05, staminaRegen: 4 };

  const scaling = wpn.scaling || {};
  const attackPower = 1 + Object.keys(scaling).reduce(
    (sum, k) => sum + Math.max(0, (A[k] ?? 10) - 10) * num(scaling[k], 0), 0);
  const damageMul = 1 + F('damageMul') + (formFx.damageMul || 0);
  const typeMul = (t) => 1 + F(t + 'DamageMul') + (formFx[t + 'DamageMul'] || 0);

  const scaleAttack = (a) => {
    const physical = a.damage * (1 - (wpn.element ? wpn.element.share : 0));
    const elemental = wpn.element ? a.damage * wpn.element.share : 0;
    const buildup = { ...(a.statusBuildup || {}) };
    for (const s of Object.keys(STATUS_DEFS))
      if (F(s + 'Buildup')) buildup[s] = (buildup[s] || 0) + F(s + 'Buildup');
    return {
      ...a, cancel: { ...a.cancel, into: [...a.cancel.into] },
      damage: Math.round(physical * attackPower * damageMul * typeMul('physical')),
      elementalDamage: Math.round(elemental * attackPower * damageMul *
        (wpn.element ? typeMul(wpn.element.type) : 1)),
      elementalType: wpn.element ? wpn.element.type : null,
      stamina: Math.max(1, Math.round(a.stamina)),
      statusBuildup: Object.keys(buildup).length ? buildup : null,
    };
  };

  return {
    form, weaponId: wpn.id, attrs: A, effects: fx, unknown,
    maxHp: Math.max(1, Math.round(num(base.maxHp ?? base.hp, 100)
      + (A.vitality - 10) * 7 + F('maxHp'))),
    maxStamina: Math.max(1, Math.round(num(base.maxStamina ?? base.st, 100)
      + (A.endurance - 10) * 5 + F('maxStamina'))),
    staminaRegen: Math.max(0, num(base.staminaRegen, 36) + F('staminaRegen')
      + (formFx.staminaRegen || 0)),
    moveSpeed: Math.max(1, Math.round(num(base.moveSpeed, 262) * (1 + F('moveSpeedMul')))),
    rollCost: Math.max(1, Math.round(num(base.rollCost, 19) * (1 + F('rollCostMul')))),
    flaskCount: Math.max(0, Math.round(num(base.flaskCount, 3) + F('flaskCount'))),
    flaskHeal: Math.max(0, Math.round(num(base.flaskHeal, 42) + F('flaskHeal')
      + (formFx.flaskHeal || 0))),
    relicSlots: Math.max(0, Math.round(num(base.relicSlots, DEFAULT_RELIC_SLOTS) + F('relicSlots'))),
    relicSlotsUsed: relicIds.reduce((s, id) => s + (RELICS[id] ? RELICS[id].slotCost : 0), 0),
    poise: Math.max(0, num(base.poise, 30) + F('poise')),
    defense: clamp(num(base.defense, 0) + F('defense'), 0, 0.75),
    attackPower: +attackPower.toFixed(4),
    damageMul: +damageMul.toFixed(4),
    holyDamageMul: +typeMul('holy').toFixed(4),
    abyssalDamageMul: +typeMul('abyssal').toFixed(4),
    critChance: clamp(0.03 + F('critChance'), 0, 1),
    critMul: 1.5 + F('critMul'),
    counterMul: 1.8 + F('counterMul'), // player.js counter is x1.8
    parryWindow: 0.18 + F('parryWindow'), // player.js parry window
    soulsGainMul: +(1 + F('soulsGainMul') + (formFx.soulsGainMul || 0)).toFixed(4),
    statusResist: clamp(F('statusResist'), 0, 0.9),
    statusBuildup: Object.fromEntries(Object.keys(STATUS_DEFS)
      .map((s) => [s, F(s + 'Buildup')])),
    attacks: {
      combo: wpn.combo.map(scaleAttack),
      heavy: scaleAttack(wpn.heavy),
      air: scaleAttack(wpn.air),
      plunge: scaleAttack(wpn.plunge),
    },
  };
}
