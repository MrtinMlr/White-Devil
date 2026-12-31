// Narrative data for White Devil (شیطان سپید): NPCs, side quests, moral
// decisions, endings, codex and factions. Pure data + one pure function;
// no DOM, no state imports, so it can be loaded anywhere (game, tests, tools).
//
// Localized fields are always { fa, en }. Dialogue `effect` strings are a
// small machine-readable vocabulary the game layer interprets:
//   'morality:+10' / 'morality:-15'  shift the morality axis (see morality.js)
//   'flag:<name>'                    set a story flag
//   'quest:start:<questId>'          begin a side quest from QUESTS
//   'shop:<npcId>'                   open that NPC's shop / upgrade screen
//   'item:give:<itemId>'             grant an item
//   'map:unlock:<regionId>'          reveal a region on the map
// A choice with next:null ends the conversation.
//
// Morality axis matches morality.js: -100 (devil) .. +100 (angel), with the
// devil/angel forms beyond -25 / +25. endingFor() uses the same thresholds.

// ---------------------------------------------------------------- NPCs
// Each NPC: { id, name, role, faction, region, startNode, dialogue }
// dialogue is a flat list of nodes { id, text:{fa,en}, choices:[...] };
// a choice is { text:{fa,en}, next, effect? } where next is a node id or null.
export const NPCS = [
  {
    id: 'blacksmith',
    name: { fa: 'بهرام، آهنگرِ سوخته', en: 'Bahram, the Ashen Smith' },
    role: { fa: 'آهنگر؛ ارتقای سلاح و زره', en: 'Blacksmith; weapon and armor upgrades' },
    faction: 'forsaken',
    region: 'ashen',
    startNode: 'start',
    dialogue: [
      {
        id: 'start',
        text: {
          fa: 'شمشیرت را بده ببینم… هوم. لبه‌اش از سرما ترک خورده، نه از جنگ. این گذرگاه با آهن هم همان کاری را می‌کند که با آدم‌ها می‌کند.',
          en: 'Hand me that blade… Hm. Its edge cracked from the cold, not from battle. This pass does to iron what it does to men.',
        },
        choices: [
          { text: { fa: 'می‌توانی درستش کنی؟', en: 'Can you mend it?' }, next: 'temper' },
          { text: { fa: 'چرا در شهرِ سوخته مانده‌ای؟', en: 'Why stay in a burned city?' }, next: 'story' },
          { text: { fa: 'خداحافظ، استاد.', en: 'Farewell, smith.' }, next: null },
        ],
      },
      {
        id: 'temper',
        text: {
          fa: 'آهن را با خونِ مقدس آب می‌دهم یا با خاکسترِ مغاک. اولی پاک است، دومی تشنه. انتخاب با توست؛ بهایش هم با توست.',
          en: 'I can quench the steel in holy blood, or in abyss ash. The first is clean. The second is thirsty. The choice is yours; so is the price.',
        },
        choices: [
          { text: { fa: 'با خونِ مقدس آبش بده.', en: 'Quench it in holy blood.' }, next: 'holy', effect: 'morality:+5' },
          { text: { fa: 'با خاکسترِ مغاک.', en: 'In abyss ash.' }, next: 'abyss', effect: 'morality:-5' },
          { text: { fa: 'فعلاً نه.', en: 'Not yet.' }, next: 'start' },
        ],
      },
      {
        id: 'holy',
        text: {
          fa: 'باشد. تیغه‌ات سبک‌تر می‌شود و دستت پاک‌تر. فقط یادت باشد: شمشیرِ پاک، صاحبِ پاک نمی‌سازد.',
          en: 'So be it. Your blade grows lighter, your hand cleaner. Just remember: a clean sword does not make a clean man.',
        },
        choices: [
          { text: { fa: 'ممنونم.', en: 'Thank you.' }, next: null, effect: 'shop:blacksmith' },
        ],
      },
      {
        id: 'abyss',
        text: {
          fa: 'خاکستر، خونِ دشمن را می‌خواهد و هر بار کمی بیشتر. اگر روزی صدای تیغه‌ات را شنیدی، تعجب نکن.',
          en: 'The ash will want enemy blood, and a little more each time. If one day you hear your blade whisper, do not be surprised.',
        },
        choices: [
          { text: { fa: 'قبول است.', en: 'I accept.' }, next: null, effect: 'shop:blacksmith' },
        ],
      },
      {
        id: 'story',
        text: {
          fa: 'شهر سوخت و همه رفتند. من ماندم، چون کوره‌ام هنوز گرم بود. آدم وقتی جایی برای رفتن ندارد، اسمش را می‌گذارد وفاداری. زغالِ کوره‌ام تمام شده؛ اگر از معدنِ یخ‌زده برایم بیاوری، بدهکارت نمی‌مانم.',
          en: 'The city burned and everyone left. I stayed because my forge was still warm. When a man has nowhere to go, he calls it loyalty. My coal is spent; bring me some from the frozen mine and I will owe you.',
        },
        choices: [
          { text: { fa: 'برایت زغال می‌آورم.', en: 'I will bring you coal.' }, next: 'quest', effect: 'quest:start:cold_iron' },
          { text: { fa: 'شاید بعداً.', en: 'Perhaps later.' }, next: null },
        ],
      },
      {
        id: 'quest',
        text: {
          fa: 'معدن، شمالِ شهر است؛ جایی که مرده‌ها هنوز کلنگ می‌زنند. زغالِ سیاه را بیاور، نه آن خاکستری‌ها را. آن‌ها استخوان‌اند.',
          en: 'The mine is north of the city, where the dead still swing their picks. Bring the black coal, not the grey kind. The grey kind is bone.',
        },
        choices: [
          { text: { fa: 'برمی‌گردم.', en: 'I will return.' }, next: null },
        ],
      },
    ],
  },
  {
    id: 'merchant',
    name: { fa: 'لیلا، سوداگرِ خاکستر', en: 'Layla, the Ash Merchant' },
    role: { fa: 'بازرگان دوره‌گرد؛ خرید و فروش', en: 'Wandering merchant; buy and sell' },
    faction: 'forsaken',
    region: 'frostfall',
    startNode: 'start',
    dialogue: [
      {
        id: 'start',
        text: {
          fa: 'نزدیک‌تر بیا، شیطان سپید. نه، نترس؛ به همه همین را می‌گویم. اسم‌ها ارزان‌اند، جان‌ها گران.',
          en: 'Come closer, White Devil. No, do not flinch; I call everyone that. Names are cheap. Lives are dear.',
        },
        choices: [
          { text: { fa: 'چه می‌فروشی؟', en: 'What are you selling?' }, next: 'shop' },
          { text: { fa: 'از کجا می‌دانی چه می‌شوم؟', en: 'How do you know what I will become?' }, next: 'name' },
          { text: { fa: 'چیزی نمی‌خواهم.', en: 'I want nothing.' }, next: null },
        ],
      },
      {
        id: 'shop',
        text: {
          fa: 'فلاسکِ خونِ مقدس، نمکِ گور، کلیدِ درهایی که نباید باز شوند. هر چه برای زنده ماندن لازم است و چند چیز برای پشیمان شدن.',
          en: 'Flasks of holy blood, grave salt, keys to doors that should stay shut. Everything you need to survive, and a few things to regret.',
        },
        choices: [
          { text: { fa: 'نشانم بده.', en: 'Show me.' }, next: null, effect: 'shop:merchant' },
          { text: { fa: 'اول یک سؤال.', en: 'A question first.' }, next: 'name' },
        ],
      },
      {
        id: 'name',
        text: {
          fa: 'در این دره، هر که زنده برگشته یا شاخ داشته یا هاله. تو هنوز هیچ‌کدام را کامل نداری. همین، تو را از همه گران‌بهاتر می‌کند.',
          en: 'In this valley, everyone who came back alive had horns or a halo. You have neither, not yet. That makes you the most valuable thing here.',
        },
        choices: [
          { text: { fa: 'برای کی گران‌بها؟', en: 'Valuable to whom?' }, next: 'debt' },
          { text: { fa: 'خداحافظ.', en: 'Farewell.' }, next: null },
        ],
      },
      {
        id: 'debt',
        text: {
          fa: 'برای هر دو طرف. محفلِ نور برای روحت دعا می‌خواند و دربارِ مغاک برایش قیمت گذاشته. من فقط واسطه‌ام؛ خاکستر می‌خرم، خاکستر می‌فروشم. یک محموله‌ام در برف گم شده؛ پیدایش کن، نصفش مال تو.',
          en: 'To both sides. The Order of Light prays for your soul; the Abyss Court has named its price. I am only a broker; I buy ash, I sell ash. One of my shipments is lost in the snow. Find it, and half is yours.',
        },
        choices: [
          { text: { fa: 'محموله را پیدا می‌کنم.', en: 'I will find the shipment.' }, next: 'quest', effect: 'quest:start:price_of_ash' },
          { text: { fa: 'با مغاک معامله نمی‌کنم.', en: 'I do not deal with the Abyss.' }, next: 'refuse', effect: 'morality:+5' },
        ],
      },
      {
        id: 'quest',
        text: {
          fa: 'صندوقِ آهنی، زیرِ پلِ شکسته. اگر صدایی از تویش شنیدی، بازش نکن. آن صدا، جنسِ من نیست؛ جنسِ خودش است.',
          en: 'An iron chest, under the broken bridge. If you hear a voice from inside, do not open it. That voice is not my merchandise. It is its own.',
        },
        choices: [
          { text: { fa: 'فهمیدم.', en: 'Understood.' }, next: null },
        ],
      },
      {
        id: 'refuse',
        text: {
          fa: 'چه پاک. ببینیم تا کی. در این سرما، پاکی هم مثل بقیهٔ چیزها یخ می‌زند و می‌شکند.',
          en: 'How pure. We shall see for how long. In this cold, purity freezes and cracks like everything else.',
        },
        choices: [
          { text: { fa: 'می‌بینیم.', en: 'We shall see.' }, next: null },
        ],
      },
    ],
  },
  {
    id: 'pilgrim',
    name: { fa: 'پیرمردِ زائر', en: 'The Old Pilgrim' },
    role: { fa: 'راهنمای گذرگاه؛ نقشه و راه‌های پنهان', en: 'Guide of the pass; maps and hidden paths' },
    faction: 'order_of_light',
    region: 'frostfall',
    startNode: 'start',
    dialogue: [
      {
        id: 'start',
        text: {
          fa: 'راه را گم کرده‌ای، یا راه تو را گم کرده است؟ در برف، هر دو یکی است.',
          en: 'Have you lost the road, or has the road lost you? In the snow, they are the same thing.',
        },
        choices: [
          { text: { fa: 'راهِ دروازه کجاست؟', en: 'Which way to the Gate?' }, next: 'road' },
          { text: { fa: 'تو کی هستی؟', en: 'Who are you?' }, next: 'who' },
          { text: { fa: 'همراهم می‌آیی؟', en: 'Will you walk with me?' }, next: 'join' },
        ],
      },
      {
        id: 'road',
        text: {
          fa: 'از کنارِ زیارتگاه بگذر و ردِّ زنگ‌ها را بگیر؛ هر جا صدا قطع شد، همان‌جا نگهبان خوابیده است. از پلِ شکسته نرو، مگر آن‌که برای افتادن آماده باشی.',
          en: 'Pass the shrine and follow the bells; where their sound stops, the Guardian sleeps. Do not cross the broken bridge unless you are ready to fall.',
        },
        choices: [
          { text: { fa: 'ممنونم، پیرمرد.', en: 'Thank you, old man.' }, next: null, effect: 'map:unlock:abyss' },
          { text: { fa: 'تو کی هستی؟', en: 'Who are you?' }, next: 'who' },
        ],
      },
      {
        id: 'who',
        text: {
          fa: 'زائری بودم. به زیارتگاه رسیدم و دیدم خدا خانه نیست. از آن روز فقط راه می‌روم؛ شاید راه، خودش مقصد باشد.',
          en: 'I was a pilgrim. I reached the shrine and found that God was not home. Since that day I only walk; perhaps the road itself is the destination.',
        },
        choices: [
          { text: { fa: 'ایمانت را از دست دادی؟', en: 'Did you lose your faith?' }, next: 'faith' },
          { text: { fa: 'راهِ دروازه را نشانم بده.', en: 'Show me the way to the Gate.' }, next: 'road' },
        ],
      },
      {
        id: 'faith',
        text: {
          fa: 'نه. ایمانم را جایی جا گذاشتم و حالا دنبالش می‌گردم. تو هم اگر چیزی جا گذاشته‌ای، از همین حالا برگرد؛ برف، ردِّ پا را زود می‌پوشاند.',
          en: 'No. I left my faith somewhere, and now I search for it. If you have left something behind, turn back now; the snow covers footprints quickly.',
        },
        choices: [
          { text: { fa: 'برنمی‌گردم.', en: 'I will not turn back.' }, next: 'join' },
        ],
      },
      {
        id: 'join',
        text: {
          fa: 'من با کسی راه نمی‌روم؛ راهم از راهِ همه جداست. اما زائرانِ جوانی در برف مانده‌اند و چراغشان رو به خاموشی است. اگر پیدایشان کنی و به زیارتگاه برسانی، راه، بدهکارِ تو می‌شود.',
          en: 'I walk with no one; my road parts from every other. But young pilgrims are stranded in the snow and their lantern is dying. Find them, lead them to the shrine, and the road itself will owe you.',
        },
        choices: [
          { text: { fa: 'پیدایشان می‌کنم.', en: 'I will find them.' }, next: 'quest', effect: 'quest:start:pilgrims_road' },
          { text: { fa: 'وقت ندارم.', en: 'I have no time.' }, next: null },
        ],
      },
      {
        id: 'quest',
        text: {
          fa: 'شرقِ گذرگاه، زیرِ صخرهٔ کج. چراغشان را که دیدی، اسمشان را صدا نزن؛ در برف، اسم را باد می‌برد و چیزهای دیگر برمی‌گردانند.',
          en: 'East of the pass, beneath the leaning rock. When you see their lantern, do not call their names; in the snow, the wind carries names away and other things bring them back.',
        },
        choices: [
          { text: { fa: 'می‌روم.', en: 'I am going.' }, next: null },
        ],
      },
    ],
  },
  {
    id: 'wounded_knight',
    name: { fa: 'کاوه، شوالیهٔ زخمی', en: 'Kaveh, the Wounded Knight' },
    role: { fa: 'شوالیهٔ محفلِ نور؛ سوگند و شمشیر', en: 'Knight of the Order of Light; oath and sword' },
    faction: 'order_of_light',
    region: 'frostfall',
    startNode: 'start',
    dialogue: [
      {
        id: 'start',
        text: {
          fa: 'شمشیرت را بکش یا غلاف کن؛ این بلاتکلیفی از زخمم بیشتر درد دارد.',
          en: 'Draw your sword or sheathe it; this hesitation hurts more than my wound.',
        },
        choices: [
          { text: { fa: 'کی زخمی‌ات کرد؟', en: 'Who wounded you?' }, next: 'wound' },
          { text: { fa: 'درمانت می‌کنم.', en: 'I will treat your wound.' }, next: 'heal', effect: 'morality:+10' },
          { text: { fa: 'دردت را تمام می‌کنم.', en: 'I will end your pain.' }, next: 'kill', effect: 'morality:-15' },
        ],
      },
      {
        id: 'wound',
        text: {
          fa: 'برادرانِ خودم. محفلِ نور گفت دروازه باید بسته بماند، به هر قیمت. من پرسیدم قیمت را کی می‌پردازد. جوابشان همین زخم بود.',
          en: 'My own brothers. The Order said the Gate must stay shut, at any price. I asked who pays the price. This wound was their answer.',
        },
        choices: [
          { text: { fa: 'درمانت می‌کنم.', en: 'I will treat your wound.' }, next: 'heal', effect: 'morality:+10' },
          { text: { fa: 'پس محفل، دروغ گفته است.', en: 'Then the Order has lied.' }, next: 'oath' },
        ],
      },
      {
        id: 'heal',
        text: {
          fa: '…دستت نمی‌لرزد. یا فرشته‌ای، یا هنوز آدمی. شمشیرم را بگیر؛ سوگندم را به تو می‌سپارم: دروازه را باز کن، اما نگذار چیزی از آن طرف، تو را با خودش برگرداند.',
          en: '…Your hand does not tremble. Either you are an angel, or still a man. Take my sword; I leave my oath with you: open the Gate, but let nothing from the other side bring you back with it.',
        },
        choices: [
          { text: { fa: 'سوگندت را نگه می‌دارم.', en: 'I will keep your oath.' }, next: null, effect: 'quest:start:knights_oath' },
        ],
      },
      {
        id: 'oath',
        text: {
          fa: 'دروغ نه؛ نیم‌حقیقت. و نیم‌حقیقت از دروغ خطرناک‌تر است، چون می‌شود رویش نماز خواند.',
          en: 'Not a lie; a half-truth. And a half-truth is more dangerous than a lie, because you can pray upon it.',
        },
        choices: [
          { text: { fa: 'زنده بمان و خودت بگو.', en: 'Live, and say it yourself.' }, next: 'heal', effect: 'morality:+10' },
          { text: { fa: 'خداحافظ، شوالیه.', en: 'Farewell, knight.' }, next: null },
        ],
      },
      {
        id: 'kill',
        text: {
          fa: 'پس شیطان سپید، بالاخره رنگش را نشان داد… بزن. فقط وقتی شاخ‌هایت کامل شد، یادت باشد اولینشان از رحمِ من جوانه زد، نه از خشمِ تو.',
          en: 'So the White Devil shows his color at last… Strike, then. Only remember, when your horns are grown: the first of them sprouted from my mercy, not your anger.',
        },
        choices: [
          { text: { fa: '…', en: '…' }, next: null, effect: 'flag:knight_killed' },
        ],
      },
    ],
  },
  {
    id: 'forsaken_child',
    name: { fa: 'نیلوفر، کودکِ رهاشده', en: 'Niloofar, the Forsaken Child' },
    role: { fa: 'کودکِ گمشدهٔ شهرِ خاکستر', en: 'Lost child of the Ashen City' },
    faction: 'forsaken',
    region: 'ashen',
    startNode: 'start',
    dialogue: [
      {
        id: 'start',
        text: {
          fa: 'تو هم صدای زنگ را می‌شنوی؟ مامان گفت هر وقت زنگ زد، قایم شوم. ولی دیگر جایی برای قایم شدن نیست.',
          en: 'Do you hear the bell too? Mama said whenever it rings, I should hide. But there is nowhere left to hide.',
        },
        choices: [
          { text: { fa: 'اسمت چیست؟', en: 'What is your name?' }, next: 'name' },
          { text: { fa: 'مامانت کجاست؟', en: 'Where is your mother?' }, next: 'mother' },
          { text: { fa: 'بیا با من، اینجا امن نیست.', en: 'Come with me; it is not safe here.' }, next: 'escort', effect: 'morality:+10' },
        ],
      },
      {
        id: 'name',
        text: {
          fa: 'نیلوفر. مامان می‌گفت نیلوفر توی مرداب هم گل می‌دهد. ولی اینجا فقط برف است و خاکستر. گل‌ها کجا می‌روند وقتی می‌میرند؟',
          en: 'Niloofar. Mama said a lotus blooms even in a swamp. But here there is only snow and ash. Where do flowers go when they die?',
        },
        choices: [
          { text: { fa: 'زیرِ برف می‌خوابند تا بهار.', en: 'They sleep under the snow until spring.' }, next: 'mother' },
          { text: { fa: 'نمی‌دانم.', en: 'I do not know.' }, next: 'mother' },
        ],
      },
      {
        id: 'mother',
        text: {
          fa: 'مامان رفت عروسکم را بیاورد و برنگشت. گاهی شب‌ها صدایش را از توی کوچه می‌شنوم، ولی وقتی نگاه می‌کنم، فقط یک سایه است که بلد نیست در بزند.',
          en: 'Mama went to fetch my doll and never came back. Some nights I hear her voice in the alley, but when I look, it is only a shadow that does not know how to knock.',
        },
        choices: [
          { text: { fa: 'عروسکت را برایت می‌آورم.', en: 'I will bring your doll back.' }, next: 'quest', effect: 'quest:start:childs_doll' },
          { text: { fa: 'بیا با من، نیلوفر.', en: 'Come with me, Niloofar.' }, next: 'escort', effect: 'morality:+10' },
          { text: { fa: 'همین‌جا بمان.', en: 'Stay here.' }, next: 'leave', effect: 'morality:-10' },
        ],
      },
      {
        id: 'quest',
        text: {
          fa: 'خانه‌مان تهِ کوچهٔ سوخته است. عروسکم پارچه‌ای است، یک چشمش افتاده. اگر مامان را دیدی… بهش بگو دیگر از تاریکی نمی‌ترسم. دروغ بگو، اشکالی ندارد.',
          en: 'Our house is at the end of the burned alley. My doll is cloth, and one eye has fallen out. If you see Mama… tell her I am not afraid of the dark anymore. Lie to her; it is all right.',
        },
        choices: [
          { text: { fa: 'برمی‌گردم، قول می‌دهم.', en: 'I will come back. I promise.' }, next: null },
        ],
      },
      {
        id: 'escort',
        text: {
          fa: 'دستت سرد است… مثل دستِ مامان، آخرهایش. ولی اشکالی ندارد. سرد بودن یعنی هنوز هستی.',
          en: 'Your hand is cold… like Mama’s hand, near the end. But it is all right. Being cold means you are still here.',
        },
        choices: [
          { text: { fa: 'نزدیکم بمان.', en: 'Stay close to me.' }, next: null, effect: 'flag:child_escorted' },
        ],
      },
      {
        id: 'leave',
        text: {
          fa: 'باشد. من همین‌جا می‌مانم و به زنگ گوش می‌دهم. تو برو. آدم‌بزرگ‌ها همیشه می‌روند.',
          en: 'All right. I will stay here and listen to the bell. You go. Grown-ups always go.',
        },
        choices: [
          { text: { fa: '…', en: '…' }, next: null, effect: 'flag:child_left' },
        ],
      },
    ],
  },
  {
    id: 'bishop_ghost',
    name: { fa: 'یونس، اسقفِ بی‌گور', en: 'Yunes, the Unburied Bishop' },
    role: { fa: 'روحِ اسقفِ اعظم؛ اعتراف و حقیقتِ دروازه', en: 'Ghost of the Archbishop; confession and the truth of the Gate' },
    faction: 'order_of_light',
    region: 'cathedral',
    startNode: 'start',
    dialogue: [
      {
        id: 'start',
        text: {
          fa: 'زانو بزن، فرزندم. نه برای من؛ برای چیزی که هنوز در تو زنده است.',
          en: 'Kneel, my child. Not for me; for the thing in you that is still alive.',
        },
        choices: [
          { text: { fa: 'تو مرده‌ای، اسقف.', en: 'You are dead, Bishop.' }, next: 'dead' },
          { text: { fa: 'می‌خواهم اعتراف کنم.', en: 'I wish to confess.' }, next: 'confess' },
          { text: { fa: 'حقیقتِ دروازه را بگو.', en: 'Tell me the truth of the Gate.' }, next: 'truth' },
        ],
      },
      {
        id: 'dead',
        text: {
          fa: 'مرده‌ام، اما گناهم نمرده است. ما دروازه را بستیم و اسمش را گذاشتیم نجات. شهر را به خاکستر سپردیم و اسمش را گذاشتیم قربانی.',
          en: 'I am dead, but my sin is not. We shut the Gate and called it salvation. We gave the city to the ash and called it sacrifice.',
        },
        choices: [
          { text: { fa: 'پس چرا هنوز اینجایی؟', en: 'Then why are you still here?' }, next: 'truth' },
          { text: { fa: 'اعتراف می‌کنم.', en: 'I will confess.' }, next: 'confess' },
        ],
      },
      {
        id: 'confess',
        text: {
          fa: 'بگو. اما بدان: من مرده‌ام و بخششم هم مرده است. این اعتراف برای توست، نه برای خدا.',
          en: 'Speak. But know this: I am dead, and my absolution is dead with me. This confession is for you, not for God.',
        },
        choices: [
          { text: { fa: 'راستش را می‌گویم؛ همه‌اش را.', en: 'I will tell the truth; all of it.' }, next: 'absolve', effect: 'morality:+10' },
          { text: { fa: 'گناهی ندارم.', en: 'I have no sins.' }, next: 'lie', effect: 'morality:-5' },
        ],
      },
      {
        id: 'absolve',
        text: {
          fa: 'شنیدم. سبک‌تر شدی، نه پاک‌تر؛ همین هم کم نیست. برو، و این بار دروغی برای خودت نساز.',
          en: 'I heard you. You are lighter now, not cleaner; that is no small thing. Go, and this time build no lie for yourself.',
        },
        choices: [
          { text: { fa: 'حقیقتِ دروازه؟', en: 'And the truth of the Gate?' }, next: 'truth' },
          { text: { fa: 'خداحافظ.', en: 'Farewell.' }, next: null },
        ],
      },
      {
        id: 'lie',
        text: {
          fa: 'دروغ را از صدایت می‌شناسم، فرزندم؛ عمری با آن نماز خواندم. برو. وقتی شاخ یا هاله‌ات کامل شد، برگرد و دوباره دروغ بگو؛ آن وقت باورت می‌کنم.',
          en: 'I know a lie by its voice, my child; I prayed with one my whole life. Go. When your horns or your halo are complete, return and lie to me again; then I will believe you.',
        },
        choices: [
          { text: { fa: 'می‌روم.', en: 'I am going.' }, next: null },
        ],
      },
      {
        id: 'truth',
        text: {
          fa: 'دروازه نه به بهشت باز می‌شود نه به جهنم؛ به انتخاب باز می‌شود. نور از رحمتت سیر می‌شود و مغاک از خشمت، و هر دو تو را شیطان سپید می‌خوانند تا یادت برود آدمی. رازِ من همین بود؛ حالا رازِ توست. اعترافم را به شهر برسان، شاید گورم را پیدا کنم.',
          en: 'The Gate opens neither to heaven nor to hell; it opens to choice. The Light feeds on your mercy and the Abyss on your wrath, and both call you the White Devil so you forget you are a man. That was my secret; now it is yours. Carry my confession to the city, and perhaps I shall find my grave.',
        },
        choices: [
          { text: { fa: 'اعترافت را می‌رسانم.', en: 'I will carry your confession.' }, next: null, effect: 'quest:start:bishops_confession' },
          { text: { fa: 'رازت پیشِ من می‌ماند.', en: 'Your secret stays with me.' }, next: null, effect: 'flag:bishop_secret_kept' },
        ],
      },
    ],
  },
];

