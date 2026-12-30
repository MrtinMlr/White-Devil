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
const LIGHT_CANCEL = ['combo', 'roll', 'block', 'skill'];
const END_CANCEL = ['roll', 'block', 'skill'];

export const WEAPONS = {
  // Bare fists (audit4 #3): a REAL unarmed weapon so fists_only / replay
  // 'fists' are playable. Deliberately weak + short (combo ~40% of
  // longsword, range 52 vs 78), no element, no weapon skill, cannot be
  // upgraded/infused/socketed (extras guards), always equipable for free
  // in the bag (menu) — it is never bought or added to weaponsOwned.
  none: {
    id: 'none', class: 'fists', unarmed: true,
    name: { fa: 'مشت خالی', en: 'Bare Fists' },
    desc: {
      fa: 'بدون سلاح؛ مشت‌های خودت. کوتاه، ضعیف، اما همیشه با توست.',
      en: 'No weapon; your own fists. Short and weak, but always with you.',
    },
    scaling: { strength: 0.008, dexterity: 0.004, faith: 0, abyss: 0 },
    element: null,
    visual: { kind: 'fists', len: 16, width: 3, guard: 0, blade: '#d8b48f', edge: '#8a6a4a', shine: '#ffe9c9', grip: '#8a6a4a', gem: null, trail: '#e8d8c0', offhand: { len: 15, width: 3, angleOffset: -0.5 } },
    combo: [
      atk(0.045, 0.070, 0.110, 6, 1, 9, 52, 165, LIGHT_CANCEL),
      atk(0.045, 0.070, 0.110, 6, 1, 9, 52, 180, LIGHT_CANCEL),
      atk(0.060, 0.080, 0.190, 9, 2, 11, 54, 205, END_CANCEL),
    ],
    heavy: atk(0.130, 0.100, 0.300, 15, 3, 20, 56, 235, END_CANCEL),
    air: atk(0.040, 0.080, 0.130, 7, 1, 9, 52, 140, ['roll']),
    plunge: atk(0.050, 0.260, 0.200, 13, 2, 15, 48, 0, END_CANCEL),
  },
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
    visual: { kind: 'greatsword', len: 56, width: 5.2, guard: 9, blade: '#c8d2de', edge: '#39424e', shine: '#ffffff', grip: '#241a30', gem: '#a678ff', trail: '#c4a6ff', offhand: null },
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
    visual: { kind: 'longsword', len: 43, width: 3.4, guard: 6, blade: '#aebfd2', edge: '#39424e', shine: '#f4f9ff', grip: '#3a2a1c', gem: '#e8c877', trail: '#cfe4ff', offhand: null },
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
    visual: { kind: 'daggers', len: 27, width: 2.4, guard: 3.5, blade: '#d8c9c9', edge: '#4a2028', shine: '#fff0f0', grip: '#2c1418', gem: '#c81e1e', trail: '#ff8090', offhand: { len: 25, width: 2.2, angleOffset: -0.55 } },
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
  blood_chalice: relic('blood_chalice', 2, 'rare', 'abyssal', 'physicalDamageMul', 0.10,
    'جام خون', 'Blood Chalice',
    'خون در آن غلیظ می‌شود و بازو را سنگین‌تر می‌کند؛ آسیب فیزیکی +۱۰٪.',
    'Blood thickens within it and heavies the arm; physical damage +10%.'),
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
  grave_bell: relic('grave_bell', 1, 'uncommon', 'any', 'relicSlots', 1,
    'زنگ گور', 'Grave Bell',
    'صدایش جا برای یک یادگار دیگر باز می‌کند؛ +۱ اسلات یادگار.',
    'Its tolling makes room for one more relic; +1 relic slot.'),
  quickstep_charm: relic('quickstep_charm', 1, 'uncommon', 'human', 'rollCostMul', -0.15,
    'طلسم گام سبک', 'Quickstep Charm',
    'غلتیدن سبک‌تر می‌شود؛ هزینهٔ استقامت غلت −۱۵٪.',
    'Rolling feels lighter; roll stamina cost \u221215%.'),
  frost_heart: relic('frost_heart', 2, 'rare', 'any', 'frostBuildup', 14,
    'قلب یخبندان', 'Frost Heart',
    'قلبی که در برفِ گذرگاه یخ زده؛ هر ضربه +۱۴ انباشت سرمازدگی.',
    'A heart frozen in the pass snow; +14 frost buildup per hit.'),
  golden_rosary: relic('golden_rosary', 2, 'rare', 'holy', 'flaskHeal', 14,
    'تسبیح طلایی', 'Golden Rosary',
    'دانه‌هایش هنوز گرم‌اند؛ درمان هر جرعه +۱۴.',
    'Its beads are still warm; flask healing +14.'),
  blood_rose: relic('blood_rose', 2, 'epic', 'abyssal', 'bleedBuildup', 14,
    'رز خون', 'Blood Rose',
    'رز سرخِ جنگل که از خون تغذیه می‌کند؛ هر ضربه +۱۴ انباشت خون‌ریزی.',
    'A crimson-forest rose fed on blood; +14 bleed buildup per hit.'),
  ember_core: relic('ember_core', 2, 'epic', 'any', 'burnBuildup', 14,
    'هستهٔ اخگر', 'Ember Core',
    'هستهٔ کورهٔ دژ خاکستر؛ هر ضربه +۱۴ انباشت سوختگی.',
    'The core of the Ashen forge; +14 burn buildup per hit.'),
  void_heart: relic('void_heart', 3, 'legendary', 'abyssal', 'corruptionBuildup', 16,
    'قلب مغاک', 'Void Heart',
    'در تاریکی مغاک می‌تپد؛ هر ضربه +۱۶ انباشت فساد.',
    'It beats in the dark of the Abyss; +16 corruption buildup per hit.'),
  executioners_mark: relic('executioners_mark', 2, 'epic', 'abyssal', 'critMul', 0.40,
    'نشان جلاد', "Executioner's Mark",
    'ضربهٔ بحرانی جلاد، سر را از تن جدا می‌کند؛ ضریب بحرانی +۰٫۴.',
    'The executioner\u2019s crit takes the head clean off; crit multiplier +0.4.'),
  // Risk relics (v7.1): strong upside, real downside. penalty is summed by
  // computeStats exactly like effect; extras.RISK_RELICS mirrors these ids.
  glass_halo: { ...relic('glass_halo', 2, 'epic', 'holy', 'holyDamageMul', 0.30,
    'هالهٔ شیشه‌ای', 'Glass Halo',
    'آسیب مقدس +۳۰٪؛ دفاع −۱۸٪. زیبا، و به همان اندازه شکننده.',
    'Holy damage +30%; defense -18%. Beautiful, and just as fragile.'),
    risk: true, penalty: { key: 'defense', value: -0.18 } },
  hungry_horn: { ...relic('hungry_horn', 2, 'epic', 'abyssal', 'abyssalDamageMul', 0.30,
    'شاخ گرسنه', 'Hungry Horn',
    'آسیب مغاکی +۳۰٪؛ حداکثر جان −۳۰.',
    'Abyssal damage +30%; max HP -30.'),
    risk: true, penalty: { key: 'maxHp', value: -30 } },
  lead_boots: { ...relic('lead_boots', 1, 'rare', 'human', 'poise', 35,
    'چکمهٔ سربی', 'Lead Boots',
    'تعادل +۳۵؛ سرعت حرکت −۱۲٪.',
    'Poise +35; move speed -12%.'),
    risk: true, penalty: { key: 'moveSpeedMul', value: -0.12 } },
  blood_pact: { ...relic('blood_pact', 2, 'legendary', 'abyssal', 'critChance', 0.12,
    'پیمان خون', 'Blood Pact',
    'شانس ضربهٔ بحرانی +۱۲٪؛ درمان فلاسک −۲۰.',
    'Crit chance +12%; flask heal -20.'),
    risk: true, penalty: { key: 'flaskHeal', value: -20 } },
  echo_bell: { ...relic('echo_bell', 1, 'rare', 'human', 'soulsGainMul', 0.35,
    'زنگ پژواک', 'Echo Bell',
    'روح دریافتی +۳۵٪؛ مقاومت وضعیت −۲۵٪.',
    'Souls gained +35%; status resist -25%.'),
    risk: true, penalty: { key: 'statusResist', value: -0.25 } },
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
  // v8.3 (audit9 P0): the two authored key pickups are INDEPENDENT items.
  // They used to both map to shrine_key (stack 1), so the second key was
  // silently eaten by the stack cap while its pickup still consumed.
  cathedral_seal: item('cathedral_seal', 'key', 'epic', 1, null, 0,
    'مهر کلیسا', 'Cathedral Seal',
    'مهر سپید کلیسای توخالی؛ سنگین‌تر از آن است که به نظر می‌رسد.',
    'The pale seal of the Hollow Cathedral; heavier than it looks.'),
  ashen_forge_key: item('ashen_forge_key', 'key', 'epic', 1, null, 0,
    'کلید کورهٔ خاکستر', 'Ashen Forge Key',
    'کلید کورهٔ شهر خاکستر؛ هنوز گرم است.',
    'Key to the Ashen City forge; it is still warm.'),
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
  ember_sigil: item('ember_sigil', 'key', 'rare', 1, null, 0,
    'نشان اخگر', 'Ember Sigil',
    'نشان بهرام؛ ارتقای سلاح نزد او ارزان‌تر می‌شود.',
    "Bahram's sigil; his weapon upgrades cost less."),
  grave_salt: item('grave_salt', 'consumable', 'uncommon', 5,
    { key: 'cleanseStatus', value: 1 }, 30,
    'نمک گور', 'Grave Salt',
    'همهٔ انباشت وضعیت‌ها را پاک می‌کند.', 'Clears all status buildup.'),
  pilgrim_lantern: item('pilgrim_lantern', 'key', 'rare', 1, null, 0,
    'چراغ زائر', 'Pilgrim Lantern',
    'مهِ گذرگاه کمتر راه را می‌پوشاند.', 'The pass fog hides less of the road.'),
  oathblade: item('oathblade', 'key', 'epic', 1, null, 0,
    'تیغهٔ سوگند', 'Oathblade',
    'شمشیر کاوه، وفادارتر از صاحبش.', "Kaveh's sword, more faithful than its master."),
  cloth_doll: item('cloth_doll', 'key', 'rare', 1, null, 0,
    'عروسک پارچه‌ای', 'Cloth Doll',
    'در تاریکی، کمتر تنها می‌مانی.', 'In the dark, you are less alone.'),
  bishops_seal: item('bishops_seal', 'key', 'epic', 1, null, 0,
    'مهر اسقف', "Bishop's Seal",
    'درهای زیارتگاه به رویت باز می‌ماند.', 'The shrine doors stay open to you.'),
  ashen_warden_soul: item('ashen_warden_soul', 'bossSoul', 'legendary', 1,
    { key: 'gainSouls', value: 3500 }, 3500,
    'روح نگهبان خاکستر', 'Soul of the Ashen Warden',
    'روح نگهبان کوره؛ مصرفش ۳۵۰۰ روح می‌دهد، یا نگهش دار.',
    'Soul of the forge warden; consume for 3500 souls, or keep it.'),
  abyss_sovereign_soul: item('abyss_sovereign_soul', 'bossSoul', 'legendary', 1,
    { key: 'gainSouls', value: 6000 }, 6000,
    'روح فرمانروای مغاک', 'Soul of the Abyss Sovereign',
    'روح فرمانروای مغاک؛ مصرفش ۶۰۰۰ روح می‌دهد، یا نگهش دار.',
    'Soul of the Abyss Sovereign; consume for 6000 souls, or keep it.'),
  nameless_saint_soul: item('nameless_saint_soul', 'bossSoul', 'legendary', 1,
    { key: 'gainSouls', value: 2500 }, 2500,
    'روح قدیس بی‌نام', 'Soul of the Nameless Saint',
    'قدیسی که نامش را از تاریخ پاک کردند؛ مصرفش ۲۵۰۰ روح می‌دهد، یا نگهش دار.',
    'A saint whose name was erased from history; consume for 2500 souls, or keep it.'),
};

