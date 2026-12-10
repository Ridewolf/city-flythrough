<!-- docs-i18n: generated translation — do not edit by hand.
     locale: ar
     source: README.md (ce5b8e633fc3e66e)
     model: claude-haiku-5-5
     generated: 2026-12-09T16:08:24.835Z
     Edit README.md and re-run `docs-i18n translate` instead. -->

> 🌐 This is a generated translation. The canonical document is [README.md](../../../README.md).

<!-- docs-i18n:switcher -->
<p align="center"><sub><a href="../../../README.md">English</a> · <a href="../ru/README.md">Русский</a> · <a href="../ro/README.md">Română</a> · <a href="../de/README.md">Deutsch</a> · <a href="../es/README.md">Español</a> · <a href="../fr/README.md">Français</a> · <a href="../it/README.md">Italiano</a> · <a href="../pt/README.md">Português</a> · <a href="../uk/README.md">Українська</a> · <a href="../pl/README.md">Polski</a> · <a href="../tr/README.md">Türkçe</a> · <a href="../sv/README.md">Svenska</a> · <a href="../nl/README.md">Nederlands</a> · <a href="../el/README.md">Ελληνικά</a> · <b>العربية</b> · <a href="../he/README.md">עברית</a></sub></p>
<!-- /docs-i18n:switcher -->

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-white.png">
    <img src="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-dark.png" alt="Ridewolf" width="260">
  </picture>
  <h1>@ridewolf/city-flythrough</h1>
  <p>مدينة إجرائية التوليد بالحجم، ذات حركة مرور حيّة، على لوحة ثنائية الأبعاد بسيطة.<br>
  مناطق بكل الأشكال، وطرق سريعة وتقاطعات متداخلة، وأحداث في الشوارع،<br>
  نهارًا وليلًا، وأداء متكيّف. بلا أي تبعيات.</p>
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

تنجرف الكاميرا فوق مدينة لا نهاية لها، يُنظر إليها من الأعلى بزاوية طفيفة، فتبدو المباني شاخصة بجدرانها وأسقفها، وتمرّ السيارات خلفها. المناطق مضلعات بكل الأشكال: منطقة دائرية من طرق الحلقة والشوارع الكبرى، وكتل مثلثة، وشبكة تقطعها قطرية، ووسط مدينة قديم بقلب للمشاة، وضواحٍ من حلقات ونهايات مسدودة، ومناطق صناعية، وحدائق. تمرّ الطرق السريعة فوقها على جسور علوية، مع تقاطعات على شكل معيّن وورقة البرسيم. تلتزم السيارات بمساراتها، وتصطف عند الإشارات الحمراء، وتُفسح الطريق عند الدوّارات، وتندمج من المنحدرات. وبين حين وآخر يحدث شيء: عطل وشاحنة سحب، أو حادث مع الشرطة وسيارة إسعاف، أو حريق، أو مطاردة للشرطة، أو سباق في الشارع، أو أعمال صيانة للطرق. نهارًا يبدو نموذجًا مضاءً بالشمس؛ وليلًا تضيء النوافذ وأعمدة الإنارة والمصابيح الأمامية.

لا شيء من ذلك مسجّل أو مزيّف. إنها **محاكاة مصغّرة حقيقية** فوق عالم هو دالة خالصة للإحداثيات، فتعمل إلى ما لا نهاية، ولا تخزّن شيئًا، ولا تتكرر أبدًا.

بُنيت كخلفية لشاشة القفل لتطبيق تنقّل في الإنتاج؛ وقد استُخرجت لأنها تبيّن أنها من النوع الممتع من الهندسة الذي يستحق المشاركة.

## بدء سريع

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

أو شغّل العرض التوضيحي المرفق: `bun run build && bunx serve .` ←
[examples/demo.html](examples/demo.html).

## ما الذي يجعله مثيرًا للاهتمام