// ---------------------------------------------------------------- Quests
// Each quest: { id, giver, region, title, desc, stages, reward }
// stages are ordered { id, title:{fa,en}, desc:{fa,en} };
// reward is { souls, item, text:{fa,en} } (item may be null).
export const QUESTS = [
  {
    id: 'cold_iron',
    giver: 'blacksmith',
    region: 'ashen',
    title: { fa: 'آهنِ سرد', en: 'Cold Iron' },
    desc: {
      fa: 'کورهٔ بهرام خاموش شده و شهرِ خاکستر بی‌آهنگر مانده است. از معدنِ یخ‌زده زغالِ سیاه بیاور.',
      en: 'Bahram’s forge has gone cold and the Ashen City has no smith. Bring black coal from the frozen mine.',
    },
    stages: [
      {
        id: 'to_mine',
        objective: { type: 'reach', region: 'ashen', x: 2400 },
        title: { fa: 'به معدنِ یخ‌زده برو', en: 'Reach the frozen mine' },
        desc: { fa: 'شمالِ شهر، جایی که مرده‌ها هنوز کلنگ می‌زنند.', en: 'North of the city, where the dead still swing their picks.' },
      },
      {
        id: 'gather_coal',
        objective: { type: 'collect', item: 'grave_ash', count: 3 },
        title: { fa: 'سه تکه زغالِ سیاه جمع کن', en: 'Gather three lumps of black coal' },
        desc: { fa: 'زغالِ خاکستری را برندار؛ آن‌ها استخوان‌اند و کوره را نفرین می‌کنند.', en: 'Leave the grey coal; it is bone, and it curses the forge.' },
      },
      {
        id: 'return',
        objective: { type: 'talk', npc: 'blacksmith' },
        title: { fa: 'زغال را به بهرام برسان', en: 'Deliver the coal to Bahram' },
        desc: { fa: 'کوره دوباره روشن می‌شود و بهرام شمشیرت را بی‌مزد آب می‌دهد.', en: 'The forge will burn again, and Bahram will temper your blade for free.' },
      },
    ],
    reward: {
      souls: 300,
      item: 'ember_sigil',
      text: { fa: '۳۰۰ روح و نشانِ اخگر؛ ارتقای سلاح نزد بهرام ارزان‌تر می‌شود.', en: '300 souls and the Ember Sigil; Bahram’s upgrades cost less.' },
    },
    // v7.1 multi-ending: chosen at claim time in the journal. Each outcome
    // has its own reward + consequence (morality/faction/trust/flag).
    outcomes: [
      { id: 'forge_relit', morality: 8, faction: { forsaken: 12 }, trust: 25,
        reward: { souls: 300, item: 'ember_sigil' },
        title: { fa: 'کوره را دوباره روشن کن', en: 'Relight the forge' },
        desc: { fa: 'زغال را به بهرام بده. کورهٔ شهر خاکستر دوباره می‌سوزد و نشانِ اخگر مال توست.',
          en: 'Give Bahram the coal. The Ashen forge burns again, and the Ember Sigil is yours.' },
        consequence: { fa: 'بهرام به تو اعتماد می‌کند؛ ارتقا نزد او ارزان‌تر می‌شود.',
          en: 'Bahram trusts you; his upgrades grow cheaper.' } },
      { id: 'keep_coal', morality: -6, faction: { forsaken: -10 }, trust: -20,
        reward: { souls: 650, item: 'grave_ash', itemCount: 4 },
        title: { fa: 'زغال را برای خودت نگه دار', en: 'Keep the coal' },
        desc: { fa: 'زغال سیاه در بازار خاکستر گران است. بهرام می‌فهمد؛ شهر هم.',
          en: 'Black coal fetches a price in the ash market. Bahram will know. So will the city.' },
        consequence: { fa: 'روح بیشتر، اما بهرام سرد می‌شود و نشانِ اخگر را نمی‌گیری.',
          en: 'More souls, but Bahram turns cold and the sigil is lost.' } },
      { id: 'curse_forge', morality: -14, faction: { abyss: 12, forsaken: -6 }, trust: -5,
        reward: { souls: 450, item: 'ember_heart', relic: 'ember_core' },
        title: { fa: 'کوره را با خاکستر استخوان نفرین کن', en: 'Curse the forge with bone-ash' },
        desc: { fa: 'زغال خاکستری را قاطی کن. کوره با صدای مرده‌ها می‌سوزد و هستهٔ اخگر را پس می‌دهد.',
          en: 'Mix in the grey coal. The forge burns with the voices of the dead and spits out an Ember Core.' },
        consequence: { fa: 'یادگار هستهٔ اخگر، اما مغاک نزدیک‌تر می‌شود.',
          en: 'The Ember Core relic, but the Abyss draws closer.' } },
    ],
  },
  {
    id: 'price_of_ash',
    giver: 'merchant',
    region: 'frostfall',
    title: { fa: 'بهای خاکستر', en: 'The Price of Ash' },
    desc: {
      fa: 'محمولهٔ لیلا زیرِ پلِ شکسته گم شده است؛ صندوقی آهنی که از تویش صدا می‌آید.',
      en: 'Layla’s shipment is lost beneath the broken bridge: an iron chest with a voice inside.',
    },
    stages: [
      {
        id: 'find_chest',
        objective: { type: 'reach', region: 'frostfall', x: 1500 },
        title: { fa: 'صندوقِ آهنی را پیدا کن', en: 'Find the iron chest' },
        desc: { fa: 'زیرِ پلِ شکسته، میانِ برف و استخوان‌های قدیمی.', en: 'Beneath the broken bridge, among snow and old bones.' },
      },
      {
        id: 'the_voice',
        objective: { type: 'choice', decision: 'merchant_chest' },
        title: { fa: 'به صدای صندوق گوش بده یا مهرش کن', en: 'Hear the chest’s voice, or seal it shut' },
        desc: {
          fa: 'صدا، نامت را می‌داند و وعدهٔ قدرت می‌دهد. گوش دادن، ارزان نیست؛ نشنیدن هم.',
          en: 'The voice knows your name and promises power. Listening has a price; so does refusing to hear.',
        },
      },
      {
        id: 'deliver',
        objective: { type: 'talk', npc: 'merchant' },
        title: { fa: 'صندوق را به لیلا برگردان', en: 'Return the chest to Layla' },
        desc: { fa: 'نصفِ محموله مال توست؛ اگر چیزی از آن کم شده باشد، لیلا می‌فهمد.', en: 'Half the shipment is yours; if anything is missing, Layla will know.' },
      },
    ],
    reward: {
      souls: 450,
      item: 'grave_salt',
      text: { fa: '۴۵۰ روح و نمکِ گور؛ لیلا از این پس جنسِ نایاب هم نشان می‌دهد.', en: '450 souls and grave salt; Layla will show you her rare stock.' },
    },
    outcomes: [
      { id: 'return_sealed', morality: 8, faction: { forsaken: 10 }, trust: 25,
        reward: { souls: 450, item: 'grave_salt' },
        title: { fa: 'صندوق مهرشده را برگردان', en: 'Return it sealed' },
        desc: { fa: 'صدا را نشنیده بگیر و صندوق را همان‌طور که بود به لیلا بده.',
          en: 'Ignore the voice and hand Layla the chest exactly as found.' },
        consequence: { fa: 'لیلا جنس نایاب نشان می‌دهد و ارزان‌تر می‌فروشد.',
          en: 'Layla shows rare stock and sells cheaper.' } },
      { id: 'open_and_share', morality: -8, faction: { abyss: 8 }, trust: -10,
        reward: { souls: 800, item: 'soul_shard', itemCount: 3 },
        title: { fa: 'صندوق را باز کن و سهمت را بردار', en: 'Open it and take your share' },
        desc: { fa: 'صدا راست می‌گفت: توی صندوق روح است. نصفش مال تو، نصفش… دیگر نیست.',
          en: 'The voice told the truth: souls inside. Half are yours. Half are… gone.' },
        consequence: { fa: 'روح بسیار، اما لیلا دیگر به تو اعتماد نمی‌کند.',
          en: 'A fortune in souls, but Layla no longer trusts you.' } },
      { id: 'burn_chest', morality: 4, faction: { light: 8, forsaken: -6 }, trust: -15,
        reward: { souls: 250, item: 'cleansing_salt', itemCount: 2 },
        title: { fa: 'صندوق را بسوزان', en: 'Burn the chest' },
        desc: { fa: 'صدا تا آخرین لحظه اسمت را صدا می‌زند. بعد، سکوت برف.',
          en: 'The voice calls your name to the last moment. Then, snow-silence.' },
        consequence: { fa: 'محفل نور خشنود است؛ لیلا نه.',
          en: 'The Order of Light approves. Layla does not.' } },
    ],
  },
  {
    id: 'pilgrims_road',
    giver: 'pilgrim',
    region: 'frostfall',
    title: { fa: 'راهِ زائران', en: 'The Pilgrims’ Road' },
    desc: {
      fa: 'زائرانِ جوان در برف مانده‌اند و چراغشان رو به خاموشی است. به زیارتگاه برسانشان.',
      en: 'Young pilgrims are stranded in the snow and their lantern is dying. Lead them to the shrine.',
    },
    stages: [
      {
        id: 'find_pilgrims',
        objective: { type: 'reach', region: 'frostfall', x: 2800 },
        title: { fa: 'زائران را زیرِ صخرهٔ کج پیدا کن', en: 'Find the pilgrims beneath the leaning rock' },
        desc: { fa: 'شرقِ گذرگاه؛ چراغشان را ببین، اما اسمشان را صدا نزن.', en: 'East of the pass; look for their lantern, but do not call their names.' },
      },
      {
        id: 'escort',
        objective: { type: 'reach', region: 'frostfall', x: 4200 },
        title: { fa: 'زائران را از گذرگاه عبور بده', en: 'Escort the pilgrims through the pass' },
        desc: { fa: 'زائرانِ تهی بوی چراغ را می‌شنوند. نگذار چراغ خاموش شود.', en: 'The hollow pilgrims can smell the lantern. Do not let it go out.' },
      },
      {
        id: 'shrine',
        objective: { type: 'shrine', region: 'frostfall' },
        title: { fa: 'به زیارتگاهِ سپید برس', en: 'Reach the White Shrine' },
        desc: { fa: 'زائران دعایت می‌کنند؛ در این سرما، دعا هم نوعی آتش است.', en: 'The pilgrims will pray for you; in this cold, a prayer is a kind of fire.' },
      },
    ],
    reward: {
      souls: 350,
      item: 'pilgrim_lantern',
      text: { fa: '۳۵۰ روح و چراغِ زائر؛ مهِ گذرگاه کمتر راه را می‌پوشاند.', en: '350 souls and the Pilgrim Lantern; the fog hides less of the road.' },
    },
  },
  {
    id: 'knights_oath',
    giver: 'wounded_knight',
    region: 'frostfall',
    title: { fa: 'سوگندِ شوالیه', en: 'The Knight’s Oath' },
    desc: {
      fa: 'کاوه سوگندش را به تو سپرده است: دروازه را باز کن، اما نگذار چیزی از آن طرف تو را برگرداند.',
      en: 'Kaveh has left his oath with you: open the Gate, but let nothing from the other side bring you back.',
    },
    stages: [
      {
        id: 'take_sword',
        objective: { type: 'reach', region: 'frostfall', x: 4300 },
        title: { fa: 'شمشیرِ کاوه را بردار', en: 'Take Kaveh’s sword' },
        desc: { fa: 'تیغه‌اش هنوز بوی خونِ مقدس می‌دهد.', en: 'Its blade still smells of holy blood.' },
      },
      {
        id: 'confront_order',
        objective: { type: 'kill', enemy: 'acolyte', count: 2 },
        title: { fa: 'با شوالیه‌های محفل روبه‌رو شو', en: 'Face the knights of the Order' },
        desc: { fa: 'برادرانِ کاوه در کمینِ زیارتگاه‌اند و نیم‌حقیقتشان را با شمشیر می‌گویند.', en: 'Kaveh’s brothers wait in ambush at the shrine, and speak their half-truth with swords.' },
      },
      {
        id: 'keep_oath',
        objective: { type: 'boss', boss: 'frost-guardian' },
        title: { fa: 'سوگند را نزد دروازه نگه دار', en: 'Keep the oath at the Gate' },
        desc: { fa: 'وقتی دروازه باز شد، برگرد و پشت سرت را نگاه نکن.', en: 'When the Gate opens, turn back and do not look behind you.' },
      },
    ],
    reward: {
      souls: 600,
      item: 'oathblade',
      text: { fa: '۶۰۰ روح و تیغهٔ سوگند؛ شمشیرِ کاوه، وفادارتر از صاحبش.', en: '600 souls and the Oathblade; Kaveh’s sword, more faithful than its master.' },
    },
  },
  {
    id: 'childs_doll',
    giver: 'forsaken_child',
    region: 'ashen',
    title: { fa: 'عروسکِ نیلوفر', en: 'Niloofar’s Doll' },
    desc: {
      fa: 'مادرِ نیلوفر برای آوردنِ عروسک رفت و برنگشت. به خانهٔ سوخته برو و عروسک را بیاور؛ یا حقیقتش را.',
      en: 'Niloofar’s mother went to fetch her doll and never returned. Go to the burned house and bring back the doll, or the truth.',
    },
    stages: [
      {
        id: 'burned_house',
        objective: { type: 'reach', region: 'ashen', x: 3000 },
        title: { fa: 'به خانهٔ تهِ کوچهٔ سوخته برو', en: 'Reach the house at the end of the burned alley' },
        desc: { fa: 'در، نیمه‌باز است و از توی خانه صدای لالایی می‌آید.', en: 'The door stands half open, and a lullaby drifts from inside.' },
      },
      {
        id: 'the_mother',
        objective: { type: 'kill', enemy: 'shade', count: 1 },
        title: { fa: 'با سایهٔ مادر روبه‌رو شو', en: 'Face the mother’s shadow' },
        desc: {
          fa: 'سایه هنوز عروسک را در آغوش دارد و بلد نیست رهایش کند. بجنگ، یا اسمِ نیلوفر را بگو.',
          en: 'The shadow still cradles the doll and does not know how to let go. Fight it, or speak Niloofar’s name.',
        },
      },
      {
        id: 'return_doll',
        objective: { type: 'talk', npc: 'forsaken_child' },
        title: { fa: 'عروسک را به نیلوفر برگردان', en: 'Return the doll to Niloofar' },
        desc: { fa: 'و تصمیم بگیر حقیقتِ مادرش را می‌گویی یا دروغِ مهربانانه‌اش را.', en: 'And decide whether to tell her the truth about her mother, or her kind lie.' },
      },
    ],
    reward: {
      souls: 250,
      item: 'cloth_doll',
      text: { fa: '۲۵۰ روح و عروسکِ پارچه‌ای؛ در تاریکی، کمتر تنها می‌مانی.', en: '250 souls and the cloth doll; in the dark, you are less alone.' },
    },
  },
  {
    id: 'bishops_confession',
    giver: 'bishop_ghost',
    region: 'cathedral',
    title: { fa: 'اعترافِ اسقف', en: 'The Bishop’s Confession' },
    desc: {
      fa: 'روحِ اسقفِ بی‌گور اعترافش را به تو سپرده است. آن را به شهر برسان، یا برای همیشه پنهانش کن.',
      en: 'The unburied bishop’s ghost has entrusted you with his confession. Carry it to the city, or bury it forever.',
    },
    stages: [
      {
        id: 'hear_confession',
        objective: { type: 'talk', npc: 'bishop_ghost' },
        title: { fa: 'اعترافِ اسقف را بشنو', en: 'Hear the bishop’s confession' },
        desc: { fa: 'حقیقتِ دروازه و بهای بستنش، از زبانِ کسی که بستش.', en: 'The truth of the Gate and the price of shutting it, from the man who shut it.' },
      },
      {
        id: 'carry_to_city',
        objective: { type: 'reach', region: 'ashen', x: 520 },
        title: { fa: 'اعتراف را به شهرِ خاکستر برسان', en: 'Carry the confession to the Ashen City' },
        desc: { fa: 'محفلِ نور نمی‌خواهد شهر بداند؛ راه، پر از شوالیه‌های خاموش است.', en: 'The Order does not want the city to know; the road is full of silent knights.' },
      },
      {
        id: 'read_or_burn',
        objective: { type: 'choice', decision: 'bishops_confession_choice' },
        title: { fa: 'اعتراف را در میدان بخوان یا بسوزان', en: 'Read the confession in the square, or burn it' },
        desc: {
          fa: 'خواندنش شهر را بیدار می‌کند و محفل را دشمن؛ سوزاندنش اسقف را برای همیشه بی‌گور می‌گذارد.',
          en: 'Reading it wakes the city and makes an enemy of the Order; burning it leaves the bishop unburied forever.',
        },
      },
    ],
    reward: {
      souls: 700,
      item: 'bishops_seal',
      text: { fa: '۷۰۰ روح و مُهرِ اسقف؛ درهای زیارتگاه به رویت باز می‌ماند.', en: '700 souls and the Bishop’s Seal; the shrine doors stay open to you.' },
    },
    outcomes: [
      { id: 'read_aloud', morality: 10, faction: { light: -12, forsaken: 14 }, trust: 20,
        reward: { souls: 700, item: 'bishops_seal' },
        title: { fa: 'اعتراف را در میدان بخوان', en: 'Read it in the square' },
        desc: { fa: 'شهر حقیقت دروازه را می‌شنود. محفل نور دشمنت می‌شود، مردم نه.',
          en: 'The city hears the truth of the Gate. The Order becomes your enemy; the people do not.' },
        consequence: { fa: 'مردم خاکستر پشتت می‌ایستند.',
          en: 'The ash-folk stand behind you.' } },
      { id: 'burn_confession', morality: -10, faction: { light: 12 }, trust: -20,
        reward: { souls: 1100, item: 'soul_shard', itemCount: 2 },
        title: { fa: 'اعتراف را بسوزان', en: 'Burn the confession' },
        desc: { fa: 'محفل نور بهای سکوتت را می‌پردازد. اسقف برای همیشه بی‌گور می‌ماند.',
          en: 'The Order pays for your silence. The bishop stays unburied forever.' },
        consequence: { fa: 'روح بسیار و رضایت محفل؛ روح اسقف نفرینت می‌کند.',
          en: 'Rich payment and the Order’s favour; the bishop’s ghost curses you.' } },
    ],
  },
  {
    id: 'bell_of_dawn', giver: 'pilgrim', region: 'cathedral',
    title: { fa: 'زنگ سپیده‌دم', en: 'Bell of Dawn' },
    desc: { fa: 'زائر می‌گوید اگر زنگ کلیسا یک بار دیگر به صدا درآید، مرده‌های ناو آرام می‌گیرند. شوالیه‌های محفل نمی‌گذارند.',
      en: 'The pilgrim says if the cathedral bell tolls once more, the nave dead will rest. The Order knights will not allow it.' },
    stages: [
      { id: 'to_bell', objective: { type: 'reach', region: 'cathedral', x: 2950 },
        title: { fa: 'به برج زنگ برو', en: 'Reach the bell tower' },
        desc: { fa: 'زنگ بالای ناو است؛ طنابش هنوز گرم است.', en: 'The bell hangs over the nave; its rope is still warm.' } },
      { id: 'silence_knights', objective: { type: 'kill', enemy: 'acolyte', count: 2 },
        title: { fa: 'نگهبانان زنگ را عقب بران', en: 'Drive off the bell wardens' },
        desc: { fa: 'دو شوالیهٔ محفل راه طناب را بسته‌اند.', en: 'Two Order knights bar the rope.' } },
      { id: 'ring_and_tell', objective: { type: 'talk', npc: 'pilgrim' },
        title: { fa: 'زنگ را بزن و به زائر بگو', en: 'Toll the bell and tell the pilgrim' },
        desc: { fa: 'یک ضربه. نه بیشتر؛ مرده‌ها خواب سبکی دارند.', en: 'One toll. No more; the dead sleep lightly.' } },
    ],
    reward: { souls: 550, item: 'cleansing_salt', itemCount: 2,
      text: { fa: '۵۵۰ روح و نمک تطهیر؛ ناو برای یک شب آرام است.', en: '550 souls and cleansing salt; the nave rests for one night.' } },
  },
  {
    id: 'ember_watch', giver: 'blacksmith', region: 'ashen',
    title: { fa: 'نگهبانی اخگر', en: 'Ember Watch' },
    desc: { fa: 'اخگرهای زنده از کوره فرار کرده‌اند و راه زیارتگاه آخر را بسته‌اند. بهرام مهر یخبندانش را به نگهبانش می‌دهد.',
      en: 'Living embers escaped the forge and block the last shrine road. Bahram gives his Frost Seal to whoever clears it.' },
    stages: [
      { id: 'to_shrine_road', objective: { type: 'reach', region: 'ashen', x: 4660 },
        title: { fa: 'به راه زیارتگاه آخر برو', en: 'Reach the last shrine road' },
        desc: { fa: 'هوا آنجا بوی آهن داغ می‌دهد.', en: 'The air there smells of hot iron.' } },
      { id: 'quench_embers', objective: { type: 'kill', enemy: 'ember', count: 2 },
        title: { fa: 'دو اخگر زنده را خاموش کن', en: 'Quench two living embers' },
        desc: { fa: 'با سرما بزن؛ آتش به آتش جواب نمی‌دهد.', en: 'Strike with frost; fire does not answer fire.' } },
      { id: 'light_shrine', objective: { type: 'shrine', region: 'ashen' },
        title: { fa: 'زیارتگاه را روشن کن', en: 'Light the shrine' },
        desc: { fa: 'شعلهٔ کوچک، راه را نگه می‌دارد.', en: 'A small flame holds the road.' } },
    ],
    reward: { souls: 600, relic: 'frost_seal',
      text: { fa: '۶۰۰ روح و مهر یخبندان بهرام.', en: "600 souls and Bahram's Frost Seal." } },
  },
  // ---- v7.1 secret quests: hidden in the journal until discovered ----
  // discover: condition id evaluated by quests.discoverSecretQuests().
  {
    id: 'nameless_grave', secret: true, discover: 'secrets_5',
    giver: 'pilgrim', region: 'cathedral',
    title: { fa: 'گورِ بی‌نام', en: 'The Nameless Grave' },
    desc: { fa: 'زائر می‌گوید در کلیسا گوری هست که اسمش را از سنگ تراشیده‌اند. هر رازی که پیدا کردی، یک حرف از اسم برمی‌گردد.',
      en: 'The pilgrim speaks of a grave in the cathedral whose name was chiselled off. Every secret you find restores one letter.' },
    stages: [
      { id: 'find_grave', objective: { type: 'reach', region: 'cathedral', x: 2860 },
        title: { fa: 'گور بی‌نام را پیدا کن', en: 'Find the nameless grave' },
        desc: { fa: 'کنار زیارتگاه دوم کلیسا، سنگی بدون اسم.', en: 'Beside the cathedral’s second shrine, a stone without a name.' } },
      { id: 'light_candles', objective: { type: 'shrine', region: 'cathedral' },
        title: { fa: 'برای گور شمع روشن کن', en: 'Light candles for the grave' },
        desc: { fa: 'دعا کن، حتی اگر نمی‌دانی برای چه کسی.', en: 'Pray, even if you do not know for whom.' } },
      { id: 'tell_pilgrim', objective: { type: 'talk', npc: 'pilgrim' },
        title: { fa: 'اسم را به زائر بگو', en: 'Tell the pilgrim the name' },
        desc: { fa: 'اسم روی سنگ برگشته است. خواندنش با توست.', en: 'The name has returned to the stone. Reading it is yours to do.' } },
    ],
    reward: { souls: 500, item: 'pilgrim_lantern',
      text: { fa: '۵۰۰ روح و چراغ زائر؛ اسم‌ها نمی‌میرند، فقط پنهان می‌شوند.', en: '500 souls and the Pilgrim Lantern; names do not die, they only hide.' } },
    outcomes: [
      { id: 'speak_name', morality: 10, faction: { light: 8 }, trust: 20,
        reward: { souls: 500, item: 'pilgrim_lantern' },
        title: { fa: 'اسم را بلند بگو', en: 'Speak the name aloud' },
        desc: { fa: 'قدیس بی‌نام، دوباره اسم دارد.', en: 'The nameless saint has a name again.' },
        consequence: { fa: 'زائر گریه می‌کند و می‌خندد.', en: 'The pilgrim weeps, and laughs.' } },
      { id: 'keep_name', morality: -8, faction: { abyss: 8 }, trust: -10,
        reward: { souls: 900, item: 'nameless_saint_soul' },
        title: { fa: 'اسم را برای خودت نگه دار', en: 'Keep the name for yourself' },
        desc: { fa: 'روح قدیس بی‌نام، در دست توست. اسمش هم.',
          en: 'The nameless saint’s soul is in your hand. So is his name.' },
        consequence: { fa: 'روح قدیس، اما زائر دیگر نگاهت نمی‌کند.',
          en: 'A saint’s soul, but the pilgrim will not look at you again.' } },
    ],
  },
  {
    id: 'mirror_debt', secret: true, discover: 'devil_form',
    giver: 'bishop_ghost', region: 'abyss',
    title: { fa: 'بدهیِ آینه', en: 'The Mirror Debt' },
    desc: { fa: 'در مغاک، خودت را می‌بینی که جلوتر از تو راه می‌رود. آینه بدهی‌اش را می‌خواهد: یک خاطره.',
      en: 'In the Abyss you see yourself walking ahead of you. The mirror wants its debt: one memory.' },
    stages: [
      { id: 'meet_mirror', objective: { type: 'reach', region: 'abyss', x: 460 },
        title: { fa: 'با خودت در آینه روبه‌رو شو', en: 'Face yourself in the mirror' },
        desc: { fa: 'او شاخ دارد. تو هنوز نه… یا داری؟', en: 'He has horns. You do not… or do you?' } },
      { id: 'pay_memory', objective: { type: 'kill', enemy: 'shade', count: 2 },
        title: { fa: 'سایه‌های خاطره را بکش', en: 'Kill the memory-shades' },
        desc: { fa: 'هر سایه، یک خاطره است که آینه نگه داشته.', en: 'Each shade is a memory the mirror kept.' } },
      { id: 'settle', objective: { type: 'talk', npc: 'bishop_ghost' },
        title: { fa: 'بدهی را با روح اسقف تسویه کن', en: 'Settle the debt with the bishop’s ghost' },
        desc: { fa: 'او هم آینه‌اش را دیده است.', en: 'He has seen his mirror too.' } },
    ],
    reward: { souls: 800, item: 'soul_shard',
      text: { fa: '۸۰۰ روح؛ آینه ساکت می‌شود، فعلاً.', en: '800 souls; the mirror falls silent, for now.' } },
    outcomes: [
      { id: 'shatter_mirror', morality: 6, faction: { abyss: -10 }, trust: 10,
        reward: { souls: 800, relic: 'echo_bell' },
        title: { fa: 'آینه را بشکن', en: 'Shatter the mirror' },
        desc: { fa: 'هزار تکه، هزار تو. هیچ‌کدامشان راه نمی‌روند.',
          en: 'A thousand shards, a thousand yous. None of them walk.' },
        consequence: { fa: 'زنگ پژواک مال توست.', en: 'The Echo Bell is yours.' } },
      { id: 'pay_with_name', morality: -12, faction: { abyss: 14 }, trust: -10,
        reward: { souls: 1300, relic: 'blood_pact' },
        title: { fa: 'با اسمت پرداخت کن', en: 'Pay with your name' },
        desc: { fa: 'آینه اسمت را می‌گیرد و پیمان خون را پس می‌دهد.',
          en: 'The mirror takes your name and returns a blood pact.' },
        consequence: { fa: 'پیمان خون؛ دیگر کسی اسمت را صدا نمی‌زند.',
          en: 'The Blood Pact; no one calls your name anymore.' } },
    ],
  },
];

