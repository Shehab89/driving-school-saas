/**
 * Privacy statement texts (GDPR art. 13/14), in the three app languages.
 * DRAFT: have a privacy lawyer check these texts before the commercial launch.
 * Keep the three languages saying the same thing; bump VERSION when the content changes.
 */
import type { Locale } from "@/i18n";

export const VERSION = "2026-12-25";

export type Section = { id: string; title: string; body: Array<string | string[]> };
export type PrivacyText = {
  title: string;
  version: string;
  schoolBox: string; // {school} {email}
  operatorMissing: string;
  sections: (o: { operator: string; contact: string }) => Section[];
};

const en: PrivacyText = {
  title: "Privacy statement",
  version: "Version of {date}",
  schoolBox: "For your lessons, {school} is responsible for your data. Questions or requests: {email}.",
  operatorMissing: "[operator details not set yet]",
  sections: ({ operator, contact }) => [
    {
      id: "who",
      title: "Who we are",
      body: [`Drivolt is software for driving schools: lesson planning, a student app, an instructor app, invoices and payments. Drivolt is run by ${operator}. Contact for privacy questions: ${contact}.`],
    },
    {
      id: "roles",
      title: "Who is responsible for your data",
      body: [
        "If you are a student, instructor or staff member of a driving school, your driving school decides what happens with your data. The school is the controller (verwerkingsverantwoordelijke). Drivolt processes the data for the school, only on its instructions, under a data processing agreement (verwerkersovereenkomst).",
        "So for questions or requests about your data, contact your driving school first. We help the school answer you.",
        "For the accounts of driving school owners and for billing our subscription to schools, Drivolt itself is the controller.",
      ],
    },
    {
      id: "data",
      title: "What data is kept",
      body: [
        [
          "name, e-mail address, phone number and, if filled in, date of birth",
          "licence category, manual or automatic, your available times and the addresses where lessons start and end",
          "your lessons, progress, levels, feedback and notes of your instructor, CBR exam dates and results",
          "invoices, payments and lesson credit",
          "e-mails and messages the app sent you, and when you signed in",
          "a log of important actions (for example who changed a lesson), for security",
          "if you turn on notifications in the phone app or in your browser: the push address of the app or browser on your phone, to send lesson reminders. It is removed when you sign out, turn reminders off or remove the app",
        ],
        "We do not ask for health data, your citizen service number (BSN) or ID documents, and we do not track your location (no GPS). Instructors are asked not to write health information in notes.",
      ],
    },
    {
      id: "why",
      title: "Why, and on what legal basis",
      body: [
        [
          "planning lessons, keeping your progress and sending reminders: to carry out the agreement between you and your driving school (art. 6(1)(b) GDPR)",
          "invoices and bookkeeping: the legal duty to keep them for 7 years (art. 6(1)(c))",
          "security, preventing misuse and the action log: legitimate interest (art. 6(1)(f))",
          "the subscription of driving schools: the agreement with the school",
        ],
        "Your data is never sold, not used for advertising and not used to train AI. The WhatsApp assistant with AI is switched off.",
      ],
    },
    {
      id: "recipients",
      title: "Who else receives data",
      body: [
        "Only the companies we need to run the app (sub-processors). Each has a data processing agreement with us:",
        [
          "Railway: hosting of the app and database, in a data centre in the EU",
          "Resend: delivery of e-mails (US company; data transfer under the EU-US Data Privacy Framework or standard contractual clauses)",
          "Stripe: only if your school takes online payments. Stripe is also itself responsible for payment data",
          "Google (Firebase Cloud Messaging) and Apple (Apple Push Notification service): only if you allow notifications in the phone app; they deliver the reminder text to your phone. In a browser, the push service of your browser's maker (Google for Chrome, Apple for Safari, Mozilla for Firefox) does this, and the text is encrypted so that only your browser can read it",
          "PDOK (Dutch government): finding an address you type in, to plan travel time between lessons. Only the address is sent",
        ],
        "Your driving school and its instructors see the data of their own school only. Other schools cannot see it.",
      ],
    },
    {
      id: "retention",
      title: "How long data is kept",
      body: [
        [
          "while you take lessons with the school",
          "students who stopped (archived) are erased automatically after the period the school chose (24 months unless the school set another period)",
          "invoices: 7 years, as Dutch tax law requires (with the name on the invoice)",
          "the record of sent e-mails: 13 months; used sign-in and password links: 30 days",
          "when a school stops using Drivolt, all of its data is deleted within 30 days, after the school has had a copy",
          "backups are kept at most 30 days, after which deleted data is also gone from them",
        ],
      ],
    },
    {
      id: "security",
      title: "Security",
      body: [
        "Connections are encrypted (HTTPS). The database keeps every school's data apart, and the separation is tested automatically. Passwords are stored as a secure hash, never readable. Access to data is logged. If something goes wrong with personal data (a data breach), we tell the driving school within 24 hours so it can inform the Autoriteit Persoonsgegevens and you when needed.",
      ],
    },
    {
      id: "rights",
      title: "Your rights",
      body: [
        "You may see, correct and download your data, have it erased, limit its use and object to it. In the student app you can download all your data yourself under Profile → Your data, and delete your account under Profile → Delete my account (see /account-deletion). For the other requests, ask your driving school.",
        "Not satisfied with how your data is handled? You may complain to the Autoriteit Persoonsgegevens (autoriteitpersoonsgegevens.nl).",
      ],
    },
    {
      id: "cookies",
      title: "Cookies",
      body: [
        "The app uses only two cookies that it needs to work: dsa_session keeps you signed in (at most 14 days) and lang remembers your language (1 year). If you turn on notifications (in the phone app or the browser), a third one, push_token, lets the server stop notifications to that phone when you sign out. There are no analytics, advertising or tracking cookies and no cookies of other companies, so you are not asked for cookie consent.",
      ],
    },
    {
      id: "changes",
      title: "Changes",
      body: ["When this statement changes, the date at the top changes too. For important changes, your driving school or we will tell you."],
    },
  ],
};

