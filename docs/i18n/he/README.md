<!-- docs-i18n: generated translation — do not edit by hand.
     locale: he
     source: README.md (ce5b8e633fc3e66e)
     model: claude-haiku-5-5
     generated: 2026-12-09T16:08:24.835Z
     Edit README.md and re-run `docs-i18n translate` instead. -->

> 🌐 This is a generated translation. The canonical document is [README.md](../../../README.md).

<!-- docs-i18n:switcher -->
<p align="center"><sub><a href="../../../README.md">English</a> · <a href="../ru/README.md">Русский</a> · <a href="../ro/README.md">Română</a> · <a href="../de/README.md">Deutsch</a> · <a href="../es/README.md">Español</a> · <a href="../fr/README.md">Français</a> · <a href="../it/README.md">Italiano</a> · <a href="../pt/README.md">Português</a> · <a href="../uk/README.md">Українська</a> · <a href="../pl/README.md">Polski</a> · <a href="../tr/README.md">Türkçe</a> · <a href="../sv/README.md">Svenska</a> · <a href="../nl/README.md">Nederlands</a> · <a href="../el/README.md">Ελληνικά</a> · <a href="../ar/README.md">العربية</a> · <b>עברית</b></sub></p>
<!-- /docs-i18n:switcher -->

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-white.png">
    <img src="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-dark.png" alt="Ridewolf" width="260">
  </picture>
  <h1>@ridewolf/city-flythrough</h1>
  <p>עיר שנוצרת באופן פרוצדורלי בנפח, עם תנועה חיה, על קנבס דו-ממדי פשוט.<br>
  אזורים בכל צורה, כבישים מהירים וצמתים מורכבים, אירועי רחוב,<br>
  יום ולילה, וביצועים מותאמים. ללא תלויות.</p>
</div>

<p align="center">
  <a href="https://github.com/Ridewolf/city-flythrough/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Ridewolf/city-flythrough/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://www.npmjs.com/package/@ridewolf/city-flythrough"><img alt="npm" src="https://img.shields.io/npm/v/@ridewolf/city-flythrough"></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6">
  <img alt="Canvas" src="https://img.shields.io/badge/renders%20to-2D%20canvas-e8842c">
  <img alt="Dependencies" src="https://img.shields.io/badge/dependencies-0-3fb950">
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

---

<p align="center">
  <img src="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/demo.gif" width="680"
       alt="The camera drifting over the city by day, then by night: towers standing up from their blocks, a motorway on a viaduct, cars queueing at lights">
</p>

מצלמה נודדת מעל עיר אינסופית, שנראית מלמעלה בזווית קלה, כך שהבניינים עומדים על רגליהם עם קירות וגגות, והמכוניות עוברות מאחוריהם. האזורים הם מצולעים בכל צורה: אחד עגול של טבעות ודרכים ראשיות, בלוקים משולשים, רשת שחתך אלכסון, עיר עתיקה עם לב של הולכי רגל, פרברים של לולאות ומבואות סתומים, אזורי תעשייה, פארקים. כבישים מהירים עוברים מעליהם על גשרים מוגבהים, עם צמתים בצורת יהלום ועלה תלתן. המכוניות נשארות בנתיבים שלהן, ממתינות בפנסים אדומים, מפנות דרך בכיכרות, ומשתלבות מהרמפות. מדי פעם קורה משהו: תקלה ומשאית גרר, תאונה עם משטרה ואמבולנס, שריפה, מרדף משטרתי, מירוץ רחוב, עבודות כבישים. ביום זו מודל מואר בשמש; בלילה נדלקים החלונות, פנסי הרחוב והפנסים הקדמיים.

שום דבר מזה לא מוקלט או מזויף. זו **מיקרו-סימולציה אמיתית** מעל עולם שהוא פונקציה טהורה של קואורדינטות, כך שהיא רצה לנצח, לא שומרת דבר ולא חוזרת על עצמה לעולם.