// ---------------------------------------------------------------- Decisions
// Moral decision definitions. Each choice carries the morality delta the game
// applies (the wounded-man values match MORALITY in morality.js), tags that
// endingFor() reads ('mercy'/'light' vs 'wrath'/'dark', plus 'balance'), and
// faction standing changes.
export const DECISIONS = [
  {
    id: 'wounded_man',
    title: { fa: 'زخمیِ روی برف', en: 'The Wounded Man in the Snow' },
    prompt: {
      fa: 'زخمی روی برف افتاده، دستش را به طرفت دراز می‌کند: «نه… خواهش می‌کنم. بچه‌هام منتظرن…»',
      en: 'A wounded man reaches toward you in the snow: "Please… my children are waiting…"',
    },
    region: 'frostfall',
    choices: [
      {
        id: 'spare_wounded',
        text: { fa: 'رحم کن', en: 'Spare him' },
        morality: 30,
        tags: ['mercy', 'light'],
        faction: { order_of_light: 1, abyss_court: -1 },
        effect: 'flag:wounded_spared',
      },
      {
        id: 'kill_wounded',
        text: { fa: 'تمامش کن', en: 'Finish him' },
        morality: -30,
        tags: ['wrath', 'dark'],
        faction: { order_of_light: -1, abyss_court: 1 },
        effect: 'flag:wounded_killed',
      },
    ],
  },
  {
    id: 'knights_fate',
    title: { fa: 'سرنوشتِ شوالیه', en: 'The Knight’s Fate' },
    prompt: {
      fa: 'کاوه، شوالیهٔ زخمی، میانِ برف افتاده است و برادرانش رهایش کرده‌اند. جانش در دستِ توست.',
      en: 'Kaveh, the wounded knight, lies in the snow, abandoned by his brothers. His life is in your hands.',
    },
    region: 'frostfall',
    choices: [
      {
        id: 'heal_knight',
        text: { fa: 'درمانش کن و سوگندش را بپذیر', en: 'Heal him and accept his oath' },
        morality: 15,
        tags: ['mercy', 'light'],
        faction: { order_of_light: 1, forsaken: 1 },
        effect: 'flag:knight_healed',
      },
      {
        id: 'kill_knight',
        text: { fa: 'دردش را تمام کن و شمشیرش را بردار', en: 'End his pain and take his sword' },
        morality: -15,
        tags: ['wrath', 'dark'],
        faction: { order_of_light: -2, abyss_court: 1 },
        effect: 'flag:knight_killed',
      },
      {
        id: 'leave_knight',
        text: { fa: 'رهایش کن تا برف تصمیم بگیرد', en: 'Leave him for the snow to decide' },
        morality: -5,
        tags: ['wrath'],
        faction: { forsaken: -1 },
        effect: 'flag:knight_left',
      },
    ],
  },
  {
    id: 'childs_fate',
    title: { fa: 'کودکِ رهاشده', en: 'The Forsaken Child' },
    prompt: {
      fa: 'نیلوفر در شهرِ سوخته تنها مانده و به صدای زنگ گوش می‌دهد. راهِ تو از کنارش می‌گذرد.',
      en: 'Niloofar is alone in the burned city, listening to the bell. Your road passes her by.',
    },
    region: 'ashen',
    choices: [
      {
        id: 'escort_child',
        text: { fa: 'دستش را بگیر و به زیارتگاه ببر', en: 'Take her hand and lead her to the shrine' },
        morality: 20,
        tags: ['mercy', 'light'],
        faction: { forsaken: 2, order_of_light: 1 },
        effect: 'flag:child_escorted',
      },
      {
        id: 'leave_child',
        text: { fa: 'بگذر؛ راهِ تو جای کودک نیست', en: 'Walk on; your road is no place for a child' },
        morality: -15,
        tags: ['dark'],
        faction: { forsaken: -2, abyss_court: 1 },
        effect: 'flag:child_left',
      },
    ],
  },
  {
    id: 'merchant_chest',
    title: { fa: 'صدای صندوق', en: 'The Voice in the Chest' },
    prompt: {
      fa: 'از توی صندوقِ آهنی صدایی نامت را صدا می‌زند و قدرت وعده می‌دهد. لیلا گفته بود بازش نکن.',
      en: 'A voice inside the iron chest calls your name and promises power. Layla told you not to open it.',
    },
    region: 'frostfall',
    choices: [
      {
        id: 'seal_chest',
        text: { fa: 'صندوق را مهر کن و برگردان', en: 'Seal the chest and return it' },
        morality: 10,
        tags: ['light'],
        faction: { forsaken: 1, abyss_court: -1 },
        effect: 'flag:chest_sealed',
      },
      {
        id: 'open_chest',
        text: { fa: 'بازش کن و به صدا گوش بده', en: 'Open it and listen to the voice' },
        morality: -20,
        tags: ['dark', 'wrath'],
        faction: { abyss_court: 2, order_of_light: -1 },
        effect: 'flag:chest_opened',
      },
    ],
  },
  {
    id: 'bishops_confession_choice',
    title: { fa: 'اعترافِ اسقف', en: 'The Bishop’s Confession' },
    prompt: {
      fa: 'اعترافِ اسقف در دستِ توست: حقیقتی که شهر را بیدار می‌کند و محفلِ نور را رسوا.',
      en: 'The bishop’s confession is in your hands: a truth that would wake the city and shame the Order of Light.',
    },
    region: 'ashen',
    choices: [
      {
        id: 'read_confession',
        text: { fa: 'در میدان برای شهر بخوان', en: 'Read it to the city in the square' },
        morality: 15,
        tags: ['light', 'mercy'],
        faction: { forsaken: 2, order_of_light: -2 },
        effect: 'flag:confession_read',
      },
      {
        id: 'burn_confession',
        text: { fa: 'بسوزانش؛ شهر به خواب نیاز دارد', en: 'Burn it; the city needs its sleep' },
        morality: -10,
        tags: ['dark'],
        faction: { order_of_light: 2, forsaken: -1 },
        effect: 'flag:confession_burned',
      },
    ],
  },
  {
    id: 'pilgrim_truth',
    title: { fa: 'ایمانِ پیرمرد', en: 'The Old Man’s Faith' },
    prompt: {
      fa: 'پیرمردِ زائر می‌پرسد در زیارتگاه چه دیدی. حقیقت این است که زیارتگاه خالی بود.',
      en: 'The old pilgrim asks what you saw in the shrine. The truth is that the shrine was empty.',
    },
    region: 'cathedral',
    choices: [
      {
        id: 'tell_pilgrim_truth',
        text: { fa: 'حقیقت را بگو، هرچند تلخ باشد', en: 'Tell him the truth, bitter as it is' },
        morality: 5,
        tags: ['light'],
        faction: { order_of_light: -1, forsaken: 1 },
        effect: 'flag:pilgrim_told_truth',
      },
      {
        id: 'lie_to_pilgrim',
        text: { fa: 'دروغِ مهربانانه بگو تا راهش را ادامه دهد', en: 'Tell a kind lie so he can keep walking' },
        morality: 5,
        tags: ['mercy'],
        faction: { order_of_light: 1 },
        effect: 'flag:pilgrim_told_lie',
      },
    ],
  },
  {
    id: 'last_gate',
    title: { fa: 'دروازهٔ آخر', en: 'The Last Gate' },
    prompt: {
      fa: 'دروازه باز است. نور از یک سو صدایت می‌زند، مغاک از سوی دیگر، و برف پشتِ سرت هنوز ردِّ پای آدم را دارد.',
      en: 'The Gate stands open. The Light calls from one side, the Abyss from the other, and the snow behind you still holds a man’s footprints.',
    },
    region: 'abyss',
    choices: [
      {
        id: 'open_heaven_gate',
        text: { fa: 'به سوی نور بگذر', en: 'Cross toward the Light' },
        morality: 25,
        tags: ['light', 'mercy'],
        faction: { order_of_light: 3, abyss_court: -3 },
        effect: 'flag:ending_ascension',
      },
      {
        id: 'take_abyss_throne',
        text: { fa: 'تختِ مغاک را بگیر', en: 'Take the throne of the Abyss' },
        morality: -25,
        tags: ['dark', 'wrath'],
        faction: { abyss_court: 3, order_of_light: -3 },
        effect: 'flag:ending_damnation',
      },
      {
        id: 'shatter_both_crowns',
        text: { fa: 'هر دو تاج را بشکن و دروازه را ببند', en: 'Shatter both crowns and shut the Gate' },
        morality: 0,
        tags: ['balance'],
        faction: { forsaken: 3, order_of_light: -1, abyss_court: -1 },
        effect: 'flag:ending_balance',
      },
      {
        id: 'walk_away',
        text: { fa: 'برگرد؛ هنوز آدمی', en: 'Turn back; you are still a man' },
        morality: 0,
        tags: ['mercy'],
        faction: { forsaken: 1 },
        effect: 'flag:ending_humanity',
      },
    ],
  },
];