const nl: PrivacyText = {
  title: "Privacyverklaring",
  version: "Versie van {date}",
  schoolBox: "Voor je lessen is {school} verantwoordelijk voor je gegevens. Vragen of verzoeken: {email}.",
  operatorMissing: "[gegevens van de beheerder nog niet ingevuld]",
  sections: ({ operator, contact }) => [
    {
      id: "who",
      title: "Wie wij zijn",
      body: [`Drivolt is software voor rijscholen: lesplanning, een leerlingen-app, een instructeurs-app, facturen en betalingen. Drivolt wordt beheerd door ${operator}. Contact voor privacyvragen: ${contact}.`],
    },
    {
      id: "roles",
      title: "Wie is verantwoordelijk voor je gegevens",
      body: [
        "Ben je leerling, instructeur of medewerker van een rijschool? Dan bepaalt je rijschool wat er met je gegevens gebeurt. De rijschool is verwerkingsverantwoordelijke. Drivolt verwerkt de gegevens voor de rijschool, alleen volgens haar instructies, op basis van een verwerkersovereenkomst.",
        "Heb je vragen of verzoeken over je gegevens, neem dan eerst contact op met je rijschool. Wij helpen de rijschool je te antwoorden.",
        "Voor de accounts van rijschoolhouders en het factureren van ons abonnement aan rijscholen is Drivolt zelf verwerkingsverantwoordelijke.",
      ],
    },
    {
      id: "data",
      title: "Welke gegevens worden bewaard",
      body: [
        [
          "naam, e-mailadres, telefoonnummer en, als ingevuld, geboortedatum",
          "rijbewijscategorie, schakel of automaat, je beschikbare tijden en de adressen waar lessen beginnen en eindigen",
          "je lessen, voortgang, niveaus, feedback en notities van je instructeur, CBR-examendata en uitslagen",
          "facturen, betalingen en lestegoed",
          "e-mails en berichten die de app je stuurde, en wanneer je inlogde",
          "een logboek van belangrijke handelingen (bijvoorbeeld wie een les wijzigde), voor de veiligheid",
          "als je meldingen aanzet in de telefoon-app of in je browser: het push-adres van de app of browser op je telefoon, om lesherinneringen te sturen. Het wordt verwijderd als je uitlogt, herinneringen uitzet of de app verwijdert",
        ],
        "We vragen niet naar gezondheidsgegevens, je burgerservicenummer (BSN) of identiteitsbewijzen, en we volgen je locatie niet (geen gps). Instructeurs wordt gevraagd geen gezondheidsinformatie in notities te zetten.",
      ],
    },
    {
      id: "why",
      title: "Waarom, en op welke grondslag",
      body: [
        [
          "lessen plannen, je voortgang bijhouden en herinneringen sturen: om de overeenkomst tussen jou en je rijschool uit te voeren (art. 6 lid 1 sub b AVG)",
          "facturen en boekhouding: de wettelijke plicht om ze 7 jaar te bewaren (art. 6 lid 1 sub c)",
          "beveiliging, misbruik voorkomen en het logboek: gerechtvaardigd belang (art. 6 lid 1 sub f)",
          "het abonnement van rijscholen: de overeenkomst met de rijschool",
        ],
        "Je gegevens worden nooit verkocht, niet gebruikt voor reclame en niet gebruikt om AI te trainen. De WhatsApp-assistent met AI staat uit.",
      ],
    },
    {
      id: "recipients",
      title: "Wie krijgt nog meer gegevens",
      body: [
        "Alleen de bedrijven die we nodig hebben om de app te laten werken (subverwerkers). Met elk van hen hebben we een verwerkersovereenkomst:",
        [
          "Railway: hosting van de app en de database, in een datacenter in de EU",
          "Resend: verzenden van e-mails (Amerikaans bedrijf; doorgifte op basis van het EU-VS Data Privacy Framework of standaardcontractbepalingen)",
          "Stripe: alleen als je rijschool online betalingen gebruikt. Stripe is daarnaast zelf verantwoordelijk voor betaalgegevens",
          "Google (Firebase Cloud Messaging) en Apple (Apple Push Notification service): alleen als je meldingen toestaat in de telefoon-app; zij bezorgen de tekst van de herinnering op je telefoon. In een browser doet de pushdienst van de maker van je browser dit (Google voor Chrome, Apple voor Safari, Mozilla voor Firefox); de tekst is versleuteld, zodat alleen jouw browser hem kan lezen",
          "PDOK (Nederlandse overheid): een adres opzoeken dat je intypt, om reistijd tussen lessen te plannen. Alleen het adres wordt verstuurd",
        ],
        "Je rijschool en haar instructeurs zien alleen de gegevens van hun eigen rijschool. Andere rijscholen kunnen ze niet zien.",
      ],
    },
    {
      id: "retention",
      title: "Hoe lang gegevens bewaard worden",
      body: [
        [
          "zolang je les hebt bij de rijschool",
          "leerlingen die gestopt zijn (gearchiveerd) worden automatisch gewist na de termijn die de rijschool koos (24 maanden, tenzij de rijschool iets anders instelde)",
          "facturen: 7 jaar, zoals de Nederlandse belastingwet vraagt (met de naam op de factuur)",
          "het overzicht van verstuurde e-mails: 13 maanden; gebruikte inlog- en wachtwoordlinks: 30 dagen",
          "als een rijschool stopt met Drivolt, worden al haar gegevens binnen 30 dagen gewist, nadat de rijschool een kopie heeft gekregen",
          "back-ups worden maximaal 30 dagen bewaard; daarna zijn gewiste gegevens ook daaruit verdwenen",
        ],
      ],
    },
    {
      id: "security",
      title: "Beveiliging",
      body: [
        "Verbindingen zijn versleuteld (HTTPS). De database houdt de gegevens van elke rijschool gescheiden, en die scheiding wordt automatisch getest. Wachtwoorden worden alleen als veilige hash opgeslagen, nooit leesbaar. Toegang tot gegevens wordt vastgelegd. Gaat er iets mis met persoonsgegevens (een datalek), dan melden we dat binnen 24 uur aan de rijschool, zodat zij de Autoriteit Persoonsgegevens en jou kan informeren als dat nodig is.",
      ],
    },
    {
      id: "rights",
      title: "Je rechten",
      body: [
        "Je mag je gegevens inzien, laten verbeteren, downloaden, laten wissen, het gebruik laten beperken en bezwaar maken. In de leerlingen-app download je al je gegevens zelf onder Profiel → Jouw gegevens, en verwijder je je account onder Profiel → Mijn account verwijderen (zie /account-deletion). Voor de andere verzoeken vraag je het je rijschool.",
        "Ben je niet tevreden over hoe met je gegevens wordt omgegaan? Je mag een klacht indienen bij de Autoriteit Persoonsgegevens (autoriteitpersoonsgegevens.nl).",
      ],
    },
    {
      id: "cookies",
      title: "Cookies",
      body: [
        "De app gebruikt alleen twee cookies die nodig zijn om te werken: dsa_session houdt je ingelogd (hoogstens 14 dagen) en lang onthoudt je taal (1 jaar). Als je meldingen aanzet (in de telefoon-app of de browser), zorgt een derde, push_token, ervoor dat de server bij uitloggen stopt met meldingen naar die telefoon. Er zijn geen analytische, reclame- of trackingcookies en geen cookies van andere bedrijven, dus we vragen geen toestemming voor cookies.",
      ],
    },
    {
      id: "changes",
      title: "Wijzigingen",
      body: ["Als deze verklaring verandert, verandert de datum bovenaan ook. Bij belangrijke wijzigingen laten je rijschool of wij het je weten."],
    },
  ],
};