- **شبكة شوارع، لا شبكة مربعات.** المناطق هي خلايا مخطط فورونوي فوق بذور مُزاحة قليلًا، وكل منطقة ترسم شوارعها وفق مخططها الخاص: شعاعي، أو مثلث، أو شبكي، أو وسط مدينة قديم، أو ضاحية، أو منطقة صناعية، أو حديقة. تلتقي الشوارع العريضة بينها في تقاطعات على شكل Y وX بزوايا غير منتظمة. تُبنى المنطقة من بذرتها الخاصة ومن بذور جيرانها فقط، لذا يمكن إعادة بناء أي جزء من الشبكة اللانهائية بأي ترتيب فيخرج كما هو.
- **الطرق السريعة والتقاطعات المتداخلة.** عائلتان من الجسور العلوية على ارتفاعين. حيث يعبر الطريق السريع شارعًا عريضًا، قد يُسقط تحته معيّنًا بتقاطعات مُشارة؛ وحيث يلتقي طريقان سريعان، تقاطع على شكل ورقة البرسيم، تنساب حلقاته إلى الدائرة وتندمج منحدراته في مستوى السطح.
- **الحجم.** يُرسم الإطار على طبقات من الأسفل إلى الأعلى: الأرض، والسيارات على مستوى الطريق، والمباني (التي تخفي السيارات خلفها)، والجسر السفلي وسياراته، والجسر العلوي وسياراته، ثم الدخان والغيوم.
- **حركة مرور صادقة.** مسارات بمنحنيات وصل عند كل تقاطع، وتتبّع السيارات لبعضها، وإشارات حمراء، وإفساح الطريق عند تقاطعات T والدوّارات، ودمج وتغيير مسارات بفحص الفجوات، والتوقف جانبًا عند صفارات الإنذار. تظهر السيارات والغيوم وتغادر خارج الإطار فقط، فلا يظهر شيء أو يختفي أمام العين على الشاشة.
- **أحداث الشارع.** عشوائيًا، بضع أحداث في الدقيقة: عطل، أو حادث، أو حريق، أو مطاردة للشرطة، أو سباق في الشارع، أو مهمة إسعاف، أو أعمال صيانة تُغلق مسارًا. يقود المستجيبون إلى موقع الحدث عبر الشبكة. يعطّلها `events: false`؛ و`minimal` يفعل ذلك أيضًا.
- **سريع لأن معظمه ثابت.** تُرسم الأرض والمباني والجسور العلوية مرة واحدة في بلاطات وتُنقل بإزاحات دون بكسل، فتنزلق الكاميرا دون اهتزاز؛ والتوهجات والغيوم عناصر متحركة صغيرة (sprites). إضافةً إلى ذلك: قياس أداء عند التحميل يضبط حجم حركة المرور وسقف DPR حسب الجهاز، وحارس وقت تشغيل يزيل السيارات إذا تأثّر الجهاز بالحرارة، وسقف لعدد الإطارات، وإيقاف مؤقت حين تكون اللوحة مخفية، وإطار ثابت واحد تحت `prefers-reduced-motion`.
- **قابل للاختبار بطبيعته.** كل العشوائية تمر عبر مولّد أرقام مُحقن. تشغّل المجموعة حركة مرور بتهيئة ثابتة وتتحقق من خصائص حقيقية: لا تصبح الإشارات خضراء لطريقين متقاطعين في آن واحد، ولا تولد سيارة أو غيمة أو تُطلق داخل المنظور، ويصل المستجيبون من خارج الشاشة، وكل نوع من الأحداث يكتمل ويُنهى، ولا يتكدّس الدمج عند تقاطع ورقة البرسيم.

## واجهة البرمجة (API)

| التصدير | الغرض |
| --- | --- |
| `createCityFlythrough(canvas, options)` | الخلفية الكاملة: `start` / `stop` / `setTheme` / `destroy`، إضافةً إلى مقابض حيّة هي `traffic` و`clouds`. |
| `Traffic`، `Clouds` | المحاكاة، وتعمل بلا واجهة رسومية (وهكذا تُشغَّل الاختبارات). |
| `Renderer`، `DAY`، `NIGHT` | المُصيّر والمظهران: استخدم حلقتك الخاصة، أو `Look` من عندك. |
| `net`، `Net` | شبكة الشوارع: طرق وتقاطعات ومسارات، كدوال خالصة للموضع. |
| `TileLayer`، `defaultCanvasFactory` | ذاكرة التخزين المؤقت للبلاطات، قابلة لإعادة الاستخدام لأي طبقة لا تتحرك. |
| `measurePerfFactor`، `dprCapFor` | قياس أداء الجهاز، قابل لإعادة الاستخدام لأي مشهد على اللوحة. |
| `agentDrawPos` | موضع رسم السيارة بإحداثيات العالم، للطبقات التي يجب أن تتطابق مع المُصيّر. |

الخيارات: `minimal`، `theme` / `look`، `events`، `rng` (مشاهد حتمية)،
`respectReducedMotion`، `cache`، `pauseWhenHidden` و`onOverlay`.

### الرسم فوق المشهد

`onOverlay` يعمل مرة واحدة لكل إطار مُصيَّر، بعد المشهد، والسياق بالفعل في **إحداثيات العالم**، لذا فإن `agentDrawPos(car)` يقع في المكان الذي رُسمت فيه تلك السيارة، دون أي حساب لمنفذ العرض:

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

التحويل هو مقياس للجهاز مع انسحاب، فتحتفظ النصوص وعروض الخطوط بأحجام بكسلات CSS. وكل ما يستمر عبر الإطارات يجب أن يتقدّم عند `dt` ويُسقط موضوعه حين يغادر `agents`: تُترك السيارات حرة بمجرد خروجها من الشاشة، والمقبض الذي يُحتفظ به بعد ذلك يثبّت تراكبًا على سيارة لم يعد المشهد يرسمها.

### الترقية من الإصدار 0.2

المدينة التي تحتها جديدة، لذا تغيّرت واجهة البرمجة منخفضة المستوى؛ أما واجهة الخلفية نفسها فلم تتغير. تعمل `createCityFlythrough`، و`theme`، و`setTheme`، و`minimal`، و`onOverlay`، و`agentDrawPos`، وكذلك `color` و`mode` لدى الوكيل، كما كانت من قبل.