// ---------------------------------------------------------------- Endings
export const ENDINGS = {
  ascension: {
    id: 'ascension',
    title: { fa: 'عروج', en: 'Ascension' },
    text: {
      fa: 'با قلبی روشن از دروازه گذشتی و برف، ردِّ پایت را با نور پر کرد. بال‌ها آمدند، اما سنگین‌تر از آن بودند که فکر می‌کردی؛ فرشته شدن یعنی دیگر حقِّ اشتباه نداری. شیطان سپید نامی بود که مردم بر تو گذاشتند؛ حالا آسمان نامِ دیگری برایت دارد.',
      en: 'You crossed the Gate with a bright heart, and the snow filled your footprints with light. The wings came, heavier than you imagined; to become an angel is to lose the right to err. White Devil was the name men gave you. Heaven has another name for you now.',
    },
  },
  damnation: {
    id: 'damnation',
    title: { fa: 'سقوط', en: 'Damnation' },
    text: {
      fa: 'با شاخ و آتش از دروازه گذشتی و مغاک، تختش را به تو سپرد. شیطان سپید متولد شد و شهرِ خاکستر از دور، چراغ‌هایش را خاموش کرد. قدرت همه‌چیز را به تو داد، جز آن دستِ کوچکی که روزی در برف به طرفت دراز شده بود.',
      en: 'You crossed the Gate with horns and fire, and the Abyss yielded its throne. The White Devil was born, and far away the Ashen City put out its lights. Power gave you everything, except the small hand that once reached toward you in the snow.',
    },
  },
  humanity: {
    id: 'humanity',
    title: { fa: 'انسان ماندن', en: 'Humanity' },
    text: {
      fa: 'از دروازه برگشتی و برف، ردِّ پایت را مثل ردِّ پای هر آدمی پوشاند. نه شاخی کامل شد، نه هاله‌ای؛ فقط مردی ماند که هنوز می‌تواند انتخاب کند. شاید همین، سخت‌ترین پایان باشد: انسان ماندن، هر روز از نو.',
      en: 'You turned back from the Gate, and the snow covered your footprints as it covers any man’s. No horns grew full, no halo formed; only a man remained, still able to choose. Perhaps that is the hardest ending of all: staying human, every day anew.',
    },
  },
  balance: {
    id: 'balance',
    title: { fa: 'تعادل', en: 'Balance' },
    text: {
      fa: 'هر دو تاج را شکستی و دروازه را با دست‌های خودت بستی؛ نه نور سیر شد، نه مغاک. شیطان سپید نه فرشته شد نه شیطان؛ نگهبانِ آستانه شد، جایی میانِ رحم و خشم، تا هیچ‌کس دیگری مجبور نباشد انتخاب کند. برف آرام گرفت. برای اولین بار، سکوت، سکوت بود.',
      en: 'You shattered both crowns and shut the Gate with your own hands; neither the Light nor the Abyss was fed. The White Devil became neither angel nor devil, but keeper of the threshold, between mercy and wrath, so no one else would have to choose. The snow settled. For the first time, the silence was only silence.',
    },
  },
};