נבנתה כרקע למסך נעילה של אפליקציית ניידות בייצור; הופרדה לגורמים משום שהתברר שהיא סוג ההנדסה המהנה שכדאי לשתף.

## התחלה מהירה

```bash
bun add @ridewolf/city-flythrough
```

```ts
import { createCityFlythrough } from '@ridewolf/city-flythrough';

const flythrough = createCityFlythrough(document.querySelector('canvas'), {
  theme: 'dark',      // the city at night; 'light' is the city by day. Switch live with setTheme()
  minimal: false,     // true → fewer cars, no street events, 30 fps: for a quiet background
});
flythrough.start();
```

או הריצו את ההדגמה הארוזה: `bun run build && bunx serve .` ←
[examples/demo.html](examples/demo.html).

## מה הופך את זה למעניין

- **גרף רחובות, לא רשת.** האזורים הם התאים של דיאגרמת וורונוי מעל זרעים מוזזים מעט, וכל אחד מסדר את הרחובות שלו לפי התוכנית שלו: רדיאלי, משולש, רשת, עיר עתיקה, פרבר, תעשייה, פארק. השדרות שביניהם נפגשות בצמתים בצורת Y ו-X בזוויות לא אחידות. אזור נבנה מהזרע שלו ומהזרעים של שכניו בלבד, כך שכל חלק מהגרף האינסופי יכול להיבנות מחדש בכל סדר ויוצא זהה.
- **כבישים מהירים וצמתים מורכבים.** שתי משפחות של גשרים מוגבהים בשני גבהים. במקום שבו כביש מהיר חוצה שדרה, הוא עשוי ליצור מתחתיו יהלום עם צמתים מרומזרים; במקום שבו נפגשים שני כבישים מהירים, נוצר צומת עלה תלתן, עם לולאותיו המתמזגות בעדינות אל המעגל והרמפות המשתלבות בשוויון אל הסיפון.
- **נפח.** פריים מצויר בשכבות, מלמטה למעלה: הקרקע, המכוניות על פני הקרקע, הבניינים (שמסתירים את המכוניות שמאחוריהם), הסיפון הנמוך והמכוניות שלו, הסיפון הגבוה והמכוניות שלו, ואז עשן וענני.
- **תנועה כנה.** נתיבים עם עקומות חיבור בכל צומת, נסיעה בעקבות רכב אחר, רמזורים אדומים, מתן זכות קדימה בצמתי T ובכיכרות, שילובים ושינויי נתיב שנבדקים מול פערים, והצדה לצורך צפירות. מכוניות וענני מופיעים ועוזבים רק מחוץ למסגרת, כך שדבר אינו מופיע או נעלם על המסך.
- **אירועי רחוב.** באקראי, כמה בדקה: תקלה, תאונה, שריפה, מרדף משטרתי, מירוץ רחוב, נסיעת אמבולנס, עבודות כבישים שסוגרות נתיב. המגיבים נוסעים לזירה לאורך הגרף. `events: false` מכבה אותם; גם `minimal` מכבה.
- **מהיר כי רוב הדברים עומדים במקומם.** הקרקע, הבניינים והגשרים מצוירים פעם אחת לאריחים ומוזזים בהיסטים תת-פיקסליים, כך שהמצלמה מחליקה בלי רעידה; הזוהרים והעננים הם ספרייטים. בנוסף: מדד ביצועים בזמן טעינה שמכוונן את כמות התנועה ואת תקרת ה-DPR למכשיר, שומר זמן ריצה שמוריד מכוניות אם החום מכביד, תקרה למספר פריימים, השהיה כשהקנבס מוסתר, ופריים סטטי יחיד מתחת ל-`prefers-reduced-motion`.
- **ניתן לבדיקה מלכתחילה.** כל האקראיות עוברת דרך RNG מוזרק. הסוויטה מריצה תנועה עם זרע וקובעת אי-משתנים אמיתיים: רמזורים לעולם לא מתירוקים לשני כבישים מצטלבים בו-זמנית, אף מכונית או ענן לא נולדים או נעלמים בתוך התצוגה, המגיבים מגיעים מבחוץ למסך, כל סוג אירוע מתנהל ומתנקה, ושילוב בצומת עלה התלתן לא נערם.