- أصبحت `fly.sim` الآن `fly.traffic`، وأصبحت `fly.sky` هي `fly.clouds`.
- خيار `palette` أصبح الآن `look` (وهو `Look`، مثل `DAY` أو `NIGHT`).
- عالم الشبكة ومُصيّره المرتبط بها قد زالا: `TrafficSim`، و`Sky`، و`renderFrame`،
  و`PALETTE_DARK`، و`PALETTE_LIGHT`، و`roadInfo`، و`lightGreen`، و`blockKind`، وبقية دوال الشبكة. استخدم بدلًا منها `Traffic`، و`Clouds`، و`Renderer` و`net`.
- لم تعد هناك طائرات.

## الأداء

**في المتصفح.** Chrome على Apple M4، تتبّع CDP لحلقة الإطارات الفعلية، والزمن لكل إطار في كل خيط، خمس ثوانٍ لكل تشغيل:

| المشهد | عملية GPU | الخيط الرئيسي | الإطارات المُسقطة |
| --- | --- | --- | --- |
| Laptop 1440×900 @2×، ليلًا | 16.2 → 1.7 ms | 0.7 → 1.8 ms | 9 → 0 |
| Laptop 1440×900 @2×، نهارًا | 15.7 → 1.8 ms | 0.7 → 1.7 ms | 10 → 0 |
| Phone 390×844 @3×، مع إبطاء المعالج 4 مرات | 8.4 → 0.4 ms | 1.3 → 1.6 ms | 0 → 0 |

ما قبل السهم هو الإصدار 0.2، الذي كان يعيد رسم كل طريق ومبنى وشجرة في كل إطار؛ وما بعد السهم هو هذا الإصدار. انخفض عمل GPU بمقدار تسع إلى تسع عشرة مرة، لأن الإطار صار في معظمه نقلًا لبلاطات. ويقوم الخيط الرئيسي بعمل أكثر قليلًا، لأن المحاكاة أغنى (شبكة شوارع، وسيارات أكثر، وأحداث في الشوارع)، ولأن البلاطات تُرسم كلما وصلت الكاميرا إلى أرض جديدة.

**عملنا الخاص**، مقاسًا بـ[mitata](https://github.com/evanwashere/mitata) على الجهاز نفسه، مع Bun 1.3 (`bun run bench`، حركة مرور بتهيئة ثابتة، ومنظور 1280×800 في وسط المدينة):

| ما الذي يُقاس | الزمن |
| --- | --- |
| `Traffic.step`، 40 / 80 / 140 سيارة | 183 / 322 / 470 µs |
| `Renderer.draw`، 80 سيارة، نهارًا / ليلًا | 227 / 163 µs |
| بلاطة واحدة 512 بكسل: الأرض / المباني / الجسور العلوية | 389 / 483 / 406 µs |

**اقرأ هذه الأرقام بصدق.** الرسم هنا يعمل على سياق no-op، لذا فهو جافاسكربت الخاص بنا لا تنفيذ الرسم في الـGPU. تُدفع تكلفة البلاطة مرة واحدة، حين تحتاجها الكاميرا لأول مرة؛ ويُرسم الحلقة المجاورة خارج المنظور مسبقًا ضمن ميزانية 4 ms لكل إطار، حتى لا يتعثر الطيران نحو أرض جديدة. أما المحاكاة فهي الآن الحصة الأكبر: عند 140 سيارة تستغرق نحو نصف مللي ثانية من إطار مدته 16.7 ms عند 60 Hz، ولهذا يضبط الميزان المتكيّف عدد السيارات، لا الدقة وحدها.

## التوثيق

- [المحاكاة](docs/simulation.md): شبكة الشوارع، وحركة المرور وأحداثها، وحدود الأداء.

## لماذا بنينا هذا

في [Ridewolf](https://ridewolf.com) احتاج تطبيق المشغّل إلى شاشة قفل تبدو حيّة دون شحن ملفات فيديو ودون استنزاف البطاريات. كانت المدينة الإجرائية هي الجواب، وفي مكان ما بين "يجب أن تتوقف السيارات عند الإشارات" و"يجب أن يُفسح الداخلون الطريق للحلقة"، تحوّلت بهدوء إلى محاكاة لحركة المرور لها آراؤها. ثم نمت لتشمل مناطق وطرقًا سريعة وورديّة ليلية. وما زالت تُستخدم كعرض توضيحي مفضّل لدينا لأداء اللوحات المتكيّف.

## المساهمة

المساهمات مرحّب بها، خاصةً: مخططات مناطق جديدة، وسلوكيات مركبات، وأحداث شوارع، ومظاهر بصرية. راجع [دليل المساهمة](https://github.com/Ridewolf/.github/blob/main/CONTRIBUTING.md). شغّل `bun test`، و`bun run lint`، و`bun run typecheck` قبل طلب الدمج (PR). للمشكلات الأمنية: [SECURITY.md](https://github.com/Ridewolf/.github/blob/main/SECURITY.md)، لا في بلاغ عام أبدًا.

## الترخيص

[MIT](LICENSE) © [Ridewolf](https://ridewolf.com)