// ------------------------------------------------- central item granting
// audit7 P0: EVERY item grant (pickup/loot/secret/boss-soul/craft/quest/
// shop) must go through grantItem so the stack limit is enforced in one
// place and overflow is REPORTED, never silently clamped away at save
// load. Result: {ok,item,requested,granted,overflow,have,stack,full,
// reason,soulsDelta}. ok=true only when the full count fit; a partial
// grant still adds what fits and reports overflow>0 so the caller can
// toast/convert/leave the source unconsumed. opts.overflowSouls converts
// overflow to souls at the item's soulValue, returned as soulsDelta for
// the caller to apply ONCE (to P.souls live, or progress.souls in pure
// logic) — grantItem never applies it itself, so it cannot double-count
// against the saveProgress P.souls -> progress.souls sync.
export function canGrantIntoItems(items, itemId, count = 1) {
  const def = ITEMS[itemId];
  const requested = Math.floor(+count);
  if (!def) return { ok: false, reason: 'unknown-item', item: itemId,
    requested: Number.isFinite(requested) ? requested : 0, granted: 0,
    overflow: Math.max(0, requested || 0), have: 0, stack: 0, room: 0,
    full: false };
  const have = Math.max(0, Math.floor(+items?.[itemId]) || 0);
  const room = Math.max(0, def.stack - have);
  if (!Number.isFinite(requested) || requested <= 0)
    return { ok: false, reason: 'invalid-count', item: itemId,
      requested: 0, granted: 0, overflow: 0, have, stack: def.stack,
      room, full: room === 0 };
  return { ok: room >= requested, reason: room >= requested ? null
      : (room === 0 ? 'stack-full' : 'partial'),
    item: itemId, requested, granted: Math.min(room, requested),
    overflow: Math.max(0, requested - room), have, stack: def.stack,
    room, full: room === 0 };
}
export function grantIntoItems(items, itemId, count = 1, opts = {}) {
  const chk = canGrantIntoItems(items, itemId, count);
  if (chk.reason === 'unknown-item' || chk.reason === 'invalid-count')
    return { ...chk, soulsDelta: 0 };
  if (chk.granted > 0) items[itemId] = chk.have + chk.granted;
  const soulsDelta = chk.overflow > 0 && opts.overflowSouls
    ? chk.overflow * (ITEMS[itemId].soulValue || 0) : 0;
  return { ...chk, have: chk.have + chk.granted,
    full: chk.room - chk.granted === 0, soulsDelta };
}
export const canGrantItem = (progress, itemId, count = 1) =>
  canGrantIntoItems(progress?.items || {}, itemId, count);