## ממשק (API)

| ייצוא | מטרה |
| --- | --- |
| `createCityFlythrough(canvas, options)` | הרקע המלא: `start` / `stop` / `setTheme` / `destroy`, בתוספת הידיות החיות `traffic` ו-`clouds`. |
| `Traffic`, `Clouds` | הסימולציה, שניתן להפעיל ללא ממשק גרפי (כך רצות הבדיקות). |
| `Renderer`, `DAY`, `NIGHT` | המרנדר ושתי הגרסאות החזותיות: הביאו לולאה משלכם, או `Look` משלכם. |
| `net`, `Net` | גרף הרחובות: כבישים, צמתים, נתיבים, כפונקציות טהורות של המיקום. |
| `TileLayer`, `defaultCanvasFactory` | מטמון האריחים, לשימוש חוזר בכל שכבה שאינה זזה. |
| `measurePerfFactor`, `dprCapFor` | מדד הביצועים של המכשיר, לשימוש חוזר בכל סצנת קנבס. |
| `agentDrawPos` | היכן מצויירת מכונית, בקואורדינטות עולם, עבור שכבות-על שחייבות להתאים למרנדר. |

אפשרויות: `minimal`, `theme` / `look`, `events`, `rng` (סצנות דטרמיניסטיות),
`respectReducedMotion`, `cache`, `pauseWhenHidden` ו-`onOverlay`.

### ציור מעל הסצנה

`onOverlay` רץ פעם אחת לכל פריים שמורנדר, אחרי הסצנה, כשההקשר כבר ב**קואורדינטות עולם**, כך ש-`agentDrawPos(car)` נוחת במקום שבו צוירה אותה מכונית, בלי חישובי חלון תצוגה:

```ts
createCityFlythrough(canvas, {
  onOverlay: (ctx, { dt, agents }) => {
    const car = agents[0];
    if (!car) return;
    const { px, py } = agentDrawPos(car);
    ctx.fillText('42 km/h', px, py - 14);
  },
});
```

ההמרה היא סקלה למכשיר בתוספת הזזה, כך שטקסט ורוחבי קווים שומרים על גודל הפיקסלים של CSS. כל מה שנמשך בין פריימים צריך להתקדם ב-`dt` ולשחרר את הנושא שלו כשהוא יוצא מ-`agents`: מכוניות משוחררות ברגע שהן מחוץ למסך, וידית שנשמרת מעבר לכך מצמידה שכבת-על למכונית שהסצנה כבר אינה מציירת.

### שדרוג מגרסה 0.2

העיר שמתחת חדשה, ולכן ממשק ה-API ברמה הנמוכה השתנה; ה-API של הרקע עצמו לא השתנה. `createCityFlythrough`, `theme`, `setTheme`, `minimal`, `onOverlay`, `agentDrawPos` וסוכן עם `color` ו-`mode` פועלים כמו קודם.

- `fly.sim` הוא כעת `fly.traffic`, ו-`fly.sky` הוא `fly.clouds`.
- האפשרות `palette` היא כעת `look` (ערך מסוג `Look`, כמו `DAY` או `NIGHT`).
- עולם הרשת והמרנדר שלו הוסרו: `TrafficSim`, `Sky`, `renderFrame`,
  `PALETTE_DARK`, `PALETTE_LIGHT`, `roadInfo`, `lightGreen`, `blockKind` ושאר פונקציות הרשת. השתמשו במקומן ב-`Traffic`, `Clouds`, `Renderer` ו-`net`.
- אין יותר מטוסים.

## ביצועים

**בדפדפן.** Chrome על Apple M4, עקבות CDP של לולאת הפריימים האמיתית, זמן לכל פריים בכל תהליכון, חמש שניות לכל הרצה:

| סצנה | תהליך GPU | תהליכון ראשי | פריימים שנפלו |
| --- | --- | --- | --- |
| Laptop 1440×900 @2×, לילה | 16.2 → 1.7 ms | 0.7 → 1.8 ms | 9 → 0 |
| Laptop 1440×900 @2×, יום | 15.7 → 1.8 ms | 0.7 → 1.7 ms | 10 → 0 |
| Phone 390×844 @3×, מעבד מואט פי 4 | 8.4 → 0.4 ms | 1.3 → 1.6 ms | 0 → 0 |

משמאל לחץ נמצאת הגרסה 0.2, שציירה מחדש כל כביש, בניין ועץ בכל פריים; מימין הגרסה הזו. עבודת ה-GPU ירדה פי תשע עד פי תשע-עשרה, כי פריים הוא עכשיו בעיקר העתקות של אריחים. התהליכון הראשי עושה מעט יותר, כי הסימולציה עשירה יותר (גרף רחובות, יותר מכוניות, אירועי רחוב), והאריחים מצוירים ככל שהמצלמה מגיעה לקרקע חדשה.

**העבודה שלנו**, נמדדה עם [mitata](https://github.com/evanwashere/mitata) על אותו מכשיר, Bun 1.3 (`bun run bench`, תנועה עם זרע, תצוגה של 1280×800 במרכז העיר):

| מה נמדד | זמן |
| --- | --- |
| `Traffic.step`, 40 / 80 / 140 מכוניות | 183 / 322 / 470 µs |
| `Renderer.draw`, 80 מכוניות, יום / לילה | 227 / 163 µs |
| אריח אחד של 512 פיקסלים: קרקע / בניינים / גשרים | 389 / 483 / 406 µs |

**קראו את אלה ביושר.** הציור כאן רץ מול הקשר no-op, כלומר זה ה-JavaScript שלנו ולא הרסטריזציה של ה-GPU. אריח משלם פעם אחת, כשהמצלמה צריכה אותו לראשונה; הטבעת שממש מחוץ לתצוגה מצוירת מראש בתקציב של 4 ms לפריים, כך שטיסה אל קרקע חדשה לא נתקעת. הסימולציה היא כעת החלק הגדול: עם 140 מכוניות היא לוקחת בערך חצי מילישנייה מתוך פריים של 16.7 ms ב-60 Hz, ולכן התקציב המותאם מכוונן את מספר המכוניות, לא רק את הרזולוציה.

## תיעוד

- [הסימולציה](docs/simulation.md): גרף הרחובות, התנועה ואירועיה, וגבולות הביצועים.

## למה בנינו את זה

ב-[Ridewolf](https://ridewolf.com) אפליקציית המפעיל הייתה צריכה מסך נעילה שירגיש חי בלי לשלוח קובצי וידאו ובלי לשרוף סוללות. עיר פרוצדורלית הייתה התשובה, ואי שם בין "מכוניות צריכות לעצור ברמזורים" לבין "הנכנסים חייבים לפנות דרך לטבעת", היא הפכה בשקט לסימולציית תנועה עם דעות. מאוחר יותר היא גדלה לאזורים, כבישים מהירים ומשמרת לילה. היא עדיין משמשת אותנו כהדגמה האהובה עלינו של ביצועי קנבס מותאמים.

## תרומה לפרויקט

תרומות יתקבלו בברכה: במיוחד תוכניות אזורים חדשות, התנהגויות רכב, אירועי רחוב ומראות חזותיות. ראו את [מדריך התרומה](https://github.com/Ridewolf/.github/blob/main/CONTRIBUTING.md). הריצו את `bun test`, `bun run lint`, `bun run typecheck` לפני PR. בעיות אבטחה: [SECURITY.md](https://github.com/Ridewolf/.github/blob/main/SECURITY.md), לעולם לא בבעיה פומבית.

## רישיון

[MIT](LICENSE) © [Ridewolf](https://ridewolf.com)
