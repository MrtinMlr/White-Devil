import { G } from './state.js';
import { $ } from './utils.js';
// FA/EN strings + language application.
export const I18N={
fa:{subtitle:'شیطان سپید',tag:'انسانی که آرام‌آرام شیطان می‌شود… یا فرشته. انتخاب با توست.',
 continue:'ادامه',newGame:'بازی جدید',settings:'تنظیمات',extras:'افزونه‌ها',boss:'نگهبان دروازه',
 keys:'حرکت ←→ / A D • پرش Space • حمله J • غلت K • دفاع L • درمان Q • تعامل E • مهارت G • حالت T • گام سایه V • توقف Esc • تمام‌صفحه F',
 footR:'هر انتخاب، یک سرنوشت',music:'موسیقی',sfx:'صدای بازی',shake:'لرزش صفحه',parts:'برف، مه و ذرات',
 touch:'دکمه‌های لمسی',qual:'کیفیت نور',lang:'زبان',full:'تمام‌صفحه',enter:'ورود',back:'بازگشت',
 low:'کم',mid:'متوسط',high:'زیاد',auto:'خودکار',always:'همیشه',off:'خاموش',light:'سبک',
 paused:'توقف',resume:'ادامه',quit:'منوی اصلی',wounded:'زخمی',
 rotateT:'گوشی را افقی کنید',rotateP:'شیطان سپید برای بازی افقی ساخته شده است. دکمه زیر بازی را تمام‌صفحه و افقی می‌کند.',
 rotateBtn:'تمام‌صفحه و افقی کن',rotateSkip:'همین‌طور ادامه می‌دهم',
 extrasTxt:'پنج منطقه، چهار باس، سه مسیر اخلاقی و چهار پایان. هر انتخاب، یک سرنوشت.',
 choiceTxt:'زخمی روی برف افتاده، دستش را به طرفت دراز می‌کند: «نه… خواهش می‌کنم. بچه‌هام منتظرن…»',
 spare:'رحم کن',kill:'تمامش کن',
 died:'مردی',diedSub:'تاریکی تو را پس می‌دهد… از آخرین زیارتگاه برگرد.',respawn:'برخاستن',
 endT:'پایان',again:'بازی دوباره',shrine:'زیارتگاه — جان و فلاسک برگشت',
 spared:'رحم کردی… او زنده می‌ماند و نور درونت بیشتر شد',killed:'بی‌رحمی… شاخ‌ها جوانه زدند و برف سرخ شد',
 bossWake:'نگهبان دروازه بیدار شد',gate:'دروازه باز شد — از آن بگذر',
 hint:'با شمشیر راهت را باز کن',healed:'جرعه‌ای از خون مقدس',firstBlood:'اولین خون… روح گرفتی',
 endAngel:'تو با قلبی روشن از دروازه گذشتی. بال‌ها در راه‌اند…',
 endDevil:'تو با شاخ و آتش از دروازه گذشتی. شیطان سپید متولد شد…',
 endMid:'تو هنوز انسانی… اما تا کی؟',approach:'E : نزدیک شو',noFlask:'فلاسک خالی است',parry:'دفع حمله!',
 btnSize:'اندازه دکمه‌های لمسی',btnOp:'شفافیت دکمه‌های لمسی',
 stagger:'دشمن گیج شد!',perfectDodge:'جاخالی کامل!',counter:'ضدحمله!',
 mapT:'نقشه جهان',bagT:'کیف و تجهیزات',skillsT:'مهارت‌ها',journalT:'ژورنال و مأموریت‌ها',savesT:'ذخیره‌ها',shrineT:'زیارتگاه',reduced:'کاهش حرکت',contrast:'کنتراست بالا',textSize:'اندازه متن',diff:'سختی',easy:'آسان',normal:'معمولی',hard:'سخت',remap:'تغییر کلید حمله',ngPlus:'بازی تازه+ (NG+)',loading:'در حال آماده‌سازی…',continue2:'ادامه ▾'},
en:{subtitle:'SHEYTAN-E SEPID',tag:'A man slowly becoming a devil… or an angel. The choice is yours.',
 continue:'Continue',newGame:'New Game',settings:'Settings',extras:'Extras',boss:'GATE GUARDIAN',
 keys:'Move ←→ / A D • Jump Space • Attack J • Roll K • Block L • Heal Q • Interact E • Skill G • Stance T • Shadow Dash V • Pause Esc • Fullscreen F',
 footR:'EVERY CHOICE, A DESTINY',music:'Music',sfx:'Sound FX',shake:'Screen shake',parts:'Snow, fog & particles',
 touch:'Touch buttons',qual:'Light quality',lang:'Language',full:'Fullscreen',enter:'Enter',back:'Back',
 low:'Low',mid:'Medium',high:'High',auto:'Auto',always:'Always',off:'Off',light:'Light',
 paused:'Paused',resume:'Resume',quit:'Main Menu',wounded:'Wounded man',
 rotateT:'Rotate your phone',rotateP:'White Devil is built for landscape. The button below goes fullscreen and locks landscape.',
 rotateBtn:'Fullscreen + landscape',rotateSkip:'Continue anyway',
 extrasTxt:'Five regions, four bosses, three moral paths, four endings. Every choice, a destiny.',
 choiceTxt:'A wounded man reaches toward you in the snow: "Please… my children are waiting…"',
 spare:'Spare him',kill:'Finish him',
 died:'YOU DIED',diedSub:'The dark gives you back… return from the last shrine.',respawn:'Rise Again',
 endT:'THE END',again:'Play Again',shrine:'Shrine — soul and flasks restored',
 spared:'You showed mercy… he lives, and the light grows',killed:'Merciless… horns sprout, the snow turns red',
 bossWake:'THE GATE GUARDIAN AWAKENS',gate:'The gate is open — pass through',
 hint:'Carve your way through',healed:'A draught of holy blood',firstBlood:'First blood… souls taken',
 endAngel:'You crossed with a bright heart. Wings are coming…',
 endDevil:'You crossed with horns and fire. The White Devil is born…',
 endMid:'Still human… but for how long?',approach:'E : approach',noFlask:'Flask is empty',parry:'Parried!',
 btnSize:'Touch button size',btnOp:'Touch button opacity',
 stagger:'Staggered!',perfectDodge:'Perfect dodge!',counter:'Counter!',
 mapT:'World Map',bagT:'Bag & Equipment',skillsT:'Skills',journalT:'Journal & Quests',savesT:'Save Slots',shrineT:'Shrine',reduced:'Reduced motion',contrast:'High contrast',textSize:'Text size',diff:'Difficulty',easy:'Easy',normal:'Normal',hard:'Hard',remap:'Remap attack key',ngPlus:'New Game+ (NG+)',loading:'Preparing…',continue2:'Continue ▾'}};
export function applyLang(){document.documentElement.lang=G.lang;
 document.documentElement.dir=G.lang==='fa'?'rtl':'ltr';
 document.querySelectorAll('[data-i]').forEach(e=>{const k=e.dataset.i;
   if(I18N[G.lang][k]!=null)e.textContent=I18N[G.lang][k]});
 $('langBtn').textContent=G.lang==='fa'?'English':'فارسی';
 $('sLang').value=G.lang}