// ---------------------------------------------------------------- Codex
// CODEX.enemies / .regions / .lore: lists of { id, title:{fa,en}, text:{fa,en} }.
export const CODEX = {
  enemies: [
    {
      id: 'hollow_pilgrim',
      title: { fa: 'زائرِ تهی', en: 'Hollow Pilgrim' },
      text: {
        fa: 'زائرانی که به زیارتگاه رسیدند و چیزی آنجا پیدا نکردند؛ حالا در برف راه می‌روند و از هر چراغی می‌پرسند خدا کجاست. جواب را با شمشیر می‌گیرند.',
        en: 'Pilgrims who reached the shrine and found nothing there. Now they walk the snow asking every lantern where God is, and take their answer by the sword.',
      },
    },
    {
      id: 'ash_hound',
      title: { fa: 'تازیِ خاکستر', en: 'Ash Hound' },
      text: {
        fa: 'سگ‌های شهرِ سوخته که خاکستر، چشمشان را پر کرده و بوی خونِ مقدس را از دور می‌شنوند. گله‌ای حمله می‌کنند و از آتش نمی‌ترسند؛ آتش، خانه‌شان بوده است.',
        en: 'Hounds of the burned city, eyes full of ash, who scent holy blood from afar. They hunt in packs and fear no fire; fire was their home.',
      },
    },
    {
      id: 'forsaken_knight',
      title: { fa: 'شوالیهٔ رهاشده', en: 'Forsaken Knight' },
      text: {
        fa: 'شوالیه‌های محفلِ نور که سوگندشان را شکستند و محفل، نامشان را از دفتر پاک کرد. زرهشان هنوز می‌درخشد، اما از تویش صدای برف می‌آید.',
        en: 'Knights of the Order who broke their oath and had their names struck from its rolls. Their armor still shines, but snow sighs inside it.',
      },
    },
    {
      id: 'abyss_acolyte',
      title: { fa: 'مریدِ مغاک', en: 'Abyss Acolyte' },
      text: {
        fa: 'خدمتکارانِ دربارِ مغاک که به جای دعا، نامِ مردگان را زمزمه می‌کنند. هر نامی که کامل شود، سایه‌ای از برف بلند می‌شود.',
        en: 'Servants of the Abyss Court who whisper the names of the dead instead of prayers. Each name completed raises a shadow from the snow.',
      },
    },
    {
      id: 'gate_guardian',
      title: { fa: 'نگهبانِ دروازه', en: 'Gate Guardian' },
      text: {
        fa: 'نگهبان، نه فرشته است نه شیطان؛ پیمانی است که تن گرفته است. هر که به دروازه برسد باید از او بگذرد، و او از چشم‌هایت می‌خواند با چه قلبی آمده‌ای.',
        en: 'The Guardian is neither angel nor devil; it is a pact given flesh. All who reach the Gate must pass it, and it reads in your eyes the heart you came with.',
      },
    },
  ],
  regions: [
    {
      id: 'frostfall',
      title: { fa: 'گذرگاهِ برفی', en: 'The Snow Pass' },
      text: {
        fa: 'دره‌ای باریک میانِ کوه‌های سپید که تنها راهِ رسیدن به دروازه است. برفش ردِّ پا را می‌پوشاند و صدای زنگِ زیارتگاه در آن گم می‌شود.',
        en: 'A narrow valley between white mountains, the only road to the Gate. Its snow covers footprints, and the shrine bell loses its voice there.',
      },
    },
    {
      id: 'cathedral',
      title: { fa: 'زیارتگاهِ سپید', en: 'The White Shrine' },
      text: {
        fa: 'زیارتگاهی که زائران برایش از جان گذشتند و خدا در آن خانه نبود. با این همه، جان و فلاسک در کنارش برمی‌گردد؛ شاید عادتِ مکان، از ایمانِ آدم‌ها ماندگارتر است.',
        en: 'The shrine pilgrims died to reach, where God was not home. Yet soul and flask return beside it; perhaps a place’s habit outlives men’s faith.',
      },
    },
    {
      id: 'crimson',
      title: { fa: 'جنگلِ سرخ', en: 'The Crimson Forest' },
      text: {
        fa: 'جنگلی که ریشه‌هایش دروازه را از زیر نگه داشته‌اند و نامِ هر رهگذر را از پیش می‌داند. خارها نگهبان نیستند؛ شاهدند و شاهد، فراموش نمی‌کند.',
        en: 'A forest whose roots hold the Gate shut from below, and which knows every traveller’s name in advance. The thorns are not guards; they are witnesses, and a witness does not forget.',
      },
    },
    {
      id: 'ashen',
      title: { fa: 'شهرِ خاکستر', en: 'The Ashen City' },
      text: {
        fa: 'شهری که محفلِ نور برای بستنِ دروازه قربانی‌اش کرد و اسمش را نجات گذاشت. بازماندگانش، رهاشدگان‌اند؛ نه نور آن‌ها را می‌خواهد، نه مغاک.',
        en: 'The city the Order of Light sacrificed to shut the Gate, and called it salvation. Its survivors are the Forsaken; neither the Light nor the Abyss wants them.',
      },
    },
    {
      id: 'abyss',
      title: { fa: 'دروازهٔ مغاک', en: 'The Abyss Gate' },
      text: {
        fa: 'دروازه‌ای که نه به بهشت باز می‌شود نه به جهنم؛ به انتخاب باز می‌شود. هر که از آن بگذرد، دیگر آن آدمِ پیشین نیست.',
        en: 'A gate that opens neither to heaven nor to hell, but to choice. Whoever crosses it is no longer the person they were.',
      },
    },
  ],
  lore: [
    {
      id: 'white_devil',
      title: { fa: 'شیطان سپید', en: 'The White Devil' },
      text: {
        fa: 'نامی که مردمِ دره بر هر که به دروازه نزدیک شود می‌گذارند، پیش از آن‌که شاخ یا هاله‌اش کامل شود. شیطان سپید یک نفر نیست؛ سرنوشتی است که منتظرِ انتخابِ توست.',
        en: 'The name the valley folk give anyone who nears the Gate, before horns or halo are complete. The White Devil is not a person; it is a destiny waiting on your choice.',
      },
    },
    {
      id: 'holy_blood',
      title: { fa: 'خونِ مقدس', en: 'Holy Blood' },
      text: {
        fa: 'جرعه‌ای که زخم را می‌بندد و روح را سبک می‌کند. می‌گویند از رگِ اولین نگهبانِ دروازه گرفته شده است؛ کسی نمی‌پرسد او راضی بوده یا نه.',
        en: 'A draught that closes wounds and lightens the soul. It is said to come from the veins of the first Gate Guardian; no one asks whether he consented.',
      },
    },
    {
      id: 'horns_and_halo',
      title: { fa: 'شاخ و هاله', en: 'Horns and Halo' },
      text: {
        fa: 'بی‌رحمی شاخ می‌رویاند و رحم، هاله. بدن، پیش از آن‌که خودت بدانی، انتخاب‌هایت را لو می‌دهد.',
        en: 'Mercilessness grows horns; mercy, a halo. The body betrays your choices before you know them yourself.',
      },
    },
    {
      id: 'the_pact',
      title: { fa: 'پیمانِ بستنِ دروازه', en: 'The Pact of the Shut Gate' },
      text: {
        fa: 'محفلِ نور دروازه را بست و شهرِ خاکستر بهایش را پرداخت. اسقفِ اعظم اعترافش را با خودش به گور نبرد؛ گورش را هم پیدا نکرد.',
        en: 'The Order of Light shut the Gate and the Ashen City paid the price. The Archbishop did not take his confession to the grave; he never found his grave.',
      },
    },
    {
      id: 'souls',
      title: { fa: 'روح‌ها', en: 'Souls' },
      text: {
        fa: 'هر مرگی در دره روحی جا می‌گذارد و روح، پولِ این سرزمین است. سوداگران می‌خرند، آهنگرها آب می‌دهند و مغاک، حسابشان را نگه می‌دارد.',
        en: 'Every death in the valley leaves a soul behind, and souls are this land’s coin. Merchants buy them, smiths quench with them, and the Abyss keeps the ledger.',
      },
    },
    {
      id: 'five_kingdoms_pact',
      title: { fa: 'پیمانِ پنج پادشاهی', en: 'The Pact of the Five Kingdoms' },
      text: {
        fa: 'پنج سرزمین دروازه را بستند و هر کدام چیزی دادند: گذرگاه نگهبانش را، کلیسا اعترافش را، جنگل ریشه‌هایش را، شهرِ خاکستر خودش را و مغاک صبرش را. پیمان پیروزی نبود؛ تعویق بود و بهایش را کسانی پرداختند که رأی نداشتند.',
        en: 'Five lands shut the Gate and each gave something: the Pass its Guardian, the Cathedral its confession, the Forest its roots, the Ashen City itself, and the Abyss its patience. The pact was not a victory; it was a postponement, and its price was paid by those who had no vote.',
      },
    },
    {
      id: 'truth_vs_peace',
      title: { fa: 'حقیقت یا آرامش', en: 'Truth or Peace' },
      text: {
        fa: 'هر سرزمین میانِ دانستن و خوابیدن یکی را انتخاب کرد و اسمش را نجات گذاشت. دروازه از همین انتخاب تغذیه می‌کند: نور از رحمت، مغاک از خشم و هر دو از فراموشی.',
        en: 'Every land chose between knowing and sleeping, and called it salvation. The Gate feeds on that choice: the Light on mercy, the Abyss on wrath, and both on forgetting.',
      },
    },
  ],
};

// ---------------------------------------------------------------- Factions
export const FACTIONS = [
  {
    id: 'order_of_light',
    name: { fa: 'محفلِ نور', en: 'Order of Light' },
    motto: { fa: 'دروازه بسته می‌ماند، به هر قیمت.', en: 'The Gate stays shut, at any price.' },
    desc: {
      fa: 'شوالیه‌ها و اسقف‌هایی که دروازه را بستند و شهر را قربانی کردند. از رحمتت سیر می‌شوند و نیم‌حقیقتشان را با نماز و شمشیر نگه می‌دارند.',
      en: 'The knights and bishops who shut the Gate and sacrificed the city. They feed on your mercy and guard their half-truth with prayer and sword.',
    },
    lean: 1,
    color: '#e8d9a0',
  },
  {
    id: 'forsaken',
    name: { fa: 'رهاشدگان', en: 'The Forsaken' },
    motto: { fa: 'نه نور ما را خواست، نه مغاک؛ پس خودمان ماندیم.', en: 'Neither Light nor Abyss wanted us; so we remained ourselves.' },
    desc: {
      fa: 'بازماندگانِ شهرِ خاکستر: آهنگر، سوداگر و کودکانی که میانِ دو جهان جا مانده‌اند. وفاداری‌شان به آدم‌هاست، نه به تاج‌ها.',
      en: 'Survivors of the Ashen City: smith, merchant and children left between two worlds. Their loyalty is to people, not to crowns.',
    },
    lean: 0,
    color: '#9aa3ad',
  },
  {
    id: 'abyss_court',
    name: { fa: 'دربارِ مغاک', en: 'Abyss Court' },
    motto: { fa: 'هر خشمی، سکه‌ای است و ما خزانه‌داریم.', en: 'Every wrath is a coin, and we keep the treasury.' },
    desc: {
      fa: 'درباری در آن سوی دروازه که برای روحِ شیطان سپید قیمت گذاشته و از خشمت سیر می‌شود. وعده‌اش قدرت است و بهایش، همان دستی که روزی به طرفت دراز شد.',
      en: 'A court beyond the Gate that has named its price for the White Devil’s soul and feeds on your wrath. Its promise is power; its price is the hand that once reached toward you.',
    },
    lean: -1,
    color: '#7a1f2b',
  },
];

