// Branded Paskol client agreements / price quotes (A4, two pages each), one per plan.
//   node scripts/campaign/quotes.mjs <out-dir>
import { readFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const OUT = process.argv[2] ?? 'scripts/campaign/out-quotes';
mkdirSync(OUT, { recursive: true });
const b64 = (p) => readFileSync(p).toString('base64');
const uri = (p, t) => `data:${t};base64,${b64(p)}`;
const ff = (fam, file, w) => `@font-face{font-family:${fam};font-weight:${w};src:url(data:font/woff2;base64,${b64(`node_modules/@fontsource/${file}`)}) format('woff2')}`;
const fonts = [400, 500, 700, 800].map((w) => ff('Heebo', `heebo/files/heebo-hebrew-${w}-normal.woff2`, w)).join('')
  + [400, 500, 700].map((w) => ff('HeeboL', `heebo/files/heebo-latin-${w}-normal.woff2`, w)).join('')
  + ['hebrew', 'latin'].map((r) => ff('Rubik', `rubik/files/rubik-${r}-900-normal.woff2`, 900)).join('');
const LOGO = uri('public/brand/paskol-logo.webp', 'image/webp');
// app screens: landing ones, plus the brief form from the tutorial capture (light look)
const shot = (n) => n.endsWith('.png') ? uri(n, 'image/png') : uri(`public/landing/${n}-light.webp`, 'image/webp');
const SHOTS = [['home', 'מסך הבית'], ['library', 'מאגר המוזיקה'], ['moments', 'שיר לכל רגע'],
  ['scripts/tutorial/out/reel-light/p13-brief.png', 'טופס התקציר'], ['brief', 'שליחה לדיג׳יי']];
const DATE = '01.12.2026';

const COUPLES = [
  'שיר לכל רגע: כניסה לחופה, שבירת הכוס, ריקוד ראשון ועוד',
  'מאגר מוזיקה ואוספים מוכנים לכל שלב באירוע, עם האזנה דרך Spotify',
  'פלייליסטים מסודרים לפי שלבי החתונה',
  'רשימת ״לעולם לא״ לשירים שלא רוצים לשמוע',
  'שאלון היכרות מוזיקלי',
  'קביעת פגישת תיאום ישר ביומן של הדיג׳יי',
  'מצב בהיר או כהה, עברית או אנגלית, והתראות לטלפון',
];
const DJ = [
  'תקציר מוזיקלי מסודר מכל זוג, כולל קובץ PDF מוכן להדפסה',
  'ממשק ניהול לכל הזוגות: בחירות, בקשות ופגישות',
  'הוספת זוגות בקלות, עם קישור הפעלה ששולחים בוואטסאפ',
  'עמוד הרשמה עצמית לזוגות חדשים, עם ניהול לידים ואישור כל הרשמה',
  'נתוני כניסות והרשמות, כדי לדעת מאיזה ערוץ מגיעים זוגות',
  'התראות על כל פעולה חשובה של הזוגות',
];

const PLANS = [
  {
    file: 'הסכם לקוח פסקול - דיג׳יי 30-50 חתונות.pdf', tag: 'מסלול סולו',
    title: 'פסקול לדיג׳יי עצמאי', sub: 'לדיג׳יי שמנגן 30-50 חתונות בשנה',
    price: '300', year: '3,600', perWedding: '72-120', weddings: 'עד 50', djs: '1',
    lead: 'הזוגות שלך מקבלים אפליקציה מלאה לתכנון המוזיקה, ואתה מקבל מהם תקציר מוזיקלי מסודר, בלי רדיפות בוואטסאפ.',
    cols: [['מה הזוגות שלך מקבלים', COUPLES], ['מה אתה מקבל', DJ]],
    steps: ['מחזירים את ההסכם חתום.', 'פותחים לך חשבון דיג׳יי בפסקול.', 'מוסיפים את הזוגות הראשונים, והם מתחילים לבחור מוזיקה.'],
  },
  {
    file: 'הסכם לקוח פסקול - דיג׳יי 50-100 חתונות.pdf', tag: 'מסלול פרו',
    title: 'פסקול לדיג׳יי עצמאי עמוס', sub: 'לדיג׳יי שמנגן 50-100 חתונות בשנה',
    price: '500', year: '6,000', perWedding: '60-120', weddings: 'עד 100', djs: '1',
    lead: 'בעומס כזה, כל שיחת תיאום שנחסכת וכל רשימה שמגיעה מסודרת שווים שעות עבודה בכל חודש.',
    cols: [['מה הזוגות שלך מקבלים', COUPLES], ['מה אתה מקבל', DJ]],
    steps: ['מחזירים את ההסכם חתום.', 'פותחים לך חשבון דיג׳יי בפסקול.', 'מוסיפים את הזוגות הראשונים, והם מתחילים לבחור מוזיקה.'],
  },
  {
    file: 'הסכם לקוח פסקול - חברות 1000+ חתונות.pdf', tag: 'מסלול חברות',
    title: 'פסקול לחברות תקליטנים', sub: 'לחברה שמפעילה יותר מ-1,000 חתונות בשנה',
    price: '1,500', year: '18,000', perWedding: 'פחות מ-20', weddings: 'ללא הגבלה', djs: 'ללא הגבלה',
    setup: { price: '500', text: 'בניית ממשק Custom Made עם המיתוג של החברה, ובניית ממשק ניהול בהתאמה אישית להנהלה ולדיג׳ייז הפעילים בחברה. רכישת דומיין עבור האפליקציה, אם החברה תהיה מעוניינת, כרוכה בעלות נוספת.' },
    lead: 'כל הדיג׳ייז של החברה עובדים במערכת אחת, וההנהלה רואה את כל החתונות במקום אחד.',
    cols: [
      ['מה הזוגות מקבלים', COUPLES],
      ['מה הדיג׳ייז מקבלים', ['ממשק דיג׳יי לכל אחד, עם הזוגות ששובצו לו', 'תקציר מוזיקלי מסודר מכל זוג, כולל קובץ PDF מוכן להדפסה', 'פגישות תיאום ביומן האישי של כל דיג׳יי', 'התראות על כל פעולה חשובה של הזוגות']],
      ['מה ההנהלה מקבלת', ['מספר דיג׳ייז וחתונות ללא הגבלה', 'שיבוץ דיג׳יי לכל זוג, עם אישור בקשות שיבוץ', 'סקירת החברה: עומס לכל דיג׳יי, שאלונים, תקצירים שנשלחו וזמן ממוצע עד שליחה', 'ניהול קטלוג השירים, האוספים, רגעי החתונה והשאלון', 'עמוד הרשמה עצמית, ניהול לידים ואישור כל הרשמה', 'נתוני כניסות והרשמות לפי ערוצי השיווק']],
    ],
    steps: ['מחזירים את ההסכם חתום.', 'פותחים לחברה חשבון ניהול בפסקול.', 'מוסיפים את הדיג׳ייז, ומשבצים להם את הזוגות.'],
  },
];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const list = (items) => `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;

const features = (p, first = false) => `
    <h2${first ? ' style="margin-top:0"' : ''}>מה זה פסקול</h2>
    <p class="about">פסקול היא אפליקציה שבה הזוג בונה את המוזיקה של החתונה, שלב אחרי שלב. היא נבנתה מניסיון של יותר מ-600 חתונות, וזמינה ב-App Store, ב-Google Play ובאתר paskol.app.</p>
    <div class="cols ${p.cols.length === 3 ? 'c3' : 'c2'}">
      ${p.cols.map(([h, items]) => `<div class="card"><h3>${esc(h)}</h3>${list(items)}</div>`).join('')}
    </div>`;

const html = (p, N = p.setup ? 3 : 2) => `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><style>${fonts}
@page{size:A4;margin:0}
*{margin:0;padding:0;box-sizing:border-box}
:root{--ivory:#f8f4ed;--ivory2:#f0e9de;--line:#e4dacb;--champ:#d7c3a6;--champ-d:#8f7756;--taupe:#a89886;--ink:#1f1f1f;--dim:#6f6457}
html,body{background:#fff;color:var(--ink);font-family:Heebo,HeeboL,sans-serif;font-size:10.5pt;line-height:1.55}
.page{width:210mm;height:297mm;position:relative;overflow:hidden;page-break-after:always;background:#fff}
.page:last-child{page-break-after:auto}
.band{background:var(--ivory);padding:14mm 16mm 10mm;position:relative;overflow:hidden}
.band::before{content:'';position:absolute;left:-38mm;top:-30mm;width:110mm;height:110mm;border-radius:50%;
  background:repeating-radial-gradient(circle,rgba(168,152,134,.13) 0 1px,transparent 1px 3.2mm)}
.top{display:flex;justify-content:space-between;align-items:flex-start;position:relative}
.logo{height:23mm}
.meta{text-align:left;font-size:8.5pt;color:var(--dim);line-height:1.7}
.meta b{display:block;font-family:Rubik,Heebo;font-weight:900;font-size:9pt;letter-spacing:.06em;color:var(--champ-d)}
.tag{display:inline-block;margin-top:9mm;padding:1.2mm 3.5mm;border:1px solid var(--champ);border-radius:99px;font-size:8.5pt;font-weight:700;color:var(--champ-d);position:relative}
h1{font-family:Rubik,Heebo;font-weight:900;font-size:30pt;line-height:1.08;margin-top:3mm;text-shadow:-1.4mm 1.4mm 0 var(--champ);position:relative}
.sub{font-size:12pt;color:var(--dim);margin-top:3mm;position:relative}
.to{margin-top:6mm;font-size:10pt;position:relative}
.to span{display:inline-block;width:70mm;border-bottom:1px solid var(--taupe);margin-inline-start:2mm}
.body{padding:8mm 16mm 0}
.lead{font-size:11pt;line-height:1.6}
.price{margin-top:6mm;background:var(--ink);color:#fff;border-radius:5mm;display:flex;align-items:stretch;overflow:hidden}
.price .main{padding:6mm 8mm;min-width:66mm;border-inline-end:1px solid rgba(215,195,166,.35)}
.price .label{font-size:8.5pt;letter-spacing:.08em;color:var(--champ)}
.price .num{font-family:Rubik,HeeboL;font-weight:900;font-size:36pt;line-height:1;margin-top:2mm;direction:ltr;text-align:right}
.price .num small{font-size:18pt;margin-left:1.5mm}
.price .per{font-size:9.5pt;color:#d9d2c8;margin-top:1.5mm}
.price .stats{flex:1;display:grid;grid-template-columns:1fr 1fr;gap:0}
.price .stat{padding:4.2mm 6mm;border-bottom:1px solid rgba(215,195,166,.18)}
.price .stat:nth-child(odd){border-inline-end:1px solid rgba(215,195,166,.18)}
.price .stat:nth-last-child(-n+2){border-bottom:0}
.price .stat i{display:block;font-style:normal;font-size:8pt;color:var(--champ)}
.price .stat b{font-size:12pt;font-weight:700}
h2{font-family:Rubik,Heebo;font-weight:900;font-size:13pt;margin:8mm 0 3mm;display:flex;align-items:center;gap:2.5mm}
h2::before{content:'';width:6mm;height:1.2mm;background:var(--champ);border-radius:1mm}
.about{color:var(--ink)}
.launch{margin-top:3mm;font-size:9pt;color:var(--champ-d)}
.launch b{font-family:Rubik,Heebo;font-weight:900;letter-spacing:.02em}
.setup{margin-top:3mm;display:flex;gap:5mm;align-items:center;border:1px solid var(--champ);border-radius:4mm;padding:3.5mm 5mm;background:#fff}
.setup div{flex:none;min-width:44mm}
.setup i{display:block;font-style:normal;font-size:8pt;color:var(--champ-d)}
.setup b{font-family:Rubik,HeeboL;font-weight:900;font-size:14pt}
.setup p{font-size:8.6pt;line-height:1.5;color:var(--dim)}
.cols{display:grid;gap:4mm;margin-top:5mm}
.cols.c2{grid-template-columns:1fr 1fr}.cols.c3{grid-template-columns:1fr 1fr 1fr}
.card{background:var(--ivory);border:1px solid var(--line);border-radius:4mm;padding:5mm 5mm 4mm}
.card h3{font-family:Rubik,Heebo;font-weight:900;font-size:11pt;margin-bottom:2.5mm}
ul{list-style:none}
li{position:relative;padding-inline-start:5mm;margin-bottom:1.6mm;font-size:9.5pt;line-height:1.45}
li::before{content:'';position:absolute;inset-inline-start:0;top:1.9mm;width:2mm;height:2mm;border-radius:50%;border:1.4px solid var(--champ-d)}
.c3 li{font-size:8.6pt;margin-bottom:1.3mm}.c3 .card{padding:4.5mm 4.5mm 3.5mm}
.shots{display:flex;gap:4mm;justify-content:center;margin-top:2mm}
.phone{width:30.5mm;padding:1.6mm;background:#1d1b19;border-radius:6mm;box-shadow:0 3mm 7mm -2mm rgba(31,31,31,.35)}
.phone img{display:block;width:100%;border-radius:4.6mm}
.cap{text-align:center;font-size:8pt;color:var(--dim);margin-top:2mm}
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:4mm}
.step{display:flex;gap:3mm;align-items:flex-start;font-size:9.5pt}
.step b{flex:none;width:7mm;height:7mm;border-radius:50%;background:var(--ink);color:var(--champ);display:grid;place-items:center;font-family:Rubik,HeeboL;font-size:9.5pt}
.terms{font-size:8.8pt;color:var(--dim);line-height:1.6}
.sign{display:grid;grid-template-columns:1.25fr 1fr;gap:6mm;margin-top:3mm}
.box{border:1px solid var(--line);border-radius:4mm;padding:5mm}
.box h3{font-family:Rubik,Heebo;font-weight:900;font-size:10.5pt;margin-bottom:3mm}
.field{display:flex;align-items:flex-end;gap:2mm;font-size:9pt;color:var(--dim);margin-top:4.2mm}
.field span{flex:1;border-bottom:1px solid var(--taupe);height:4.5mm}
.foot{position:absolute;bottom:0;left:0;right:0;height:14mm;padding:0 16mm;display:flex;align-items:center;justify-content:space-between;background:var(--ivory);font-size:8.3pt;color:var(--dim);border-top:1px solid var(--line)}
.foot b{font-family:Rubik,Heebo;font-weight:900;color:var(--ink)}
.foot .l{direction:ltr;font-family:HeeboL,Heebo}
</style></head><body>

<section class="page">
  <div class="band">
    <div class="top">
      <img class="logo" src="${LOGO}">
      <div class="meta"><b>הסכם לקוח · הצעת מחיר</b>תאריך: ${DATE}</div>
    </div>
    <div class="tag">${p.tag}</div>
    <h1>${esc(p.title)}</h1>
    <p class="sub">${esc(p.sub)}</p>
    <p class="to">לכבוד:<span></span></p>
  </div>
  <div class="body">
    <p class="lead">${esc(p.lead)}</p>
    <div class="price">
      <div class="main"><div class="label">מחיר השקה חודשי</div><div class="num">${p.price}<small>₪</small></div><div class="per">לחודש + מע״מ · התחייבות ל-3 חודשים</div></div>
      <div class="stats">
        <div class="stat"><i>מחיר שנתי (12 חודשים ראשונים)</i><b>${p.year} ₪ + מע״מ</b></div>
        <div class="stat"><i>עלות לחתונה</i><b>${p.perWedding} ₪</b></div>
        <div class="stat"><i>חתונות בשנה</i><b>${p.weddings}</b></div>
        <div class="stat"><i>משתמשי דיג׳יי</i><b>${p.djs}</b></div>
      </div>
    </div>
    <p class="launch"><b>מחירי השקה</b> · המחירים תקפים ל-12 החודשים הראשונים בלבד, בהתחייבות ל-3 חודשים. תשלום בכרטיס אשראי או בהוראת קבע.</p>
    ${p.setup ? `<div class="setup"><div><i>עלות הטמעה חד פעמית</i><b>${p.setup.price} ₪ + מע״מ</b></div><p>${esc(p.setup.text)}</p></div>` : ''}
    ${p.setup ? '' : features(p)}
  </div>
  <div class="foot"><span><b>פסקול</b> · הרגעים שלכם. המוזיקה שלנו.</span><span class="l">elkanapazmusic@gmail.com · paskol.app</span><span>1 / ${N}</span></div>
</section>

<section class="page">
  <div class="body" style="padding-top:14mm">
    ${p.setup ? features(p, true) : ''}
    <h2 style="${p.setup ? '' : 'margin-top:0'}">ככה זה נראה אצל הזוגות</h2>
    <div class="shots">
      ${SHOTS.map(([n, c]) => `<div><div class="phone"><img src="${shot(n)}"></div><div class="cap">${c}</div></div>`).join('')}
    </div>
    <h2>איך מתחילים</h2>
    <div class="steps">${p.steps.map((s, i) => `<div class="step"><b>${i + 1}</b><span>${esc(s)}</span></div>`).join('')}</div>
    ${p.setup ? `</div>
  <div class="foot"><span><b>פסקול</b> · הרגעים שלכם. המוזיקה שלנו.</span><span class="l">elkanapazmusic@gmail.com · paskol.app</span><span>2 / ${N}</span></div>
</section>
<section class="page">
  <div class="body" style="padding-top:14mm">
    <h2 style="margin-top:0">תנאים</h2>` : '<h2>תנאים</h2>'}
    <p class="terms">המחירים הם מחירי השקה, ותקפים ל-12 החודשים הראשונים בלבד. המחיר הוא בהתחייבות לתקופה מינימלית של 3 חודשים. התשלום בכרטיס אשראי או בהוראת קבע. המחירים אינם כוללים מע״מ. החיוב חודשי.${p.setup ? ' עלות ההטמעה משולמת פעם אחת. רכישת דומיין עבור האפליקציה, אם החברה תבחר בכך, כרוכה בעלות נוספת.' : ''} השימוש באפליקציה כפוף לתנאי השימוש ולמדיניות הפרטיות שבאתר paskol.app. כל הזכויות באפליקציה, בעיצוב ובתוכן שמורות לאלקנה פז.</p>
    <h2>אישור ההסכם</h2>
    <div class="sign">
      <div class="box"><h3>הלקוח</h3>
        <div class="field">שם מלא<span></span></div>
        <div class="field">שם העסק<span></span></div>
        <div class="field">ח.פ. / ע.מ.<span></span></div>
        <div class="field">תאריך<span></span></div>
        <div class="field">חתימה<span></span></div>
      </div>
      <div class="box"><h3>פסקול</h3>
        <div class="field">אלקנה פז<span style="border:0"></span></div>
        <div class="field">תאריך<span></span></div>
        <div class="field">חתימה<span></span></div>
      </div>
    </div>
  </div>
  <div class="foot"><span><b>פסקול</b> · הרגעים שלכם. המוזיקה שלנו.</span><span class="l">elkanapazmusic@gmail.com · paskol.app</span><span>${N} / ${N}</span></div>
</section>
</body></html>`;

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage();
for (const p of PLANS) {
  await page.setContent(html(p), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({ path: `${OUT}/${p.file}`, format: 'A4', printBackground: true, preferCSSPageSize: true });
  console.log(p.file);
}
await browser.close();