export function grantItem(progress, itemId, count = 1, opts = {}) {
  if (!progress || typeof progress !== 'object')
    return { ok: false, reason: 'no-progress', item: itemId,
      requested: Math.max(0, Math.floor(+count) || 0), granted: 0,
      overflow: Math.max(0, Math.floor(+count) || 0), have: 0,
      stack: ITEMS[itemId]?.stack || 0, room: 0, full: false,
      soulsDelta: 0 };
  progress.items = progress.items || {};
  return grantIntoItems(progress.items, itemId, count, opts);
}

// ------------------------------------------------------------- enemy loot
// souls: +-20% variance range around the base grant (audit9 #56);
// player.js rolls the same variance on e.souls, rare x5 'soul bloom'.
// drops: chance is 0..1 per kill; guaranteed drops use chance 1.
export const ENEMY_LOOT = {
  husk: { souls: { min: 48, max: 72 }, drops: [
    { item: 'grave_ash', chance: 0.45, min: 1, max: 2 },
    { item: 'throwing_knife', chance: 0.15, min: 1, max: 3 },
    { item: 'pale_iron', chance: 0.08, min: 1, max: 1 },
  ] },
  cult: { souls: { min: 72, max: 108 }, drops: [
    { item: 'soul_shard', chance: 0.30, min: 1, max: 1 },
    { item: 'cleansing_salt', chance: 0.20, min: 1, max: 1 },
    { item: 'firebomb', chance: 0.12, min: 1, max: 2 },
  ] },
  wraith: { souls: { min: 64, max: 96 }, drops: [
    { item: 'grave_ash', chance: 0.35, min: 1, max: 2 },
    { item: 'frost_crystal', chance: 0.10, min: 1, max: 1 },
    { item: 'soul_shard', chance: 0.15, min: 1, max: 1 },
  ] },
  brute: { souls: { min: 128, max: 192 }, drops: [
    { item: 'pale_iron', chance: 0.65, min: 1, max: 2 },
    { item: 'stamina_tonic', chance: 0.25, min: 1, max: 1 },
    { item: 'ember_heart', chance: 0.12, min: 1, max: 1 },
  ] },
  cultist: { souls: { min: 72, max: 108 }, drops: [
    { item: 'soul_shard', chance: 0.30, min: 1, max: 1 },
    { item: 'cleansing_salt', chance: 0.20, min: 1, max: 1 } ] },
  acolyte: { souls: { min: 88, max: 132 }, drops: [
    { item: 'cleansing_salt', chance: 0.35, min: 1, max: 1 },
    { item: 'soul_shard', chance: 0.25, min: 1, max: 1 },
    { item: 'frost_crystal', chance: 0.08, min: 1, max: 1 } ] },
  thorn: { souls: { min: 96, max: 144 }, drops: [
    { item: 'grave_ash', chance: 0.40, min: 1, max: 2 },
    { item: 'throwing_knife', chance: 0.20, min: 1, max: 2 },
    { item: 'pale_iron', chance: 0.12, min: 1, max: 1 } ] },
  ember: { souls: { min: 120, max: 180 }, drops: [
    { item: 'ember_heart', chance: 0.22, min: 1, max: 1 },
    { item: 'firebomb', chance: 0.25, min: 1, max: 1 },
    { item: 'pale_iron', chance: 0.30, min: 1, max: 1 } ] },
  shade: { souls: { min: 112, max: 168 }, drops: [
    { item: 'soul_shard', chance: 0.35, min: 1, max: 2 },
    { item: 'grave_ash', chance: 0.30, min: 1, max: 2 },
    { item: 'frost_crystal', chance: 0.10, min: 1, max: 1 } ] },
  shieldbearer: { souls: { min: 140, max: 210 }, drops: [
    { item: 'pale_iron', chance: 0.45, min: 1, max: 2 },
    { item: 'cleansing_salt', chance: 0.2, min: 1, max: 1 } ] },
  dummy: { souls: { min: 0, max: 0 }, drops: [] },
  boss: { souls: { min: 480, max: 720 }, drops: [
    // boss soul item itself is granted via registry BOSS_SOUL_ITEM (v7)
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
  cultist:{ physical: 1.00, holy: 0.70, abyssal: 1.20, fire: 1.00, frost: 1.00, curse: 0.60 },
  acolyte:{ physical: 0.95, holy: 0.45, abyssal: 1.30, fire: 0.90, frost: 1.05, curse: 0.70 },
  thorn:  { physical: 0.90, holy: 1.05, abyssal: 0.95, fire: 1.35, frost: 0.80, curse: 1.00 },
  ember:  { physical: 0.85, holy: 1.10, abyssal: 0.95, fire: 0.35, frost: 1.35, curse: 0.90 },
  shade:  { physical: 0.60, holy: 1.35, abyssal: 0.55, fire: 1.05, frost: 0.85, curse: 0.80 },
  shieldbearer: { physical: 0.55, holy: 0.9, abyssal: 1.1, fire: 0.85, frost: 1.0, curse: 0.9 },
  dummy:  { physical: 1.00, holy: 1.00, abyssal: 1.00, fire: 1.00, frost: 1.00, curse: 1.00 },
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
  skills = [], attrs = {}, morality = 0, opts = {}) {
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
  for (const id of relicIds) {
    if (!RELICS[id]) { unknown.push(id); continue; }
    addFx(RELICS[id].effect);
    if (RELICS[id].penalty) addFx(RELICS[id].penalty); // risk relics (v7.1)
  }
  for (const id of asIdSet(skills)) (SKILL_BY_ID[id] ? addFx(SKILL_BY_ID[id].effect) : unknown.push(id));
  // v7.1: caller-supplied effect maps (sockets / relic sets / stance /
  // mastery from extras.js). Unknown keys are reported, never summed.
  const extraMaps = [...(Array.isArray(opts.effectMaps) ? opts.effectMaps : []),
    ...(opts.effects && typeof opts.effects === 'object' ? [opts.effects] : [])];
  for (const m of extraMaps) for (const [k, v] of Object.entries(m || {})) {
    if (!EFFECT_KEYS.includes(k)) { unknown.push(k); continue; }
    if (Number.isFinite(+v)) fx[k] = (fx[k] || 0) + +v;
  }
  const F = (key) => fx[key] || 0;

  const attr = (name, alias) => clamp(num(attrs[name] ?? attrs[alias], 10), 1, 99);
  const A = {
    vitality: attr('vitality', 'vit'), endurance: attr('endurance', 'end'),
    strength: attr('strength', 'str'), dexterity: attr('dexterity', 'dex'),
    faith: attr('faith', 'fai') !== 10 || attrs.arc === undefined
      ? attr('faith', 'fai') : clamp(num(attrs.arc, 10), 1, 99),
    abyss: attr('abyss', 'aby'),
  };
  const form = moralityFormOf(morality);
  const formFx = form === 'devil' ? { damageMul: 0.18 }
    : form === 'angel' ? { flaskHeal: 16, holyDamageMul: 0.10 }
    : { soulsGainMul: 0.05, staminaRegen: 4 };

  // v8.3 (audit9 #50): every purchasable attribute moves a derived stat
  // even before weapon scaling, so no attribute point is ever a no-op.
  // (vit/end already feed maxHp/maxStamina below; str/dex/fai/aby here.)
  fx.physicalDamageMul = (fx.physicalDamageMul || 0) +
    Math.max(0, A.strength - 10) * 0.003;
  fx.critChance = (fx.critChance || 0) +
    Math.max(0, A.dexterity - 10) * 0.002;
  fx.rollCostMul = (fx.rollCostMul || 0) -
    Math.max(0, A.dexterity - 10) * 0.004;
  fx.holyDamageMul = (fx.holyDamageMul || 0) +
    Math.max(0, A.faith - 10) * 0.003;
  fx.flaskHeal = (fx.flaskHeal || 0) + Math.max(0, A.faith - 10) * 1;
  fx.abyssalDamageMul = (fx.abyssalDamageMul || 0) +
    Math.max(0, A.abyss - 10) * 0.003;
  fx.soulsGainMul = (fx.soulsGainMul || 0) +
    Math.max(0, A.abyss - 10) * 0.002;
  const scaling = wpn.scaling || {};
  const attackPower = 1 + Object.keys(scaling).reduce(
    (sum, k) => sum + Math.max(0, (A[k] ?? 10) - 10) * num(scaling[k], 0), 0);
  const damageMul = 1 + F('damageMul') + (formFx.damageMul || 0);
  const typeMul = (t) => 1 + F(t + 'DamageMul') + (formFx[t + 'DamageMul'] || 0);

  const upLevel = clamp(Math.round(num(opts.upgradeLevel, 0)), 0, MAX_WEAPON_LEVEL);
  const infusion = INFUSIONS[opts.infusion] || null;
  const elemType = infusion ? infusion.damageType : (wpn.element ? wpn.element.type : null);
  const elemShare = infusion ? infusion.share : (wpn.element ? wpn.element.share : 0);
  const scaleAttack = (a) => {
    const physical = a.damage * (1 - elemShare);
    const elemental = a.damage * elemShare;
    const buildup = { ...(a.statusBuildup || {}) };
    if (infusion && infusion.status) buildup[infusion.status] = (buildup[infusion.status] || 0) + infusion.buildup;
    for (const s of Object.keys(STATUS_DEFS))
      if (F(s + 'Buildup')) buildup[s] = (buildup[s] || 0) + F(s + 'Buildup');
    return {
      ...a, cancel: { ...a.cancel, into: [...a.cancel.into] },
      damage: Math.round(physical * attackPower * damageMul * typeMul('physical') * weaponLevelMul(upLevel)),
      elementalDamage: Math.round(elemental * attackPower * damageMul *
        (elemType ? typeMul(elemType) : 1) * weaponLevelMul(upLevel)),
      elementalType: elemType,
      stamina: Math.max(1, Math.round(a.stamina)),
      statusBuildup: Object.keys(buildup).length ? buildup : null,
    };
  };

  return {
    form, weaponId: wpn.id, attrs: A, effects: fx, unknown,
    upgradeLevel: upLevel, infusion: infusion ? infusion.id : null,
    weaponVisual: weaponVisual(wpn.id, { level: upLevel, infusion: infusion ? infusion.id : null }),
    maxHp: Math.max(1, Math.round(num(base.maxHp ?? base.hp, 100)
      + (A.vitality - 10) * 7 + F('maxHp'))),
    maxStamina: Math.max(1, Math.round(num(base.maxStamina ?? base.st, 100)
      + (A.endurance - 10) * 5 + F('maxStamina'))),
    staminaRegen: Math.max(0, num(base.staminaRegen, 36) + F('staminaRegen')
      + (formFx.staminaRegen || 0)),
    moveSpeed: Math.max(1, Math.round(num(base.moveSpeed, 295) * (1 + F('moveSpeedMul')))),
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
    physicalDamageMul: +typeMul('physical').toFixed(4),
    rollCostMul: +(1 + F('rollCostMul')).toFixed(4),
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

// ============================================ audit3 systems (v7 slice B)
// ---------------------------------------------------------------- weapons
export const MAX_WEAPON_LEVEL = 10;
export const weaponLevelMul = level =>
  1 + 0.08 * clamp(Math.round(num(level, 0)), 0, MAX_WEAPON_LEVEL);
export const INFUSIONS = {
  frost: { id: 'frost', material: 'frost_crystal', materialCount: 1, souls: 400,
    damageType: 'frost', share: 0.35, status: 'frost', buildup: 18, tint: '#9fd4ff',
    name: { fa: 'آغشته به سرما', en: 'Frost-infused' } },
  ember: { id: 'ember', material: 'ember_heart', materialCount: 1, souls: 400,
    damageType: 'fire', share: 0.35, status: 'burn', buildup: 18, tint: '#ff8a3a',
    name: { fa: 'آغشته به آتش', en: 'Ember-infused' } },
  holy: { id: 'holy', material: 'cleansing_salt', materialCount: 2, souls: 400,
    damageType: 'holy', share: 0.35, status: null, buildup: 0, tint: '#f0d48a',
    name: { fa: 'آغشته به نور', en: 'Holy-infused' } },
  abyssal: { id: 'abyssal', material: 'grave_ash', materialCount: 3, souls: 400,
    damageType: 'abyssal', share: 0.35, status: 'corruption', buildup: 16, tint: '#b48ae0',
    name: { fa: 'آغشته به مغاک', en: 'Abyss-infused' } },
};
// Distinct hero-render data per weapon (audit3 #20). sprites.js consumes it;
// level adds a brighter shine, infusion tints blade/trail.
export function weaponVisual(weaponId, opts = {}) {
  const w = WEAPONS[weaponId] || WEAPONS.longsword;
  const v = { ...w.visual, weaponId: w.id,
    level: clamp(Math.round(num(opts.level, 0)), 0, MAX_WEAPON_LEVEL),
    infusion: INFUSIONS[opts.infusion] ? opts.infusion : null };
  if (v.infusion) { v.tint = INFUSIONS[v.infusion].tint; v.trail = v.tint; }
  if (v.level >= 5) v.shine = '#ffffff';
  if (v.level >= 10) v.gem = '#ffe9a8';
  return v;
}
export const weaponStateOf = (progress, weaponId) => {
  const s = progress?.weaponUpgrades?.[weaponId] || {};
  return { level: clamp(Math.round(num(s.level, 0)), 0, MAX_WEAPON_LEVEL),
    infusion: INFUSIONS[s.infusion] ? s.infusion : null };
};
// Blacksmith (audit3 #19): upgrade / infusion / craft. Pure progress
// mutation; souls live on progress.souls OR the caller passes opts.souls and
// applies result.soulsDelta to P.souls. opts.priceMul = faction/trust mul.
export const upgradeCost = level => { // level = current level
  const l = clamp(Math.round(num(level, 0)), 0, MAX_WEAPON_LEVEL);
  return l >= MAX_WEAPON_LEVEL ? null
    : { souls: 150 + l * 120, material: 'pale_iron', materialCount: 1 + Math.floor(l / 3) };
};
function spendCheck(progress, cost, opts) {
  const souls = num(opts.souls ?? progress?.souls, 0);
  const price = Math.round(cost.souls * num(opts.priceMul, 1));
  if (souls < price) return { ok: false, reason: 'not-enough-souls', price };
  if (cost.material && (progress?.items?.[cost.material] || 0) < cost.materialCount)
    return { ok: false, reason: 'not-enough-material', price,
      material: cost.material, need: cost.materialCount };
  return { ok: true, price };
}
function spend(progress, cost, price, opts) {
  if (cost.material) progress.items[cost.material] -= cost.materialCount;
  if (opts.souls === undefined && Number.isFinite(progress.souls))
    progress.souls -= price;
  return -price;
}
export function upgradeWeapon(progress, weaponId, opts = {}) {
  if (!progress || !WEAPONS[weaponId]) return { ok: false, reason: 'unknown-weapon' };
  if (!progress.weaponsOwned?.includes(weaponId)) return { ok: false, reason: 'not-owned' };
  const cur = weaponStateOf(progress, weaponId);
  const cost = upgradeCost(cur.level);
  if (!cost) return { ok: false, reason: 'max-level', level: cur.level };
  const chk = spendCheck(progress, cost, opts);
  if (!chk.ok) return { ...chk, cost, level: cur.level };
  progress.weaponUpgrades = progress.weaponUpgrades || {};
  progress.weaponUpgrades[weaponId] = { level: cur.level + 1, infusion: cur.infusion };
  return { ok: true, level: cur.level + 1, cost, price: chk.price,
    soulsDelta: spend(progress, cost, chk.price, opts) };
}
export function infuseWeapon(progress, weaponId, infusionId, opts = {}) {
  const inf = INFUSIONS[infusionId];
  if (!progress || !WEAPONS[weaponId] || !inf) return { ok: false, reason: 'unknown' };
  if (!progress.weaponsOwned?.includes(weaponId)) return { ok: false, reason: 'not-owned' };
  const cur = weaponStateOf(progress, weaponId);
  if (cur.infusion === infusionId) return { ok: false, reason: 'already-infused' };
  const cost = { souls: inf.souls, material: inf.material, materialCount: inf.materialCount };
  const chk = spendCheck(progress, cost, opts);
  if (!chk.ok) return { ...chk, cost };
  progress.weaponUpgrades = progress.weaponUpgrades || {};
  progress.weaponUpgrades[weaponId] = { level: cur.level, infusion: infusionId };
  return { ok: true, infusion: infusionId, cost, price: chk.price,
    soulsDelta: spend(progress, cost, chk.price, opts) };
}
// v8.3 (audit9 #47): ONE forge economy. This table is canonical for the
// smith, shrine and field crafting alike (station gates where a recipe
// is offered); extras.RECIPES/canCraft/craft are adapters over it, and
// the old duplicate extras UPGRADE/INFUSIONS tables are gone.
export const CRAFT_RECIPES = {
  firebomb: { id: 'firebomb', out: 'firebomb', outCount: 2, souls: 30,
    station: 'smith', materials: { ember_heart: 1, grave_ash: 2 } },
  frost_bomb: { id: 'frost_bomb', out: 'frost_bomb', outCount: 2, souls: 30,
    station: 'smith', materials: { frost_crystal: 1, grave_ash: 2 } },
  throwing_knife: { id: 'throwing_knife', out: 'throwing_knife',
    outCount: 5, souls: 15, station: 'anywhere',
    materials: { pale_iron: 1 } },
  stamina_tonic: { id: 'stamina_tonic', out: 'stamina_tonic', outCount: 2,
    souls: 20, station: 'anywhere', materials: { grave_ash: 3 } },
  cleansing_salt: { id: 'cleansing_salt', out: 'cleansing_salt',
    outCount: 2, souls: 25, station: 'shrine',
    materials: { grave_ash: 2, soul_shard: 1 } },
  soul_shard: { id: 'soul_shard', out: 'soul_shard', outCount: 1, souls: 0,
    station: 'shrine', materials: { grave_ash: 6 } },
  holy_blood_flask: { id: 'holy_blood_flask', out: 'holy_blood_flask',
    outCount: 1, souls: 120, station: 'shrine',
    materials: { soul_shard: 2, frost_crystal: 1 } },
};
// Legacy extras recipe ids (craft_*) resolve to the same canonical rows.
export const CRAFT_RECIPE_ALIASES = { craft_firebomb: 'firebomb',
  craft_frost_bomb: 'frost_bomb', craft_knives: 'throwing_knife',
  craft_tonic: 'stamina_tonic', craft_salt: 'cleansing_salt',
  craft_soul_shard: 'soul_shard', craft_flask_charge: 'holy_blood_flask' };
export const craftRecipe = id =>
  CRAFT_RECIPES[CRAFT_RECIPE_ALIASES[id] || id] || null;
export function craftItem(progress, recipeId, opts = {}) {
  const r = craftRecipe(recipeId);
  if (!progress || !r || !ITEMS[r.out]) return { ok: false, reason: 'unknown-recipe' };
  for (const [m, n] of Object.entries(r.materials))
    if ((progress.items?.[m] || 0) < n)
      return { ok: false, reason: 'not-enough-material', material: m, need: n };
  // audit7: never consume materials/souls when the output cannot fully
  // fit (room measured after materials are spent, in case out is also a
  // material). Full/partial stack = refusal, inventory untouched.
  const roomChk = canGrantIntoItems(
    { [r.out]: (progress.items?.[r.out] || 0) - (r.materials[r.out] || 0) },
    r.out, r.outCount);
  if (!roomChk.ok)
    return { ok: false, reason: 'stack-full', item: r.out,
      overflow: roomChk.overflow, have: progress.items?.[r.out] || 0,
      stack: roomChk.stack };
  const chk = spendCheck(progress, { souls: r.souls }, opts);
  if (!chk.ok) return chk;
  for (const [m, n] of Object.entries(r.materials)) progress.items[m] -= n;
  const grant = grantItem(progress, r.out, r.outCount);
  return { ok: grant.ok, item: r.out, count: grant.granted,
    overflow: grant.overflow, price: chk.price,
    soulsDelta: spend(progress, { souls: r.souls }, chk.price, opts) };
}
// Sell (audit3 #18): keys never sell; boss souls sell at soulValue by
// choice; everything else half its soulValue (min 5). opts.priceMul from
// faction/trust. Mutates progress.items; caller adds soulsDelta to P.souls
// (or progress.souls is updated when opts.souls is not passed).
export function sellPrice(itemId, opts = {}) {
  const it = ITEMS[itemId];
  if (!it || it.kind === 'key') return 0;
  const base = it.kind === 'bossSoul' ? it.soulValue
    : Math.max(5, Math.floor((it.soulValue || 20) / 2));
  return Math.max(1, Math.round(base * num(opts.priceMul, 1)));
}
export function sellItem(progress, itemId, qty = 1, opts = {}) {
  const price = sellPrice(itemId, opts);
  if (!progress || !price) return { ok: false, reason: 'not-sellable' };
  const have = progress.items?.[itemId] || 0;
  const n = clamp(Math.round(num(qty, 1)), 1, Math.max(1, have));
  if (!have) return { ok: false, reason: 'not-owned' };
  progress.items[itemId] = have - n;
  const gain = price * n;
  if (opts.souls === undefined && Number.isFinite(progress.souls))
    progress.souls += gain;
  return { ok: true, item: itemId, count: n, price, soulsDelta: gain };
}
export const sellableItems = progress => Object.entries(progress?.items || {})
  .filter(([id, n]) => n > 0 && sellPrice(id) > 0)
  .map(([id, n]) => ({ id, count: n, price: sellPrice(id) }));

// ------------------------------------------------------------- projectiles
// One projectile shape for player AND enemies (audit3 #2): ownerTeam decides
// who it can hit; damage/damageType/status travel with it; mask lists the
// teams it may collide with. Legacy {kind,friendly,dmg} is normalised.
export const TEAM = { PLAYER: 'player', ENEMY: 'enemy' };
let projSeq = 0;
export function makeProjectile(o = {}) {
  const ownerTeam = o.ownerTeam || (o.friendly || o.kind === 'player'
    ? TEAM.PLAYER : TEAM.ENEMY);
  return {
    id: ++projSeq, x: num(o.x, 0), y: num(o.y, 0),
    vx: num(o.vx, 0), vy: num(o.vy, 0), t: num(o.t, 0),
    life: num(o.life, 4), r: num(o.r, 6),
    kind: o.kind || (ownerTeam === TEAM.PLAYER ? 'player' : 'curse'),
    ownerTeam, friendly: ownerTeam === TEAM.PLAYER,
    mask: o.mask || [ownerTeam === TEAM.PLAYER ? TEAM.ENEMY : TEAM.PLAYER],
    damage: num(o.damage ?? o.dmg, ownerTeam === TEAM.PLAYER ? 18 : 12),
    dmg: num(o.damage ?? o.dmg, ownerTeam === TEAM.PLAYER ? 18 : 12),
    damageType: o.damageType || (o.kind === 'holy' ? 'holy' : 'physical'),
    status: o.status || null, buildup: num(o.buildup, 0),
    poise: num(o.poise, 1), ground: !!o.ground,
    gravity: num(o.gravity, o.ground ? 0 : 90),
    pierce: !!o.pierce, hitSet: o.hitSet || new Set(),
    color: o.color || null, source: o.source || null,
  };
}
// v8.3 (audit9 #75): consumables scale with the build instead of going
// stale mid-game: throw damage rides attackPower + damageMul at 80%.
export const consumableDamage = (itemId, st = {}) => {
  const base = ITEMS[itemId]?.effect?.value ?? 18;
  const scale = 1 + Math.max(0, num(st.attackPower, 1) - 1) * 0.8 +
    Math.max(0, num(st.damageMul, 1) - 1);
  return Math.max(1, Math.round(base * scale));
};
export const makePlayerProjectile = (itemId, x, y, dir, opts = {}) => {
  const fx = ITEMS[itemId]?.effect || {};
  return makeProjectile({ x, y, vx: dir * num(opts.speed, 420), vy: num(opts.vy, -40),
    kind: 'player', ownerTeam: TEAM.PLAYER, source: itemId,
    damage: opts.damage ?? (opts.stats ? consumableDamage(itemId, opts.stats)
      : fx.value ?? 18),
    damageType: fx.damageType || 'physical',
    status: fx.statusBuildup ? Object.keys(fx.statusBuildup)[0] : null,
    buildup: fx.statusBuildup ? Object.values(fx.statusBuildup)[0] : 0, ...opts });
};
export const makeEnemyProjectile = (o = {}) =>
  makeProjectile({ ownerTeam: TEAM.ENEMY, ...o });
export const normalizeProjectile = p =>
  (p && p.ownerTeam && p.mask) ? p : Object.assign(p || {}, makeProjectile(p || {}));
export const projectileCanHit = (p, team) =>
  !!p && (p.mask || []).includes(team) && p.ownerTeam !== team;
// Entity body: x = centre, y = top (physics.js convention).
export function projectileHitTest(p, e, pad = 0) {
  if (!p || !e || e.dead) return false;
  const hw = (e.type === 'boss' ? 30 : e.type === 'brute' || e.type === 'thorn' ||
    e.type === 'ember' ? 17 : 11) + (p.r || 6) + pad;
  const hh = e.type === 'boss' ? 58 : e.type === 'brute' || e.type === 'thorn' ||
    e.type === 'ember' ? 50 : (e.type === 'wraith' || e.type === 'shade') ? 34 : 42;
  return Math.abs(p.x - e.x) < hw && p.y > e.y - pad && p.y < e.y + hh + pad;
}
// Returns first valid target hit (and records it for pierce), else null.
export function resolveProjectileHit(p, targets) {
  normalizeProjectile(p);
  for (const e of targets || []) {
    if (!e || e.dead || p.hitSet.has(e)) continue;
    if (!projectileCanHit(p, e.type === 'player' ? TEAM.PLAYER : TEAM.ENEMY)) continue;
    if (projectileHitTest(p, e)) { p.hitSet.add(e);
      // audit4 #11: stamp the REAL impact point on the target so
      // hitEnemy -> resolveBossDamage tests the weak point where the
      // projectile actually landed, not at the player's position.
      // hitEnemy consumes (clears) this; loop.js needs no change.
      e._lastProjHit = { x: p.x, y: p.y, kind: p.kind || null };
      return e; }
  }
  return null;
}
export function stepProjectile(p, dt) {
  normalizeProjectile(p);
  p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt;
  if (!p.ground) p.vy += p.gravity * dt;
  return p.t < p.life && p.y < 440;
}

// ------------------------------------------------- abilities: seal + dash
export const ABILITIES = {
  'holy-seal': { id: 'holy-seal', name: { fa: 'مهر مقدس', en: 'Holy Seal' },
    desc: { fa: 'درهای مهرشده را باز می‌کند.', en: 'Opens sealed gates.' } },
  'shadow-dash': { id: 'shadow-dash', name: { fa: 'گام سایه', en: 'Shadow Dash' },
    desc: { fa: 'در هوا یا زمین به جلو جهش کن؛ از شکاف‌ها و ضربه‌ها رد شو.',
      en: 'Dash forward on ground or air; cross rifts and through attacks.' } },
};
export const hasAbility = (progress, id) => !!progress?.abilities?.includes(id);
// Gate state (audit3 #9): seal gates open with the Holy Seal ability (or a
// recorded unseal), dash rifts with Shadow Dash, boss gates when boss dead.
export function gateState(gate, progress, bossDead = false) {
  if (!gate) return { open: true, reason: 'no-gate' };
  if (gate.kind === 'boss')
    return bossDead ? { open: true, reason: 'boss-dead' }
      : { open: false, reason: 'boss-alive', need: gate.boss || null };
  if (gate.kind === 'seal') {
    if (progress?.unsealedGates?.includes(gate.id)) return { open: true, reason: 'unsealed' };
    return hasAbility(progress, 'holy-seal')
      ? { open: true, reason: 'holy-seal', canUnseal: true }
      : { open: false, reason: 'sealed', need: 'holy-seal' };
  }
  if (gate.kind === 'dash')
    return hasAbility(progress, 'shadow-dash')
      ? { open: true, reason: 'shadow-dash' }
      : { open: false, reason: 'rift', need: 'shadow-dash' };
  return { open: true, reason: 'open' };
}
export const isGateOpen = (gate, progress, bossDead) =>
  gateState(gate, progress, bossDead).open;
export function unsealGate(progress, gate) {
  if (!progress || !gate || gate.kind !== 'seal') return { ok: false, reason: 'not-sealed' };
  if (!hasAbility(progress, 'holy-seal')) return { ok: false, reason: 'need-holy-seal' };
  progress.unsealedGates = progress.unsealedGates || [];
  if (!progress.unsealedGates.includes(gate.id)) progress.unsealedGates.push(gate.id);
  return { ok: true, gate: gate.id };
}
// Shadow Dash as a real move (audit3 #10): pure state machine on a
// player-like object. Integrator: on dash input call startShadowDash(P,dir,
// progress); each frame tickShadowDash(P,dt) before collide; while
// P.dashT>0 skip normal accel (vx is owned here) — iframes included.
export const SHADOW_DASH = { time: 0.22, speed: 760, cooldown: 0.55,
  stamina: 14, iframes: 0.26, airUses: 1 };
export function canShadowDash(P, progress) {
  return hasAbility(progress, 'shadow-dash') && !P.dead &&
    (P.dashCD || 0) <= 0 && P.dashT === undefined &&
    (P.onG || (P.airDashes || 0) < SHADOW_DASH.airUses) &&
    (P.st === undefined || P.st >= SHADOW_DASH.stamina);
}
export function startShadowDash(P, dir, progress) {
  if (!canShadowDash(P, progress)) return false;
  P.dashDir = Math.sign(dir) || P.dir || 1; P.dir = P.dashDir;
  P.dashT = 0; P.dashCD = SHADOW_DASH.cooldown;
  if (!P.onG) P.airDashes = (P.airDashes || 0) + 1;
  if (P.st !== undefined) P.st = Math.max(0, P.st - SHADOW_DASH.stamina);
  P.ifr = Math.max(P.ifr || 0, SHADOW_DASH.iframes);
  P.vx = P.dashDir * SHADOW_DASH.speed; P.vy = Math.min(P.vy || 0, 0);
  P.atkT = undefined; P.rollT = undefined;
  return true;
}
export function tickShadowDash(P, dt) {
  if (P.dashCD > 0) P.dashCD = Math.max(0, P.dashCD - dt);
  if (P.onG) P.airDashes = 0;
  if (P.dashT === undefined) return false;
  const prof = P._dashProfile || SHADOW_DASH;
  // Base dash is ground-only: leaving the ground ends it, so it can
  // never substitute for Shadow Dash across rift gaps (audit9 #165).
  if (prof === BASE_DASH && !P.onG) {
    P.dashT = undefined; P._dashProfile = null; return false; }
  P.dashT += dt;
  const p = P.dashT / prof.time;
  if (p >= 1) { P.dashT = undefined; P._dashProfile = null;
    P.vx = (P.dashDir || P.dir) * (prof === BASE_DASH ? 260 : 300);
    return false; }
  P.vx = (P.dashDir || P.dir) * prof.speed * (1 - 0.35 * p);
  if (prof !== BASE_DASH) P.vy = Math.min(P.vy || 0, 40); // shadow hover
  return true;
}
// Base dash (audit9 #165): a short ground dash from the start of the
// game; Shadow Dash remains the longer air-capable upgrade and every
// dash-rift gate still requires the ability (gateState above).
export const BASE_DASH = { time: 0.16, speed: 520, cooldown: 0.7,
  stamina: 10, iframes: 0.12, airUses: 0 };
export function canBaseDash(P) {
  return !P.dead && P.onG && (P.dashCD || 0) <= 0 &&
    P.dashT === undefined &&
    (P.st === undefined || P.st >= BASE_DASH.stamina);
}
export function startDash(P, dir, progress) {
  if (hasAbility(progress, 'shadow-dash')) {
    if (!startShadowDash(P, dir, progress)) return false;
    P._dashProfile = SHADOW_DASH; P._dashBase = false; return true; }
  if (!canBaseDash(P)) return false;
  P.dashDir = Math.sign(dir) || P.dir || 1; P.dir = P.dashDir;
  P.dashT = 0; P.dashCD = BASE_DASH.cooldown;
  P._dashProfile = BASE_DASH; P._dashBase = true;
  if (P.st !== undefined) P.st = Math.max(0, P.st - BASE_DASH.stamina);
  P.ifr = Math.max(P.ifr || 0, BASE_DASH.iframes);
  P.vx = P.dashDir * BASE_DASH.speed;
  P.atkT = undefined; P.rollT = undefined;
  return true;
}

// ------------------------------------------------- combat feel (v8.3 p2)
// Pure helpers consumed by player/enemies/boss/render; unit-tested in
// tests/combat.test.mjs so feel numbers cannot silently drift.
export const CAST_RANGE = 400; // casters never fire from offscreen
export const canCastAt = (adx, dy = 0) =>
  Math.abs(adx) > 90 && Math.abs(adx) < CAST_RANGE && Math.abs(dy) < 130;
export const nextComboIndex = (combo, len) =>
  (combo + 1) % Math.max(1, len || 1);
// Cancel consumer gate: attack def's cancel:{at,into} data (audit9 #8).
export const cancelReady = (atk, atkT, action) => !!atk?.cancel &&
  atkT >= atk.cancel.at && atk.cancel.into.includes(action);
export const hitstopForPoise = poise =>
  Math.min(0.14, Math.max(0.03, 0.03 * (poise || 1)));
export const shakeForPoise = poise =>
  Math.min(0.6, 0.1 + 0.07 * (poise || 1));
export const POGO_VY = -420;
export const weaponSwapLocked = P => P.atkT !== undefined ||
  P.rollT !== undefined || P.dashT !== undefined;
// Step-up assist (audit9 #1): rise onto a ledge at most 18px above feet.
export const STEP_UP_MAX = 18;
export const stepUpFor = (feet, platTop) => {
  const d = feet - platTop;
  return d > 0 && d <= STEP_UP_MAX ? d : 0; };
// Integer canvas scale snap (audit9 #34): >=1 integer, below in 0.5s.
export const snapCanvasScale = s => s >= 1 ? Math.max(1, Math.floor(s))
  : Math.max(0.5, Math.floor(s * 2) / 2);
// Poise regen + cumulative stagger resistance (audit9 #14): poise
// refills +1/s after 2s without a hit; each stagger raises maxPoise
// by +1 up to +3 over the authored base, so stun-lock cannot repeat.
export function tickPoiseRegen(e, dt) {
  if (!e || e.dead || e.state === 'stagger') return e?.poise;
  e._poiseIdle = (e._poiseIdle || 0) + dt;
  if (e._poiseIdle > 2 && e.poise < e.maxPoise)
    e.poise = Math.min(e.maxPoise, e.poise + dt * 1);
  return e.poise;
}
export function applyStaggerResistance(e) {
  if (e._baseMaxPoise === undefined) e._baseMaxPoise = e.maxPoise;
  e._staggerCount = (e._staggerCount || 0) + 1;
  e.maxPoise = e._baseMaxPoise + Math.min(3, e._staggerCount);
  return e.maxPoise;
}
// Status combos (audit9 #37).
export function statusComboFor(activeKinds, incoming) {
  const has = k => activeKinds.includes(k);
  if ((incoming === 'burn' && has('frost')) ||
      (incoming === 'frost' && has('burn'))) return 'shatter';
  if (incoming === 'bleed' && has('burn')) return 'hemorrhage';
  if (incoming === 'burn' && has('bleed')) return 'hemorrhage';
  return null;
}
// Swept projectile collision: segment (x0,y0)->(p.x,p.y) vs body AABB,
// so fast shots cannot tunnel through thin targets between steps.
export function projectileSweptHit(p, x0, y0, e) {
  if (!p || !e || e.dead) return false;
  const hw = (e.type === 'boss' ? 30 : e.type === 'brute' ||
    e.type === 'thorn' || e.type === 'ember' ? 17 : 11) + (p.r || 6);
  const hh = e.type === 'boss' ? 58 : e.type === 'brute' ||
    e.type === 'thorn' || e.type === 'ember' ? 50
    : (e.type === 'wraith' || e.type === 'shade') ? 34 : 42;
  const rx0 = e.x - hw, rx1 = e.x + hw, ry0 = e.y, ry1 = e.y + hh;
  let tmin = 0, tmax = 1;
  const dx = p.x - x0, dy = p.y - y0;
  for (const [o, d, lo, hi] of [[x0, dx, rx0, rx1], [y0, dy, ry0, ry1]]) {
    if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) return false; }
    else { let ta = (lo - o) / d, tb = (hi - o) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      tmin = Math.max(tmin, ta); tmax = Math.min(tmax, tb);
      if (tmin > tmax) return false; } }
  return true;
}

// ------------------------------------------------------------ v7.1 slice
// Weapon upgrade tiers: visual identity per level band (blacksmith/bag UI,
// weaponVisual shine). Level 0..10 (MAX_WEAPON_LEVEL).
export const WEAPON_TIERS = [
  { min: 0, id: 'worn', color: '#9a8f7a', glow: 'rgba(154,143,122,.35)',
    name: { fa: 'فرسوده', en: 'Worn' } },
  { min: 1, id: 'tempered', color: '#c8d2de', glow: 'rgba(200,210,222,.45)',
    name: { fa: 'آب‌دیده', en: 'Tempered' } },
  { min: 3, id: 'gleaming', color: '#9fd4ff', glow: 'rgba(159,212,255,.55)',
    name: { fa: 'درخشان', en: 'Gleaming' } },
  { min: 5, id: 'radiant', color: '#f0d48a', glow: 'rgba(240,212,138,.65)',
    name: { fa: 'تابان', en: 'Radiant' } },
  { min: 7, id: 'mythic', color: '#c4a6ff', glow: 'rgba(196,166,255,.7)',
    name: { fa: 'اسطوره‌ای', en: 'Mythic' } },
  { min: 9, id: 'white_devil', color: '#ffe9a8', glow: 'rgba(255,233,168,.9)',
    name: { fa: 'شیطان سپید', en: 'White Devil' } },
];
export function weaponTier(level) {
  const lv = clamp(Math.round(num(level, 0)), 0, MAX_WEAPON_LEVEL);
  let cur = WEAPON_TIERS[0];
  for (const t of WEAPON_TIERS) if (lv >= t.min) cur = t;
  const next = WEAPON_TIERS[WEAPON_TIERS.indexOf(cur) + 1] || null;
  return { ...cur, level: lv, nextAt: next ? next.min : null,
    nextName: next ? next.name : null };
}
// Region-material drops (v7.1): every kill in a region can also yield that
// region's signature material, on top of ENEMY_LOOT. The kill/loot layer
// rolls rollRegionDrop(regionId, rng) (or extras.rollDrops for the full
// table); menus render this table so farming targets are readable.
export const REGION_MATERIAL_DROPS = {
  frostfall: { item: 'frost_crystal', chance: 0.07, min: 1, max: 1,
    name: { fa: 'بلور گذرگاه', en: 'Pass crystal' } },
  cathedral: { item: 'cleansing_salt', chance: 0.12, min: 1, max: 1,
    name: { fa: 'نمک کلیسا', en: 'Cathedral salt' } },
  crimson: { item: 'grave_ash', chance: 0.16, min: 1, max: 2,
    name: { fa: 'خاکستر جنگل', en: 'Forest ash' } },
  ashen: { item: 'ember_heart', chance: 0.08, min: 1, max: 1,
    name: { fa: 'قلب کوره', en: 'Forge heart' } },
  abyss: { item: 'soul_shard', chance: 0.14, min: 1, max: 2,
    name: { fa: 'تکهٔ روح مغاک', en: 'Abyss soul shard' } },
};
export const regionMaterialFor = regionId =>
  REGION_MATERIAL_DROPS[regionId] || null;
// rng: () => 0..1 (injectable for tests). Returns {item,count} | null.
export function rollRegionDrop(regionId, rng = Math.random) {
  const d = REGION_MATERIAL_DROPS[regionId];
  if (!d || typeof rng !== 'function' || rng() >= d.chance) return null;
  const count = d.min + Math.floor(rng() * (d.max - d.min + 1));
  return { item: d.item, count: Math.max(d.min, Math.min(d.max, count)) };
}
// Full drop roll for one kill: enemy loot table + region material.
// Returns { souls, items: [{item,count}] } (souls = fixed table grant).
export function rollKillDrops(enemyType, regionId, rng = Math.random) {
  const loot = ENEMY_LOOT[enemyType] || ENEMY_LOOT.husk;
  const items = [];
  for (const d of loot.drops || []) {
    if (rng() < d.chance) {
      const count = d.min + Math.floor(rng() * (d.max - d.min + 1));
      items.push({ item: d.item, count: Math.max(d.min, Math.min(d.max, count)) });
    }
  }
  const region = rollRegionDrop(regionId, rng);
  if (region) {
    const ex = items.find(i => i.item === region.item);
    if (ex) ex.count += region.count; else items.push(region);
  }
  const sMin = loot.souls?.min || 0, sMax = loot.souls?.max || sMin;
  return { souls: sMin + Math.floor(rng() * (sMax - sMin + 1)), items };
}