const ar: PrivacyText = {
  title: "بيان الخصوصية",
  version: "نسخة {date}",
  schoolBox: "بالنسبة لدروسك، {school} هي المسؤولة عن بياناتك. للأسئلة أو الطلبات: {email}.",
  operatorMissing: "[لم تُدخل بيانات المشغّل بعد]",
  sections: ({ operator, contact }) => [
    {
      id: "who",
      title: "من نحن",
      body: [`Drivolt برنامج لمدارس تعليم القيادة: تخطيط الدروس، وتطبيق للطالب، وتطبيق للمدرّب، والفواتير والمدفوعات. يدير Drivolt ${operator}. للتواصل بخصوص الخصوصية: ${contact}.`],
    },
    {
      id: "roles",
      title: "من المسؤول عن بياناتك",
      body: [
        "إذا كنت طالباً أو مدرّباً أو موظفاً في مدرسة قيادة، فمدرستك هي التي تقرّر ما يحدث لبياناتك، أي أنها «المسؤول عن المعالجة». ويعالج Drivolt البيانات لصالح المدرسة، ووفق تعليماتها فقط، بموجب اتفاقية معالجة بيانات (verwerkersovereenkomst).",
        "لذلك، إن كان لديك سؤال أو طلب بخصوص بياناتك فتواصل أولاً مع مدرستك، ونحن نساعد المدرسة في الرد عليك.",
        "أما حسابات أصحاب المدارس وفواتير اشتراكنا للمدارس، فـ Drivolt نفسه هو المسؤول عنها.",
      ],
    },
    {
      id: "data",
      title: "ما البيانات المحفوظة",
      body: [
        [
          "الاسم والبريد الإلكتروني ورقم الهاتف، وتاريخ الميلاد إن أُدخل",
          "فئة الرخصة، يدوي أو أوتوماتيك، أوقاتك المتاحة، وعناوين بداية الدروس ونهايتها",
          "دروسك وتقدّمك ومستوياتك، وملاحظات مدرّبك وتقييمه، ومواعيد امتحانات CBR ونتائجها",
          "الفواتير والمدفوعات ورصيد الدروس",
          "الرسائل والبريد الذي أرسله التطبيق إليك، ووقت تسجيل دخولك",
          "سجلّ بالإجراءات المهمة (مثلاً من عدّل درساً)، لأغراض الأمان",
          "إذا فعّلت الإشعارات في تطبيق الهاتف أو في المتصفح: عنوان الإشعارات الخاص بالتطبيق أو المتصفح على هاتفك، لإرسال تذكيرات الدروس. يُحذف عند تسجيل الخروج أو إيقاف التذكيرات أو حذف التطبيق",
        ],
        "لا نطلب بيانات صحية ولا رقم الخدمة المدنية (BSN) ولا وثائق هوية، ولا نتتبّع موقعك (لا GPS). ويُطلب من المدرّبين ألا يكتبوا معلومات صحية في الملاحظات.",
      ],
    },
    {
      id: "why",
      title: "لماذا، وعلى أي أساس قانوني",
      body: [
        [
          "تخطيط الدروس ومتابعة تقدّمك وإرسال التذكيرات: لتنفيذ الاتفاق بينك وبين مدرستك (المادة 6(1)(ب) من GDPR)",
          "الفواتير والمحاسبة: الالتزام القانوني بحفظها 7 سنوات (المادة 6(1)(ج))",
          "الأمان ومنع إساءة الاستخدام وسجلّ الإجراءات: مصلحة مشروعة (المادة 6(1)(و))",
          "اشتراك مدارس القيادة: الاتفاق مع المدرسة",
        ],
        "لا تُباع بياناتك أبداً، ولا تُستخدم للإعلانات ولا لتدريب الذكاء الاصطناعي. مساعد واتساب بالذكاء الاصطناعي متوقّف.",
      ],
    },
    {
      id: "recipients",
      title: "من يتلقّى البيانات أيضاً",
      body: [
        "فقط الشركات التي نحتاجها لتشغيل التطبيق (معالجون فرعيون)، ولدينا مع كل منها اتفاقية معالجة بيانات:",
        [
          "Railway: استضافة التطبيق وقاعدة البيانات، في مركز بيانات داخل الاتحاد الأوروبي",
          "Resend: إرسال البريد الإلكتروني (شركة أمريكية؛ النقل بموجب إطار خصوصية البيانات بين الاتحاد الأوروبي والولايات المتحدة أو البنود التعاقدية القياسية)",
          "Stripe: فقط إذا كانت مدرستك تقبل الدفع الإلكتروني، وStripe مسؤولة بنفسها أيضاً عن بيانات الدفع",
          "Google (Firebase Cloud Messaging) وApple (خدمة إشعارات Apple): فقط إذا سمحت بالإشعارات في تطبيق الهاتف؛ وهما توصلان نص التذكير إلى هاتفك. وفي المتصفح تقوم بذلك خدمة الإشعارات لدى الشركة المصنّعة لمتصفحك (Google لـ Chrome وApple لـ Safari وMozilla لـ Firefox)، ويكون النص مشفّراً فلا يقرؤه إلا متصفحك",
          "PDOK (الحكومة الهولندية): البحث عن عنوان تكتبه لحساب وقت التنقّل بين الدروس، ولا يُرسل إلا العنوان",
        ],
        "مدرستك ومدرّبوها يرون بيانات مدرستهم فقط، ولا تستطيع المدارس الأخرى رؤيتها.",
      ],
    },
    {
      id: "retention",
      title: "مدة حفظ البيانات",
      body: [
        [
          "طوال فترة دروسك مع المدرسة",
          "الطلاب الذين توقفوا (المؤرشفون) تُحذف بياناتهم تلقائياً بعد المدة التي اختارتها المدرسة (24 شهراً ما لم تحدد المدرسة غير ذلك)",
          "الفواتير: 7 سنوات كما يشترط قانون الضرائب الهولندي (مع الاسم المكتوب على الفاتورة)",
          "سجلّ الرسائل المرسلة: 13 شهراً؛ روابط الدخول وكلمة المرور المستخدمة: 30 يوماً",
          "عندما تتوقف مدرسة عن استخدام Drivolt تُحذف كل بياناتها خلال 30 يوماً، بعد أن تحصل المدرسة على نسخة منها",
          "النسخ الاحتياطية تُحفظ 30 يوماً كحدّ أقصى، وبعدها تختفي منها البيانات المحذوفة أيضاً",
        ],
      ],
    },
    {
      id: "security",
      title: "الأمان",
      body: [
        "الاتصالات مشفّرة (HTTPS). قاعدة البيانات تفصل بيانات كل مدرسة عن غيرها، ويُختبر هذا الفصل تلقائياً. كلمات المرور تُحفظ مشفّرة بطريقة لا يمكن قراءتها. ويُسجَّل الوصول إلى البيانات. وإذا حدث خلل في البيانات الشخصية (تسريب بيانات) نبلغ المدرسة خلال 24 ساعة، لكي تبلغ هيئة حماية البيانات الهولندية (Autoriteit Persoonsgegevens) وتبلغك عند الحاجة.",
      ],
    },
    {
      id: "rights",
      title: "حقوقك",
      body: [
        "يحق لك الاطلاع على بياناتك وتصحيحها وتنزيلها وحذفها وتقييد استخدامها والاعتراض عليه. في تطبيق الطالب تنزّل كل بياناتك بنفسك من «الملف الشخصي ← بياناتك»، وتحذف حسابك من «الملف الشخصي ← حذف حسابي» (انظر ‎/account-deletion). ولبقية الطلبات تواصل مع مدرستك.",
        "إن لم تكن راضياً عن طريقة التعامل مع بياناتك فيحق لك تقديم شكوى إلى Autoriteit Persoonsgegevens (autoriteitpersoonsgegevens.nl).",
      ],
    },
    {
      id: "cookies",
      title: "ملفات تعريف الارتباط (الكوكيز)",
      body: [
        "يستخدم التطبيق ملفّين فقط يحتاجهما ليعمل: dsa_session يبقيك مسجّلاً (14 يوماً كحدّ أقصى)، وlang يتذكّر لغتك (سنة واحدة). وإذا فعّلت الإشعارات (في تطبيق الهاتف أو في المتصفح) يوجد ملف ثالث، push_token، يسمح للخادم بإيقاف الإشعارات إلى ذلك الهاتف عند تسجيل الخروج. لا توجد ملفات تحليل أو إعلانات أو تتبّع، ولا ملفات لشركات أخرى، لذلك لا نطلب موافقتك على الكوكيز.",
      ],
    },
    {
      id: "changes",
      title: "التغييرات",
      body: ["عندما يتغيّر هذا البيان يتغيّر التاريخ في أعلاه. وفي التغييرات المهمة تخبرك مدرستك أو نخبرك نحن."],
    },
  ],
};

export const PRIVACY: Record<Locale, PrivacyText> = { en, nl, ar };