// ---------------------------------------------------------------- Ending logic
// endingFor(morality, decisions) -> 'ascension' | 'damnation' | 'humanity' | 'balance'
//
// morality: number on the -100..+100 axis (clamped; non-finite counts as 0).
//   It is the already-shifted total; decision deltas are NOT re-applied.
// decisions: what the player chose, in any of these shapes:
//   ['spare_wounded', 'open_chest']                 choice ids
//   [{ id:'wounded_man', choice:'spare_wounded' }]  decision + choice
//   { wounded_man:'spare_wounded', last_gate:'shatter_both_crowns' }
//   null / undefined / []                           nothing chosen yet
//
// Rules, in order:
//   1. An explicit last_gate choice decides the ending outright.
//   2. Balance: near the centre (|morality| <= 15) with a genuinely mixed
//      record — at least two mercy/light choices AND two wrath/dark ones —
//      or a 'balance'-tagged choice with |morality| <= 40.
//   3. Ascension above +25, damnation below -25 (morality.js thresholds).
//   4. Otherwise humanity: still a man, for now.
const CHOICE_INDEX = new Map();
for (const decision of DECISIONS) {
  for (const choice of decision.choices) CHOICE_INDEX.set(choice.id, choice);
}
const FINAL_ENDING = {
  open_heaven_gate: 'ascension',
  take_abyss_throne: 'damnation',
  shatter_both_crowns: 'balance',
  walk_away: 'humanity',
};

function chosenChoiceIds(decisions) {
  const ids = [];
  if (Array.isArray(decisions)) {
    for (const entry of decisions) {
      if (typeof entry === 'string') ids.push(entry);
      else if (entry && typeof entry === 'object') {
        const id = entry.choice ?? entry.choiceId ?? entry.id;
        if (typeof id === 'string') ids.push(id);
      }
    }
  } else if (decisions && typeof decisions === 'object') {
    for (const value of Object.values(decisions)) {
      if (typeof value === 'string') ids.push(value);
    }
  }
  return ids;
}

export function endingFor(morality, decisions) {
  const mor = Number.isFinite(morality)
    ? Math.max(-100, Math.min(100, morality))
    : 0;
  const chosen = chosenChoiceIds(decisions);

  for (const id of chosen) {
    if (FINAL_ENDING[id]) return FINAL_ENDING[id];
  }

  let light = 0;
  let dark = 0;
  let balanceTagged = false;
  for (const id of chosen) {
    const choice = CHOICE_INDEX.get(id);
    if (!choice) continue;
    if (choice.tags.includes('mercy') || choice.tags.includes('light')) light += 1;
    if (choice.tags.includes('wrath') || choice.tags.includes('dark')) dark += 1;
    if (choice.tags.includes('balance')) balanceTagged = true;
  }
  if (Math.abs(mor) <= 15 && light >= 2 && dark >= 2) return 'balance';
  if (balanceTagged && Math.abs(mor) <= 40) return 'balance';

  if (mor > 25) return 'ascension';
  if (mor < -25) return 'damnation';
  return 'humanity';
}

// ------------------------------------------------------- codex discovery
// Audit3 #17: codex entries start LOCKED and unlock by discovery.
// progress.codex holds discovered entry ids. Journal UI must render
// visibleCodex(progress) (locked entries show as ???), never raw CODEX.
export const CODEX_CATEGORIES = ['enemies', 'regions', 'lore'];
export function codexEntries() {
  return CODEX_CATEGORIES.flatMap(cat =>
    (CODEX[cat] || []).map(e => ({ ...e, category: cat })));
}
export const CODEX_BY_ID = Object.fromEntries(
  codexEntries().map(e => [e.id, e]));
export const isCodexDiscovered = (progress, id) =>
  !!progress?.codex?.includes(id);
export function discoverCodex(progress, id) {
  if (!progress || !CODEX_BY_ID[id]) return false;
  progress.codex = progress.codex || [];
  if (progress.codex.includes(id)) return false;
  progress.codex.push(id);
  return true;
}
export function visibleCodex(progress) {
  return codexEntries().map(e => {
    const found = isCodexDiscovered(progress, e.id);
    return found ? { ...e, discovered: true }
      : { id: e.id, category: e.category, discovered: false,
          title: { fa: '؟؟؟', en: '???' },
          text: { fa: 'هنوز کشف نشده است.', en: 'Not yet discovered.' } };
  });
}
export const codexCompletion = progress => {
  const all = codexEntries();
  const found = all.filter(e => isCodexDiscovered(progress, e.id)).length;
  return { found, total: all.length, pct: all.length ? found / all.length : 0 };
};
// What unlocks what. Enemy archetype / boss / region -> codex entry.
export const CODEX_UNLOCKS = {
  enemy: { husk: 'hollow_pilgrim', cult: 'abyss_acolyte',
    cultist: 'abyss_acolyte', acolyte: 'abyss_acolyte', wraith: 'hollow_pilgrim',
    shade: 'abyss_acolyte', thorn: 'ash_hound', ember: 'forsaken_knight',
    brute: 'forsaken_knight' },
  boss: { 'frost-guardian': 'gate_guardian', 'pale-bishop': 'the_pact',
    'ashen-warden': 'ashen', 'abyss-sovereign': 'abyss' },
  region: { frostfall: 'frostfall', cathedral: 'cathedral',
    crimson: 'crimson', ashen: 'ashen', abyss: 'abyss' },
  lore: { firstKill: 'souls', moralityForm: 'horns_and_halo',
    flask: 'holy_blood', ending: 'white_devil',
    pact: 'five_kingdoms_pact', truth: 'truth_vs_peace' },
};
export function discoverCodexFor(progress, kind, key) {
  const id = CODEX_UNLOCKS[kind]?.[key];
  return id ? discoverCodex(progress, id) : false;
}

// ------------------------------------------------- v7.1 NPC reactions
// Returning NPCs: the same narrative id placed in later regions (region
// placement ids map via registry REGION_NPC_MAP). talkNpc shows the
// appearance line + morality variant + memory of the player's choices
// before the normal dialogue tree, so people remember you.
export const NPC_APPEARANCES = {
  pilgrim: [
    { region: 'frostfall', place: 'pilgrim',
      line: { fa: 'زائر، چراغش را با دو دست گرفته تا باد خاموشش نکند.',
        en: 'The pilgrim holds his lantern with both hands against the wind.' } },
    { region: 'cathedral', place: 'bell-ringer',
      line: { fa: 'همان زائر است؛ حالا زنگ کلیسا را می‌زند و هنوز چراغش روشن است.',
        en: 'The same pilgrim; now he rings the cathedral bell, lantern still lit.' } },
    { region: 'abyss', place: 'nameless-pilgrim',
      line: { fa: 'زائر تا مغاک آمده است. چراغش دیگر اسم ندارد، اما نور دارد.',
        en: 'The pilgrim has reached the Abyss. His lantern has no name now, but it has light.' } },
  ],
  wounded_knight: [
    { region: 'frostfall', place: 'wounded-knight',
      line: { fa: 'کاوه، شوالیهٔ زخمی، به شمشیرش تکیه داده است.',
        en: 'Kaveh, the wounded knight, leans on his sword.' } },
    { region: 'ashen', place: 'deserter',
      line: { fa: 'کاوه است؛ از محفل گریخته و در شهر خاکستر پنهان شده. تو را می‌شناسد.',
        en: 'It is Kaveh; fled from the Order, hiding in the Ashen City. He knows you.' } },
  ],
  merchant: [
    { region: 'frostfall', place: 'herbalist',
      line: { fa: 'لیلا، سوداگر خاکستر، بساطش را روی برف پهن کرده است.',
        en: 'Layla, the Ash Merchant, has spread her wares on the snow.' } },
    { region: 'crimson', place: 'herbalist',
      line: { fa: 'لیلا تا جنگل سرخ آمده؛ می‌گوید مشتری خوب را هر جا پیدا می‌کند.',
        en: 'Layla has come as far as the Crimson Forest; a good customer, she says, is worth following.' } },
  ],
  forsaken_child: [
    { region: 'crimson', place: 'thorn-witch',
      line: { fa: 'نیلوفر است؛ بزرگ‌تر از وقتی که دیدیش، و خارهای جنگل از او نمی‌ترسند.',
        en: 'It is Niloofar; older than when you saw her, and the forest thorns do not fear her.' } },
    { region: 'ashen', place: 'forsaken_child',
      line: { fa: 'نیلوفر کنار خانهٔ سوخته ایستاده است.',
        en: 'Niloofar stands beside the burned house.' } },
  ],
  bishop_ghost: [
    { region: 'cathedral', place: 'confessor',
      line: { fa: 'روح اسقف، هنوز منتظر اعتراف است.',
        en: 'The bishop’s ghost still waits to confess.' } },
    { region: 'abyss', place: 'mirror-self',
      line: { fa: 'روح اسقف در آینهٔ مغاک است؛ این بار تو اعتراف می‌کنی.',
        en: 'The bishop’s ghost is in the Abyss mirror; this time, you confess.' } },
  ],
  blacksmith: [
    { region: 'ashen', place: 'smith',
      line: { fa: 'بهرام کنار کوره‌اش ایستاده است.',
        en: 'Bahram stands beside his forge.' } },
  ],
};
// Dialogue greeting variants by morality path (angel / human / devil).
export const NPC_MORALITY_LINES = {
  blacksmith: {
    angel: { fa: '«هاله‌ات کوره‌ام را روشن‌تر می‌کند، پسر. شمشیرت را بده، برایت مثل آینه‌اش می‌کنم.»',
      en: '“Your halo brightens my forge, lad. Give me the blade; I will make it a mirror.”' },
    human: { fa: '«هنوز خودتی. خوب است؛ آهن، آدمِ بلاتکلیف را دوست دارد.»',
      en: '“Still yourself. Good; iron likes a man who has not decided.”' },
    devil: { fa: '«شاخ‌هایت سایه‌شان را روی کوره‌ام انداخته‌اند. کار می‌کنم، اما پولم را جلو می‌گیرم.»',
      en: '“Your horns cast their shadow on my forge. I will work, but I take payment first.”' },
  },
  merchant: {
    angel: { fa: '«فرشته‌ها هم خرید می‌کنند؟ برای تو، قیمتِ دوستانه.»',
      en: '“Angels shop too? For you, a friendly price.”' },
    human: { fa: '«هنوز انسانی. اسم‌ها ارزان‌اند، جان‌ها گران؛ یادت هست؟»',
      en: '“Still human. Names are cheap, lives are dear; remember?”' },
    devil: { fa: '«شیطان سپید… واقعاً شدی. جنسِ خاص دارم، اگر روحت را می‌دهی.»',
      en: '“White Devil… you really became it. I have special stock, if you pay in souls.”' },
  },
  pilgrim: {
    angel: { fa: '«نورت راه را نشان می‌دهد. چراغم دیگر لازم نیست… اما نگهش می‌دارم.»',
      en: '“Your light shows the road. My lantern is not needed anymore… but I will keep it.”' },
    human: { fa: '«هنوز با ما راه می‌روی، نه جلوتر، نه عقب‌تر.»',
      en: '“You still walk with us, not ahead, not behind.”' },
    devil: { fa: '«ازت می‌ترسم، اما چراغم را خاموش نمی‌کنم. شاید راه برگشت را پیدا کنی.»',
      en: '“I fear you, but I will not douse my lantern. Perhaps you will find the way back.”' },
  },
  wounded_knight: {
    angel: { fa: '«سوگندم را نگه داشتی و پاک ماندی. کاوه به تو افتخار می‌کند.»',
      en: '“You kept my oath and stayed clean. Kaveh is proud of you.”' },
    human: { fa: '«سوگند، سنگین است؛ می‌دانم. هنوز انسانی، همین کافی است.»',
      en: '“The oath is heavy; I know. You are still human, and that is enough.”' },
    devil: { fa: '«شمشیرم را به شیطان سپردم؟ … شاید همین لازم بود.»',
      en: '“Did I leave my sword to a devil? …Perhaps that is what it took.”' },
  },
  forsaken_child: {
    angel: { fa: '«تو بوی نور می‌دهی. مادرم هم همین بو را می‌داد.»',
      en: '“You smell of light. My mother smelled like that too.”' },
    human: { fa: '«تو هنوز تویی. عروسکم را یادت هست؟»',
      en: '“You are still you. Do you remember my doll?”' },
    devil: { fa: '«شاخ داری… مثل سایهٔ مادرم. نزدیک نیا.»',
      en: '“You have horns… like my mother’s shadow. Do not come closer.”' },
  },
  bishop_ghost: {
    angel: { fa: '«هاله‌ات اعترافم را سبک‌تر می‌کند. ممنونم، فرزند.»',
      en: '“Your halo makes my confession lighter. Thank you, child.”' },
    human: { fa: '«انسان ماندن، سخت‌ترین اعتراف است. تو هنوز می‌توانی.»',
      en: '“Staying human is the hardest confession. You still can.”' },
    devil: { fa: '«تو هم مثل من شدی؛ دروازه را بستی و خودت پشتش ماندی.»',
      en: '“You became like me; you shut the Gate and stayed behind it yourself.”' },
  },
};
// Memory lines: shown when the player made that choice / quest outcome.
// Key: decision choice id OR quest outcome id.
export const NPC_MEMORY_LINES = {
  blacksmith: {
    forge_relit: { fa: '«کوره‌ام به لطف تو می‌سوزد. هر وقت خواستی، شمشیرت اینجاست.»',
      en: '“My forge burns thanks to you. Your blade is welcome here anytime.”' },
    keep_coal: { fa: '«زغال سیاه را یادم نرفته. پول جلو، حرف بعد.»',
      en: '“I have not forgotten the black coal. Coin first, talk after.”' },
    curse_forge: { fa: '«کوره‌ام شب‌ها حرف می‌زند. تقصیر توست؛ و راستش، قشنگ است.»',
      en: '“My forge talks at night. Your fault; and honestly, it is beautiful.”' },
  },
  merchant: {
    return_sealed: { fa: '«صندوق را باز نکردی. آدمِ نادری هستی؛ جنس نایاب برای توست.»',
      en: '“You never opened the chest. A rare soul; the rare stock is for you.”' },
    open_and_share: { fa: '«سهمت را برداشتی و سهم صدا را هم. معامله با تو، ریسک است.»',
      en: '“You took your share, and the voice’s share too. Dealing with you is a risk.”' },
    burn_chest: { fa: '«محموله‌ام را سوزاندی. هنوز بدهکاری، شیطان سپید.»',
      en: '“You burned my shipment. You still owe me, White Devil.”' },
    open_chest: { fa: '«صدای صندوق را شنیدی، نه؟ هنوز توی گوشت است.»',
      en: '“You heard the chest’s voice, didn’t you? It is still in your ear.”' },
    seal_chest: { fa: '«مهرش کردی. شجاعتِ نشنیدن را همه ندارند.»',
      en: '“You sealed it. Not everyone has the courage not to listen.”' },
  },
  pilgrim: {
    escort_child: { fa: '«بچه را رساندی. چراغ‌ها یادشان می‌ماند.»',
      en: '“You escorted the child. Lanterns remember.”' },
    speak_name: { fa: '«اسمش را گفتی. حالا گور، گور نیست؛ خانه است.»',
      en: '“You spoke his name. The grave is not a grave now; it is a home.”' },
    keep_name: { fa: '«اسم را نگه داشتی. چراغم پیش تو کم‌نور می‌شود.»',
      en: '“You kept the name. My lantern dims near you.”' },
  },
  wounded_knight: {
    spare_wounded: { fa: '«زخمی روی برف را بخشیدی. آن روز فهمیدم سوگندم را به چه کسی بسپارم.»',
      en: '“You spared the wounded man in the snow. That day I knew whom to leave my oath with.”' },
    kill_wounded: { fa: '«زخمی را کشتی. هنوز هم شمشیرم پیش توست… مراقبش باش.»',
      en: '“You killed the wounded man. My sword is still with you… take care of it.”' },
    heal_knight: { fa: '«زخمم را بستی. بدهی‌ام را با وفاداری می‌دهم.»',
      en: '“You bound my wound. I repay the debt with loyalty.”' },
  },
  forsaken_child: {
    escort_child: { fa: '«من را رساندی. عروسکم هنوز بوی دود می‌دهد، اما می‌خندد.»',
      en: '“You brought me through. My doll still smells of smoke, but it smiles.”' },
    leave_child: { fa: '«من را گذاشتی و رفتی. خارها بزرگم کردند.»',
      en: '“You left me and went. The thorns raised me.”' },
  },
  bishop_ghost: {
    read_aloud: { fa: '«اعترافم را خواندی. حالا می‌توانم بخوابم… تقریباً.»',
      en: '“You read my confession aloud. Now I can sleep… almost.”' },
    burn_confession: { fa: '«اعترافم را سوزاندی. بی‌گور ماندم، و تو را نفرین می‌کنم، آرام.»',
      en: '“You burned my confession. I remain unburied, and I curse you, quietly.”' },
    absolve: { fa: '«مرا بخشیدی. هیچ‌کس تا حالا این کار را نکرده بود.»',
      en: '“You absolved me. No one had ever done that.”' },
  },
};
export const moralityPathOf = mor =>
  (mor > 25 ? 'angel' : mor < -25 ? 'devil' : 'human');
