# Drivolt store listing texts

Two apps, each with its own listing in both stores. Copy-paste texts for Google Play
Console and App Store Connect. Lengths are checked against the store limits (Apple
keywords: 100 bytes, Arabic letters count 2).

| Field | Google Play | App Store |
|---|---|---|
| App name (30) | Title | Name |
| Subtitle (30) | – | Subtitle |
| Short description (80) | Short description | – |
| Keywords (100 bytes) | – | Keywords |
| Promotional text (170) | – | Promotional text |
| Description (4000) | Full description | Description |
| What's new | Release notes | What's New |

Same for both apps and every language:

- Category: Google Play **Education** (student) / **Business** (staff). App Store: student **Education** + Productivity; staff **Business** + Productivity.
- Price: **Free**. No in-app purchases, no ads. (Schools pay Drivolt outside the app; students pay their school for real-world lessons, which Apple allows outside in-app purchase, guideline 3.1.3(e).)
- Privacy policy URL: `https://<live server>/privacy`
- Account deletion URL (Google Play): `https://<live server>/account-deletion`
- Support URL (Apple): `https://<live server>/privacy` until a website exists; later `https://drivolt.nl`
- Icons and feature graphics: `docs/store/graphics/<app>/`. Screenshots: project files `driving-school/store/screenshots/<app>/<store>/<lang>/` (remake with `STORE_SHOTS=<dir> npx playwright test store-shots`) (Google Play 1080×1920, App Store 6.9" 1320×2868).

# Student app

`com.drivolt.student`, opens `/student`

## Student app — Nederlands (nl-NL) — main language

**App name** (15)

```
Drivolt Student
```

**Subtitle (Apple)** (29)

```
Rijlessen boeken en voortgang
```

**Short description (Google)** (68)

```
Boek rijlessen, volg je voortgang en betaal je rijschool in één app.
```

**Keywords (Apple)** (91)

```
rijles,rijschool,rijinstructeur,CBR,examen,praktijkexamen,lesauto,leerling,rijbewijs,agenda
```

**Promotional text (Apple)** (80)

```
Je rijschool in je broekzak: boek een les, zie je voortgang en betaal je lessen.
```

**What's new** (34)

```
Eerste versie van Drivolt Student.
```

**Description** (854)

```
Drivolt Student is de app voor leerlingen van rijscholen die met Drivolt werken.

Je account krijg je van je rijschool. Heeft je rijschool nog geen Drivolt? Dan kun je met deze app nog niet inloggen.

WAT JE KUNT DOEN
- Boek een rijles op een vrij moment van je instructeur
- Zie je volgende les met tijd, ophaalpunt en instructeur
- Volg je voortgang per onderdeel en zie wanneer je klaar bent voor het examen
- Zie per les wat je geoefend hebt
- Zie de datum van je CBR-examen
- Bekijk je lespakket, betalingen en facturen
- Krijg een herinnering per e-mail voor elke les
- Ontvang een bericht als er een eerder lesmoment vrijkomt
- Zet je lessen in de agenda van je telefoon

De app werkt in het Nederlands, Engels en Arabisch.

Privacy: Drivolt verwerkt gegevens namens je rijschool, volgens de AVG. Geen reclame, en er worden geen gegevens verkocht.
```

## Student app — English (en-GB / en-US)

**App name** (15)

```
Drivolt Student
```

**Subtitle (Apple)** (26)

```
Book lessons, see progress
```

**Short description (Google)** (70)

```
Book driving lessons, track your progress and pay your driving school.
```

**Keywords (Apple)** (90)

```
driving lessons,driving school,driving instructor,driving test,learner,booking,licence,CBR
```

**Promotional text (Apple)** (94)

```
Your driving school in your pocket: book a lesson, see your progress and pay for your lessons.
```

**What's new** (33)

```
First release of Drivolt Student.
```

**Description** (840)

```
Drivolt Student is the app for students of driving schools that use Drivolt.

Your account comes from your driving school. If your school does not use Drivolt yet, you cannot sign in with this app.

WHAT YOU CAN DO
- Book a driving lesson in a free slot of your instructor
- See your next lesson with time, meeting point and instructor
- Follow your progress per skill and see when you are ready for the test
- See what you practised in each lesson
- See the date of your CBR driving test
- See your lesson package, payments and invoices
- Get an e-mail reminder before every lesson
- Get a message when an earlier lesson slot becomes free
- Add your lessons to your phone's calendar

The app works in Dutch, English and Arabic.

Privacy: Drivolt processes data on behalf of your driving school, under the GDPR. No ads, and no data is sold.
```

## Student app — العربية (ar)

**App name** (15)

```
Drivolt Student
```

**Subtitle (Apple)** (22)

```
احجز دروسك وتابع تقدمك
```

**Short description (Google)** (67)

```
احجز دروس القيادة، وتابع تقدمك، وادفع لمدرسة القيادة من تطبيق واحد.
```

**Keywords (Apple)** (47)

```
دروس قيادة,مدرسة قيادة,مدرب,امتحان,رخصة,حجز,CBR
```

**Promotional text (Apple)** (63)

```
مدرسة القيادة في جيبك: احجز درسًا، شاهد تقدمك، وادفع ثمن دروسك.
```

**What's new** (33)

```
الإصدار الأول من Drivolt Student.
```

**Description** (719)

```
Drivolt Student هو تطبيق طلاب مدارس القيادة التي تعمل بنظام Drivolt.

تحصل على حسابك من مدرسة القيادة. إذا كانت مدرستك لا تستخدم Drivolt بعد، فلن تستطيع تسجيل الدخول بهذا التطبيق.

ماذا يمكنك أن تفعل
- احجز درس قيادة في وقت متاح لدى مدربك
- شاهد درسك القادم: الوقت ومكان اللقاء والمدرب
- تابع تقدمك في كل مهارة واعرف متى تكون جاهزًا للامتحان
- شاهد ما تدربت عليه في كل درس
- شاهد موعد امتحان CBR
- شاهد باقة الدروس والمدفوعات والفواتير
- تذكير بالبريد الإلكتروني قبل كل درس
- رسالة عندما يتوفر موعد درس أبكر
- أضف دروسك إلى تقويم هاتفك

التطبيق متوفر بالهولندية والإنجليزية والعربية.

الخصوصية: يعالج Drivolt البيانات نيابة عن مدرسة القيادة وفق اللائحة الأوروبية لحماية البيانات (GDPR). لا إعلانات، ولا تُباع أي بيانات.
```

# Staff app (instructors, owners, admins)

`com.drivolt.instructor`, opens `/instructor`; what each person sees depends on their role (a one-person school's owner has every permission)

## Staff app (instructors, owners, admins) — Nederlands (nl-NL) — main language

**App name** (18)

```
Drivolt Instructor
```

**Subtitle (Apple)** (26)

```
Planning voor je rijschool
```

**Short description (Google)** (80)

```
Lesplanning, leerlingen, examens en facturen voor rijinstructeurs en rijscholen.
```

**Keywords (Apple)** (89)

```
rijschool,rijinstructeur,lesplanning,agenda,CBR,examen,leerlingen,facturen,rijles,planner
```

**Promotional text (Apple)** (116)

```
Je hele rijschool op je telefoon: je dag, je leerlingen, examens en facturen. Voor instructeurs en rijschoolhouders.
```

**What's new** (37)

```
Eerste versie van Drivolt Instructor.
```

**Description** (1132)

```
Drivolt Instructor is de app voor rijinstructeurs, rijschoolhouders en hun medewerkers. Wat je ziet hangt af van je account: een instructeur ziet zijn eigen lessen en leerlingen, een rijschoolhouder of beheerder ziet ook de hele rijschool.

Je account krijg je van je rijschool.

VOOR INSTRUCTEURS
- Je dag in één overzicht: lessen, ophaalpunten en rijtijd ertussen
- Leg na de les vast wat er geoefend is en hoe het ging
- Plan direct de volgende les in
- Zie welke leerlingen nog geen les gepland hebben
- Geef je beschikbaarheid door
- Houd je kilometers bij

VOOR RIJSCHOOLHOUDERS EN BEHEERDERS
- Agenda van alle instructeurs en auto's
- Leerlingen, lespakketten en eigen lessoorten met prijs en duur
- CBR-examens plannen en de uitslag vastleggen
- Facturen als PDF; betalen met contant, pin, overboeking of iDEAL
- Leerlingen importeren uit Excel of je oude systeem
- Werk je alleen (eenmanszaak)? Dan heb je als eigenaar alle rechten, in één scherm

De app werkt in het Nederlands, Engels en Arabisch.

Privacy: Drivolt verwerkt gegevens namens de rijschool, volgens de AVG. Geen reclame, en er worden geen gegevens verkocht.
```

## Staff app (instructors, owners, admins) — English (en-GB / en-US)

**App name** (18)

```
Drivolt Instructor
```

**Subtitle (Apple)** (28)

```
Planning for driving schools
```

**Short description (Google)** (78)

```
Lesson planning, students, driving tests and invoices for driving instructors.
```

**Keywords (Apple)** (92)

```
driving school,driving instructor,lesson planner,schedule,CBR,driving test,students,invoices
```

**Promotional text (Apple)** (120)

```
Your whole driving school on your phone: your day, your students, tests and invoices. For instructors and school owners.
```

**What's new** (36)

```
First release of Drivolt Instructor.
```

**Description** (1090)

```
Drivolt Instructor is the app for driving instructors, driving school owners and their staff. What you see depends on your account: an instructor sees their own lessons and students, an owner or admin also sees the whole school.

Your account comes from your driving school.

FOR INSTRUCTORS
- Your day at a glance: lessons, meeting points and driving time in between
- Record what was practised after each lesson and how it went
- Book the next lesson straight away
- See which students have no lesson planned yet
- Set your availability
- Keep a mileage log

FOR OWNERS AND ADMINS
- Calendar for all instructors and cars
- Students, lesson packages and your own lesson types with price and length
- Plan driving tests (CBR) and record the result
- PDF invoices; payment by cash, card, bank transfer or iDEAL
- Import students from Excel or your old system
- Working on your own? As the owner you have every permission, on one screen

The app works in Dutch, English and Arabic.

Privacy: Drivolt processes data on behalf of the driving school, under the GDPR. No ads, and no data is sold.
```

## Staff app (instructors, owners, admins) — العربية (ar)

**App name** (18)

```
Drivolt Instructor
```

**Subtitle (Apple)** (19)

```
تنظيم مدرسة القيادة
```

**Short description (Google)** (66)

```
مواعيد الدروس والطلاب والامتحانات والفواتير لمدربي ومدارس القيادة.
```

**Keywords (Apple)** (52)

```
مدرسة قيادة,مدرب قيادة,مواعيد,امتحان,طلاب,فواتير,CBR
```

**Promotional text (Apple)** (88)

```
مدرسة القيادة كلها في هاتفك: يومك، طلابك، الامتحانات والفواتير. للمدربين وأصحاب المدارس.
```

**What's new** (36)

```
الإصدار الأول من Drivolt Instructor.
```

**Description** (930)

```
Drivolt Instructor هو تطبيق مدربي القيادة وأصحاب مدارس القيادة وموظفيها. ما تراه يعتمد على حسابك: المدرب يرى دروسه وطلابه، وصاحب المدرسة أو المسؤول يرى المدرسة كلها أيضًا.

تحصل على حسابك من مدرسة القيادة.

للمدربين
- يومك في نظرة واحدة: الدروس وأماكن اللقاء ووقت القيادة بينها
- سجّل بعد الدرس ما تم التدرب عليه وكيف كان الأداء
- احجز الدرس التالي مباشرة
- شاهد الطلاب الذين ليس لديهم درس مخطط
- حدد أوقات توفرك
- سجل الكيلومترات

لأصحاب المدارس والمسؤولين
- تقويم لكل المدربين والسيارات
- الطلاب وباقات الدروس وأنواع دروس خاصة بك بالسعر والمدة
- مواعيد امتحانات CBR وتسجيل النتيجة
- فواتير PDF، والدفع نقدًا أو بالبطاقة أو بالتحويل أو iDEAL
- استيراد الطلاب من Excel أو من نظامك القديم
- تعمل وحدك؟ كصاحب المدرسة لديك كل الصلاحيات في شاشة واحدة

التطبيق متوفر بالهولندية والإنجليزية والعربية.

الخصوصية: يعالج Drivolt البيانات نيابة عن مدرسة القيادة وفق اللائحة الأوروبية لحماية البيانات (GDPR). لا إعلانات، ولا تُباع أي بيانات.
```