// Pure greeting builder for talkNpc: appearance (returning NPC) +
// morality variant + at most one memory line (most recent match wins).
// ctx: { region, morality, decisions:[{choice}|string], outcomes:{questId:outcomeId} }
export function npcGreeting(npcId, ctx = {}) {
  const apps = NPC_APPEARANCES[npcId] || [];
  const appearance = apps.find(a => a.region === ctx.region) || apps[0] || null;
  const path = moralityPathOf(ctx.morality || 0);
  const moralityLine = NPC_MORALITY_LINES[npcId]?.[path] || null;
  const keys = [
    ...Object.values(ctx.outcomes || {}),
    ...(ctx.decisions || []).map(d => (typeof d === 'string' ? d : d?.choice)),
  ].filter(Boolean);
  let memoryLine = null, memoryKey = null;
  for (const k of keys) {
    const line = NPC_MEMORY_LINES[npcId]?.[k];
    if (line) { memoryLine = line; memoryKey = k; }
  }
  return { appearance, path, moralityLine, memoryLine, memoryKey,
    returning: apps.length > 1 && !!appearance &&
      apps.indexOf(appearance) > 0 };
}

// ------------------------------------------------- decision points (v8.3)
// World interactables for every DECISIONS entry (audit9 #41/#42/#53):
// loop.js prompts at these spots, menu.openDecision applies the choice
// via morality.applyDecisionChoice + questEvent({type:'choice'}).
// wounded_man keeps its bespoke snow prompt (menu choice panel);
// last_gate is offered at the Abyss exit once the Sovereign is dead and
// its choice routes through endingFor() in showEnding.
export const DECISION_POINTS = [
  { id: 'merchant-chest', decision: 'merchant_chest', region: 'frostfall',
    x: 1500, label: { fa: 'E — صندوق آهنی', en: 'E — The iron chest' },
    rewards: { open_chest: { souls: 350 },
      seal_chest: { item: 'cleansing_salt' } } },
  { id: 'knights-fate', decision: 'knights_fate', region: 'frostfall',
    x: 4240, label: { fa: 'E — سرنوشت کاوه', en: "E — Kaveh's fate" },
    rewards: { heal_knight: { item: 'holy_blood_flask' } } },
  { id: 'pilgrim-truth', decision: 'pilgrim_truth', region: 'cathedral',
    x: 2950, label: { fa: 'E — پرسش زائر', en: "E — The pilgrim's question" },
    rewards: {} },
  { id: 'confession-square', decision: 'bishops_confession_choice',
    region: 'ashen', x: 520,
    label: { fa: 'E — میدان شهر خاکستر', en: 'E — The Ashen square' },
    rewards: { read_confession: { souls: 200 },
      burn_confession: { souls: 500 } } },
  { id: 'childs-fate', decision: 'childs_fate', region: 'ashen', x: 3000,
    label: { fa: 'E — نیلوفر', en: 'E — Niloofar' },
    rewards: { escort_child: { item: 'cloth_doll' } } },
  { id: 'last-gate', decision: 'last_gate', region: 'abyss', x: 5780,
    needsBossDead: 'abyss-sovereign',
    label: { fa: 'E — دروازهٔ آخر', en: 'E — The Last Gate' },
    rewards: {} },
];
export const decisionPointFor = (region, x, progress) =>
  DECISION_POINTS.find(pt => pt.region === region &&
    Math.abs(x - pt.x) < 64 &&
    !progress?.decisions?.some(d => d.id === pt.decision) &&
    (!pt.needsBossDead ||
      progress?.bossesDead?.includes(pt.needsBossDead))) || null;

// Post-quest dialogue (audit9 #68): a node with `cond` replaces the
// start node once its condition holds, so NPCs stop asking for help
// they already received. cond: {questClaimed} | {decision} |
// {moralityMin} | {moralityMax}.
export function dialogueCondMet(cond, progress, morality = 0) {
  if (!cond) return true;
  if (cond.questClaimed &&
      progress?.questState?.[cond.questClaimed]?.status !== 'claimed')
    return false;
  if (cond.decision &&
      !progress?.decisions?.some(d => d.id === cond.decision))
    return false;
  if (cond.moralityMin !== undefined && morality < cond.moralityMin)
    return false;
  if (cond.moralityMax !== undefined && morality > cond.moralityMax)
    return false;
  return true;
}
const POST_QUEST_NODES = {
  blacksmith: ['cold_iron',
    'کوره می‌سوزد و شهر نفس می‌کشد. هر وقت تیغه‌ات کند شد، بیا؛ برای تو نصف قیمت.',
    'The forge burns and the city breathes. When your edge dulls, come; half price for you.'],
  merchant: ['price_of_ash',
    'صندوق برگشت و هنوز مشتری منی. جنس نایاب را فقط به تو نشان می‌دهم، شیطان سپید.',
    'The chest came back and you are still my customer. The rare stock is for your eyes only, White Devil.'],
  pilgrim: ['pilgrims_road',
    'زائران رسیدند و چراغشان هنوز روشن است. راه تو هم روشن بماند.',
    'The pilgrims arrived and their lantern still burns. May your road stay lit too.'],
  wounded_knight: ['knights_oath',
    'سوگندم را نگه داشتی. حالا هر جا بروی، شمشیرم پشتت است.',
    'You kept my oath. Wherever you go now, my sword is at your back.'],
  forsaken_child: ['childs_doll',
    'عروسکم را آوردی. مادرم هنوز در خوابم لالایی می‌خواند، اما دیگر نمی‌ترسم.',
    'You brought my doll. Mother still sings in my dreams, but I am not afraid anymore.'],
  bishop_ghost: ['bishops_confession',
    'اعترافم گفته شد و شهر شنید. حالا سبک‌ترم؛ تو هم سبک‌تر شو.',
    'My confession was spoken and the city heard. I am lighter now; may you be too.'],
};
for (const [npcId, [quest, fa, en]] of Object.entries(POST_QUEST_NODES)) {
  const npc = NPCS.find(n => n.id === npcId);
  if (npc && !npc.dialogue.some(d => d.id === 'after'))
    npc.dialogue.push({ id: 'after', cond: { questClaimed: quest },
      text: { fa, en },
      choices: [{ text: { fa: 'خداحافظ.', en: 'Farewell.' }, next: null }] });
}

// ------------------------------------------------- v9 story bible (data)
// Consolidates existing canon (NPC dialogue, decisions, codex, factions,
// region intros) into one authored source: docs/STORY-BIBLE.md is the
// prose twin of this block. No new mechanics: loop.js surfaces
// BOSS_DIALOGUE at wake/phase/death, FROSTFALL_BEATS order the slice,
// and codex unlocks above carry the pact/truth entries.
export const CENTRAL_QUESTION = {
  question: { fa: 'حقیقت را بگو و آرامش را بشکن، یا آرامش را نگه دار و با نیم‌حقیقت زندگی کن؟',
    en: 'Tell the truth and break the peace, or keep the peace and live inside a half-truth?' },
  truth: { fa: 'حقیقت شهر را بیدار می‌کند و محفل را رسوا؛ بیداری درد دارد، اما انتخاب را به آدم‌ها برمی‌گرداند.',
    en: 'Truth wakes the city and shames the Order; waking hurts, but it returns the choice to people.' },
  peace: { fa: 'آرامش دروازه را بسته نگه می‌دارد؛ خواب امن است، اما بهایش را همیشه کسی دیگر می‌پردازد.',
    en: 'Peace keeps the Gate shut; sleep is safe, but someone else always pays for it.' },
};
// The five lands of the pact = the five regions. Each gave one thing
// to shut the Gate and keeps one lie to live with it.
export const FIVE_KINGDOMS = [
  { id: 'frostfall', region: 'frostfall',
    name: { fa: 'نگهبانانِ گذرگاهِ یخبندان', en: 'Wardens of Frostfall Pass' },
    gave: { fa: 'نگهبان دروازه و خونِ مقدسِ اولین نگهبان', en: 'The Gate Guardian, and the first Guardian’s holy blood' },
    lie: { fa: '«نگهبان از ما محافظت می‌کند.»', en: '“The Guardian protects us.”' },
    truth: { fa: 'نگهبان از پیمان محافظت می‌کند، نه از آدم‌ها؛ هر که قلبش را نخواند، از او نمی‌گذرد.',
      en: 'The Guardian protects the pact, not people; none pass whose heart it cannot read.' } },
  { id: 'cathedral', region: 'cathedral',
    name: { fa: 'محفلِ نورِ کلیسای توخالی', en: 'Order of Light of the Hollow Cathedral' },
    gave: { fa: 'اعترافِ اسقف و نامِ شهرِ قربانی‌شده', en: 'The bishop’s confession, and the sacrificed city’s name' },
    lie: { fa: '«دروازه بسته می‌ماند، به هر قیمت؛ اسمش نجات است.»', en: '“The Gate stays shut, at any price; it is called salvation.”' },
    truth: { fa: 'زیارتگاه خالی بود و محفل می‌دانست؛ نیم‌حقیقت را با نماز و شمشیر نگه داشت.',
      en: 'The shrine was empty and the Order knew; it guarded the half-truth with prayer and sword.' } },
  { id: 'crimson', region: 'crimson',
    name: { fa: 'دربارِ خارِ جنگلِ سرخ', en: 'Thorn Court of the Crimson Forest' },
    gave: { fa: 'ریشه‌هایی که دروازه را از زیر نگه می‌دارند', en: 'Roots that hold the Gate shut from below' },
    lie: { fa: '«جنگل بی‌طرف است.»', en: '“The forest is neutral.”' },
    truth: { fa: 'جنگل شاهد پیمان بود و نام‌ها را نگه می‌دارد؛ شاهد بی‌طرف نیست، فقط صبور است.',
      en: 'The forest witnessed the pact and keeps the names; a witness is not neutral, only patient.' } },
  { id: 'ashen', region: 'ashen',
    name: { fa: 'شهرِ خاکستر', en: 'The Ashen City' },
    gave: { fa: 'خودش؛ خانه‌ها، کوره و کودکیِ نیلوفر', en: 'Itself: its homes, its forge, and Niloofar’s childhood' },
    lie: { fa: '«قربانی، انتخابِ شهر بود.»', en: '“The sacrifice was the city’s choice.”' },
    truth: { fa: 'شهر رأی نداشت. بازماندگانش رهاشدگان‌اند؛ نه نور آن‌ها را می‌خواهد، نه مغاک.',
      en: 'The city had no vote. Its survivors are the Forsaken; neither Light nor Abyss wants them.' } },
  { id: 'abyss', region: 'abyss',
    name: { fa: 'دربارِ مغاک', en: 'The Abyss Court' },
    gave: { fa: 'صبرش؛ و دفترِ حسابِ روح‌ها را نگه داشت', en: 'Its patience; and it kept the ledger of souls' },
    lie: { fa: '«ما فقط قیمت را می‌گوییم، انتخاب با توست.»', en: '“We only name the price; the choice is yours.”' },
    truth: { fa: 'مغاک از خشم سیر می‌شود و برای روحِ شیطان سپید از پیش قیمت گذاشته است.',
      en: 'The Abyss feeds on wrath and named its price for the White Devil’s soul long ago.' } },
];
export const REGION_TRUTHS = {
  frostfall: { truth: { fa: 'برف ردّ پا را می‌پوشاند، اما انتخاب را نه؛ اولین رحم یا اولین خشم همین‌جا شاخ یا هاله را شروع می‌کند.',
      en: 'Snow covers footprints, not choices; the first mercy or first wrath here starts the horns or the halo.' },
    hook: 'wounded_man' },
  cathedral: { truth: { fa: 'خدا خانه نبود؛ زنگ هنوز می‌زند چون آدم‌ها به صدایش نیاز دارند، نه چون کسی جواب می‌دهد.',
      en: 'God was not home; the bell still rings because people need its sound, not because anyone answers.' },
    hook: 'pilgrim_truth' },
  crimson: { truth: { fa: 'جنگل نامت را می‌داند، چون ریشه‌هایش زیر دروازه شاهد پیمان بوده‌اند.',
      en: 'The forest knows your name because its roots witnessed the pact beneath the Gate.' },
    hook: 'childs_doll' },
  ashen: { truth: { fa: 'شهر قربانی شد و اسمش را نجات گذاشتند؛ اعتراف اسقف این‌جا یا شهر را بیدار می‌کند یا دوباره می‌خواباند.',
      en: 'The city was sacrificed and called salvation; here the bishop’s confession either wakes it or puts it back to sleep.' },
    hook: 'bishops_confession_choice' },
  abyss: { truth: { fa: 'دروازه به بهشت یا جهنم باز نمی‌شود؛ به انتخاب باز می‌شود و هر دو تاج از انتخابت سیر می‌شوند.',
      en: 'The Gate opens neither to heaven nor hell; it opens to choice, and both crowns feed on yours.' },
    hook: 'last_gate' },
};
export const HERO = {
  name: { fa: 'شیطان سپید (نامی که مردم بر او گذاشتند)', en: 'The White Devil (a name men gave him)' },
  motive: { fa: 'به دروازه می‌رود چون هر دو طرف روحش را از پیش فروخته‌اند؛ می‌خواهد انتخاب، مالِ خودش باشد و نامش را پس بگیرد.',
    en: 'He walks to the Gate because both sides have already sold his soul; he wants the choice to be his own, and his name back.' },
  wound: { fa: 'بدنش انتخاب‌هایش را لو می‌دهد: بی‌رحمی شاخ می‌رویاند و رحم هاله، پیش از آن‌که خودش بداند.',
    en: 'His body betrays his choices: mercilessness grows horns, mercy a halo, before he knows them himself.' },
  fear: { fa: 'این‌که در پایان، دیگر آدم نباشد و کسی نماند که دستش را در برف به طرفش دراز کند.',
    en: 'That at the end he will no longer be a man, and no one will be left to reach a hand toward him in the snow.' },
};
export const CHARACTERS = {
  knight: { npcId: 'wounded_knight',
    name: { fa: 'کاوه، شوالیهٔ زخمی', en: 'Kaveh, the Wounded Knight' },
    want: { fa: 'سوگندش را به کسی بسپارد که قیمت را بپرسد، نه فقط بپردازد.',
      en: 'To leave his oath with someone who asks the price, not only pays it.' },
    truth: { fa: 'برادرانِ خودش زخمی‌اش کردند؛ نیم‌حقیقت از دروغ خطرناک‌تر است، چون می‌شود رویش نماز خواند.',
      en: 'His own brothers wounded him; a half-truth is more dangerous than a lie, because you can pray upon it.' } },
  priest: { npcId: 'bishop_ghost',
    name: { fa: 'یونس، اسقفِ بی‌گور', en: 'Yunes, the Unburied Bishop' },
    want: { fa: 'اعترافش به شهر برسد تا گورش را پیدا کند و بخوابد.',
      en: 'For his confession to reach the city, so he can find his grave and sleep.' },
    truth: { fa: 'دروازه را بست و اسمش را نجات گذاشت؛ بخششش مرده است، اعترافش نه.',
      en: 'He shut the Gate and called it salvation; his absolution is dead, his confession is not.' } },
  blacksmith: { npcId: 'blacksmith',
    name: { fa: 'بهرام، آهنگرِ سوخته', en: 'Bahram, the Ashen Smith' },
    want: { fa: 'کوره‌اش گرم بماند؛ وفاداری‌اش به آدم‌هاست، نه به تاج‌ها.',
      en: 'For his forge to stay warm; his loyalty is to people, not to crowns.' },
    truth: { fa: 'وقتی جایی برای رفتن نداشت، اسمش را گذاشت وفاداری. شمشیرِ پاک، صاحبِ پاک نمی‌سازد.',
      en: 'When he had nowhere to go, he called it loyalty. A clean sword does not make a clean man.' } },
  child: { npcId: 'forsaken_child',
    name: { fa: 'نیلوفر، کودکِ رهاشده', en: 'Niloofar, the Forsaken Child' },
    want: { fa: 'عروسکش و دستی که در تاریکی رهایش نکند.',
      en: 'Her doll, and a hand that does not let go in the dark.' },
    truth: { fa: 'بهایش را او پرداخت، بی‌آن‌که رأی داشته باشد؛ سایهٔ مادرش هنوز در نمی‌زند.',
      en: 'She paid the price without ever having a vote; her mother’s shadow still does not knock.' } },
  companion: { npcId: 'pilgrim',
    name: { fa: 'پیرمردِ زائر، همراهِ چراغ', en: 'The Old Pilgrim, companion of the lantern' },
    want: { fa: 'ایمانی را که جایی جا گذاشته پیدا کند؛ تا آن روز، راه خودش مقصد است.',
      en: 'To find the faith he left somewhere; until then, the road itself is the destination.' },
    truth: { fa: 'به زیارتگاه رسید و خدا خانه نبود؛ با این همه چراغش را خاموش نمی‌کند.',
      en: 'He reached the shrine and God was not home; even so, he will not douse his lantern.' } },
  merchant: { npcId: 'merchant',
    name: { fa: 'لیلا، سوداگرِ خاکستر', en: 'Layla, the Ash Merchant' },
    want: { fa: 'واسطه بماند و زنده بماند؛ اسم‌ها ارزان‌اند، جان‌ها گران.',
      en: 'To stay a broker and stay alive; names are cheap, lives are dear.' },
    truth: { fa: 'هر دو طرف برای روحت قیمت و دعا دارند؛ او فقط خاکستر می‌خرد و خاکستر می‌فروشد.',
      en: 'Both sides have a price and a prayer for your soul; she only buys ash and sells ash.' } },
};
export const BOSS_MOTIVES = {
  'frost-guardian': {
    want: { fa: 'پیمان را نگه دارد و قلبِ هر رهگذر را بخواند.', en: 'To keep the pact and read every traveller’s heart.' },
    fear: { fa: 'رهگذری که نه شاخ داشته باشد نه هاله؛ پیمان برای او قانونی ندارد.',
      en: 'A traveller with neither horns nor halo; the pact has no law for him.' },
    truth: { fa: 'نه فرشته است نه شیطان؛ پیمانی است که تن گرفته و خونش فلاسک‌ها را پر می‌کند.',
      en: 'Neither angel nor devil; a pact given flesh, whose blood fills the flasks.' } },
  'pale-bishop': {
    want: { fa: 'زنگ را زنده نگه دارد تا شهر نپرسد چرا زیارتگاه خالی بود.',
      en: 'To keep the bell alive so the city never asks why the shrine was empty.' },
    fear: { fa: 'سکوتِ زنگ و اعترافی که در میدان خوانده شود.',
      en: 'The bell’s silence, and a confession read aloud in the square.' },
    truth: { fa: 'صدای زنگِ بی‌مؤمن است؛ ایمانش را با صدا جایگزین کرد.',
      en: 'The voice of the faithless bell; he replaced faith with sound.' } },
  'ashen-warden': {
    want: { fa: 'کوره را سیر نگه دارد تا شهرِ سوخته دوباره نخوابد و بیدار نشود.',
      en: 'To keep the forge fed, so the burned city neither sleeps nor wakes again.' },
    fear: { fa: 'کوره‌ای خاموش و شهری که اسمِ قربانی‌اش را به یاد بیاورد.',
      en: 'A cold forge, and a city that remembers the name of its sacrifice.' },
    truth: { fa: 'آتشِ کوره‌ای است که خاموش نشد؛ نگهبان شهر نیست، نگهبان فراموشی است.',
      en: 'The flame of the undying forge; not the city’s keeper, but forgetting’s.' } },
  'abyss-sovereign': {
    want: { fa: 'تخت را به شیطان سپید بسپارد و دفترِ روح‌ها را ببندد.',
      en: 'To yield the throne to the White Devil and close the ledger of souls.' },
    fear: { fa: 'انتخابی که نه نور را سیر کند نه مغاک را: انسان ماندن.',
      en: 'A choice that feeds neither Light nor Abyss: staying human.' },
    truth: { fa: 'تاجِ زیرِ همهٔ پایان‌ها؛ از خشم سیر می‌شود و صبرش بهای پیمان بود.',
      en: 'The crown beneath every ending; it feeds on wrath, and its patience was the pact’s price.' } },
};
// Boss dialogue: pre (wake, story card), mid (phase 2+, toast),
// post (death, toast). Frostfall is fully written; the rest are hooks
// in the same voice for their region slices.
export const BOSS_DIALOGUE = {
  'frost-guardian': {
    pre: [
      { fa: 'نگهبان دروازه: «بایست. برف ردّ پایت را پوشانده، اما قلبت را نه.»',
        en: 'Gate Guardian: “Stand. The snow has covered your footprints, but not your heart.”' },
      { fa: '«پنج سرزمین مرا ساختند تا نپرسند. تو چرا می‌پرسی، شیطان سپید؟»',
        en: '“Five lands made me so they would not have to ask. Why do you ask, White Devil?”' },
      { fa: '«اگر شاخ می‌خواهی، بزن. اگر هاله می‌خواهی، بزن. اگر انسان ماندن می‌خواهی… ثابت کن.»',
        en: '“If you want horns, strike. If you want a halo, strike. If you want to stay a man… prove it.”' },
    ],
    mid: [
      { fa: 'نگهبان دروازه: «زره‌ام ترک خورد. پیمان هم همین‌طور ترک می‌خورد: از جایی که قیمت را پرسیدند.»',
        en: 'Gate Guardian: “My armor cracks. So does the pact: at the place where someone asked the price.”' },
      { fa: '«هنوز نه شاخی، نه هاله‌ای. برای تو در پیمان قانونی نیست. همین مرا می‌ترساند.»',
        en: '“Still no horns, no halo. The pact has no law for you. That is what frightens me.”' },
    ],
    post: [
      { fa: 'نگهبان دروازه افتاد: «مهر را بگیر. دروازه‌های مهرشده با آن باز می‌شوند؛ دروازهٔ آخر نه.»',
        en: 'The Gate Guardian falls: “Take the seal. Sealed gates open with it; the Last Gate does not.”' },
      { fa: '«به کاوه بگو… قیمت را پرسیدن، گناه نبود.»',
        en: '“Tell Kaveh… asking the price was not the sin.”' },
      { fa: 'باد راه کلیسا را نشان داد. زنگ‌ها از دور صدا می‌زنند.',
        en: 'The wind showed the road to the cathedral. Bells are ringing, far away.' },
    ],
  },
  'pale-bishop': {
    pre: [{ fa: 'اسقف سپید: «زانو بزن. زنگ برای تو می‌زند، حتی اگر خدا خانه نباشد.»',
      en: 'The Pale Bishop: “Kneel. The bell rings for you, even if God is not home.”' }],
    mid: [{ fa: 'اسقف سپید: «صدا را نشنوی، سؤال را می‌شنوی. برای همین زنگ را زنده نگه داشتم.»',
      en: 'The Pale Bishop: “If you do not hear the sound, you will hear the question. That is why I kept the bell alive.”' }],
    post: [{ fa: 'اسقف سپید افتاد و گام سایه در دست توست؛ سکوت، از زنگ بلندتر است.',
      en: 'The Pale Bishop falls and Shadow Dash is yours; the silence is louder than the bell.' }],
  },
  'ashen-warden': {
    pre: [{ fa: 'نگهبان خاکستر: «کوره گرسنه است و شهر، خواب. بیدارش نکن.»',
      en: 'Ashen Warden: “The forge is hungry and the city asleep. Do not wake it.”' }],
    mid: [{ fa: 'نگهبان خاکستر: «آتش، اسم‌ها را می‌سوزاند. برای همین شهر هنوز آرام است.»',
      en: 'Ashen Warden: “Fire burns names. That is why the city is still at peace.”' }],
    post: [{ fa: 'نگهبان دژ در آتش خودش سوخت. زیر دژ، تاریکیِ بی‌انتها دهان باز کرد.',
      en: 'The Warden burned in his own fire. Beneath the fortress, endless dark opened its mouth.' }],
  },
  'abyss-sovereign': {
    pre: [{ fa: 'فرمانروای مغاک: «قیمتت را از پیش نوشته‌ام، شیطان سپید. فقط امضا کن.»',
      en: 'Abyss Sovereign: “I wrote your price long ago, White Devil. Only sign.”' }],
    mid: [{ fa: 'فرمانروای مغاک: «از خشمت سیر شدم و از رحمتت هم. انسان ماندنت را نمی‌فهمم.»',
      en: 'Abyss Sovereign: “I fed on your wrath, and on your mercy too. Your staying human, I do not understand.”' }],
    post: [{ fa: 'فرمانروا افتاد. حالا فقط تو مانده‌ای و آنچه انتخاب کردی.',
      en: 'The Sovereign falls. Now only you remain, and what you chose.' }],
  },
};
export const bossDialogueFor = (bossId, phase) =>
  BOSS_DIALOGUE[bossId]?.[phase] || [];
// Frostfall vertical slice beats, in play order, each tied to the
// decision/quest/boss that already implements it.
export const FROSTFALL_BEATS = [
  { id: 'arrival', title: { fa: 'ورود به گذرگاه', en: 'Arrival at the Pass' },
    text: { fa: 'برف، ردّ پاهای پیش از تو را پوشانده است. فقط زیارتگاه‌ها هنوز بیدارند.',
      en: 'Snow has covered every footprint before yours. Only the shrines are still awake.' } },
  { id: 'wounded', decision: 'wounded_man',
    title: { fa: 'زخمیِ روی برف', en: 'The Wounded Man in the Snow' },
    text: { fa: 'اولین انتخاب: رحم شاخ را عقب می‌اندازد و خشم هاله را؛ بدن، انتخاب را لو می‌دهد.',
      en: 'The first choice: mercy delays the horns, wrath the halo; the body betrays the choice.' } },
  { id: 'chest', decision: 'merchant_chest', quest: 'price_of_ash',
    title: { fa: 'صدای صندوق', en: 'The Voice in the Chest' },
    text: { fa: 'لیلا هشدار داد بازش نکنی. صدا نامت را می‌داند و قدرت وعده می‌دهد.',
      en: 'Layla warned you not to open it. The voice knows your name and promises power.' } },
  { id: 'pilgrims', quest: 'pilgrims_road',
    title: { fa: 'چراغِ زائران', en: 'The Pilgrims’ Lantern' },
    text: { fa: 'پیرمرد راه را نشان می‌دهد و چراغش را خاموش نمی‌کند؛ همراهی، همین است.',
      en: 'The old man shows the road and will not douse his lantern; that is companionship.' } },
  { id: 'knight', decision: 'knights_fate', quest: 'knights_oath',
    title: { fa: 'سرنوشتِ کاوه', en: "Kaveh's Fate" },
    text: { fa: 'شوالیه‌ای که قیمت را پرسید و برادرانش جوابش را با زخم دادند. سوگندش حالا با توست.',
      en: 'The knight who asked the price and whose brothers answered with a wound. His oath is yours now.' } },
  { id: 'guardian', boss: 'frost-guardian',
    title: { fa: 'نگهبان دروازه', en: 'The Gate Guardian' },
    text: { fa: 'پیمانِ پنج سرزمین تن گرفته است و قلبت را می‌خواند. مهر، جایزهٔ گذشتن است.',
      en: 'The pact of five lands, given flesh, reads your heart. The seal is the prize for passing.' } },
  { id: 'gate', title: { fa: 'راه کلیسا', en: 'The Cathedral Road' },
    text: { fa: 'نگهبان افتاد و باد، راه کلیسا را نشان داد. زنگ‌ها از دور صدا می‌زنند.',
      en: 'The Guardian fell and the wind showed the cathedral road. Bells ring, far away.' } },
];
// Distinct closing scene + epilogue per ending (ENDINGS holds the
// main text; these are the playable-image hooks for the ending card).
export const ENDING_SCENES = {
  ascension: { scene: { fa: 'برف، ردّ پایت را با نور پر می‌کند و چراغ پیرمرد برای اولین بار لازم نیست.',
      en: 'Snow fills your footprints with light, and the pilgrim’s lantern is, for once, not needed.' },
    epilogue: { fa: 'فرشته شدن یعنی دیگر حقِّ اشتباه نداری؛ شهر هنوز خواب است، اما امن.',
      en: 'To become an angel is to lose the right to err; the city still sleeps, but safe.' } },
  damnation: { scene: { fa: 'شهر خاکستر از دور چراغ‌هایش را خاموش می‌کند و دفتر روح‌ها بسته می‌شود.',
      en: 'Far away the Ashen City puts out its lights, and the ledger of souls closes.' },
    epilogue: { fa: 'قدرت همه‌چیز را داد، جز دستی که در برف به طرفت دراز شده بود.',
      en: 'Power gave everything, except the hand that once reached toward you in the snow.' } },
  humanity: { scene: { fa: 'برف، ردّ پایت را مثل ردّ پای هر آدمی می‌پوشاند و چراغی در گذرگاه روشن می‌ماند.',
      en: 'Snow covers your footprints as it covers any man’s, and a lantern stays lit in the pass.' },
    epilogue: { fa: 'انسان ماندن، هر روز از نو؛ سخت‌ترین پایان، و تنها پایانِ مالِ خودت.',
      en: 'Staying human, every day anew; the hardest ending, and the only one that is yours.' } },
  balance: { scene: { fa: 'هر دو تاج می‌شکنند و سکوت، برای اولین بار، فقط سکوت است.',
      en: 'Both crowns shatter and the silence, for the first time, is only silence.' },
    epilogue: { fa: 'نگهبان آستانه شدی تا هیچ‌کس دیگری مجبور نباشد انتخاب کند.',
      en: 'You became keeper of the threshold, so no one else would have to choose.' } },
};
