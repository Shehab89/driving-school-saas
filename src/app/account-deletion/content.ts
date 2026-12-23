/**
 * Public "how to delete your account" page, in the three app languages. The
 * Google Play Console and App Store Connect ask for a web address where people
 * can read how to delete their account and request it without the app.
 */
import type { Locale } from "@/i18n";

interface Text {
  title: string;
  done: string;
  intro: string;
  students: { title: string; steps: string[]; after: string };
  others: { title: string; body: string };
  noApp: { title: string; body: string };
  kept: { title: string; items: string[] };
  timing: string;
  privacyLink: string;
  missingContact: string;
}

export const ACCOUNT_DELETION: Record<Locale, Text> = {
  en: {
    title: "Delete your account",
    done: "Your account has been deleted. Your personal data has been erased and you have been signed out.",
    intro: "You can delete your account yourself, in the app. This page explains how, what is erased and what is kept.",
    students: {
      title: "Students: in the app",
      steps: ["Open the app and sign in.", "Go to Profile.", "Scroll to “Delete my account”.", "Type your password, tick the box and tap “Delete my account”."],
      after: "If nothing is open, your data is erased straight away. If a lesson is still planned or a payment is open, your request is recorded, your driving school is told, and your account is erased automatically as soon as nothing is open any more (at the latest within one month).",
    },
    others: {
      title: "Instructors and school staff",
      body: "Your account belongs to your driving school. Ask the school owner to remove you from the team; your sign-in then stops at once. School owners who want to stop using the service can ask us at the address below; all data of the school is deleted within 30 days after the school has received a copy.",
    },
    noApp: {
      title: "Without the app",
      body: "Can't sign in any more? E-mail your driving school, or us at {contact}, from the e-mail address of your account and ask us to delete it. We confirm within one month.",
    },
    kept: {
      title: "What is erased and what is kept",
      items: [
        "Erased: your name, e-mail address, phone number, date of birth, addresses, availability, feedback texts, notes, CBR details, messages and your sign-in.",
        "Kept without your details: lessons, payments and invoices, because the school's administration needs them.",
        "Invoices keep the billed name for 7 years, because Dutch tax law requires it.",
        "Backups are kept at most 30 days; after that, the erased data is gone from them too.",
      ],
    },
    timing: "Deleting cannot be undone.",
    privacyLink: "Privacy statement",
    missingContact: "the privacy address in the privacy statement",
  },
  nl: {
    title: "Je account verwijderen",
    done: "Je account is verwijderd. Je persoonsgegevens zijn gewist en je bent uitgelogd.",
    intro: "Je kunt je account zelf verwijderen in de app. Op deze pagina lees je hoe, wat er gewist wordt en wat er bewaard blijft.",
    students: {
      title: "Leerlingen: in de app",
      steps: ["Open de app en log in.", "Ga naar Profiel.", "Scrol naar ‘Mijn account verwijderen’.", "Typ je wachtwoord, vink het vakje aan en tik op ‘Mijn account verwijderen’."],
      after: "Staat er niets meer open, dan worden je gegevens meteen gewist. Staat er nog een les gepland of is er een betaling open, dan leggen we je verzoek vast, laten we je rijschool het weten en wordt je account automatisch gewist zodra er niets meer openstaat (uiterlijk binnen een maand).",
    },
    others: {
      title: "Instructeurs en medewerkers",
      body: "Je account hoort bij je rijschool. Vraag de eigenaar van de rijschool om je uit het team te halen; je kunt dan meteen niet meer inloggen. Eigenaren die willen stoppen, kunnen dat bij ons aangeven via het adres hieronder; alle gegevens van de rijschool worden binnen 30 dagen verwijderd, nadat de rijschool een kopie heeft gekregen.",
    },
    noApp: {
      title: "Zonder de app",
      body: "Kun je niet meer inloggen? Mail je rijschool, of ons via {contact}, vanaf het e-mailadres van je account en vraag om verwijdering. We bevestigen binnen een maand.",
    },
    kept: {
      title: "Wat wordt gewist en wat blijft",
      items: [
        "Gewist: je naam, e-mailadres, telefoonnummer, geboortedatum, adressen, beschikbaarheid, feedbackteksten, notities, CBR-gegevens, berichten en je inlog.",
        "Bewaard zonder jouw gegevens: lessen, betalingen en facturen, omdat de administratie van de rijschool ze nodig heeft.",
        "Op facturen blijft de naam 7 jaar staan, omdat de Nederlandse belastingwet dat vereist.",
        "Back-ups bewaren we hoogstens 30 dagen; daarna zijn de gewiste gegevens ook daaruit verdwenen.",
      ],
    },
    timing: "Verwijderen kan niet ongedaan worden gemaakt.",
    privacyLink: "Privacyverklaring",
    missingContact: "het privacy-adres in de privacyverklaring",
  },
  ar: {
    title: "حذف حسابك",
    done: "تم حذف حسابك. مُسحت بياناتك الشخصية وتم تسجيل خروجك.",
    intro: "يمكنك حذف حسابك بنفسك من داخل التطبيق. توضح هذه الصفحة الطريقة، وما الذي يُمسح وما الذي يُحتفظ به.",
    students: {
      title: "الطلاب: من داخل التطبيق",
      steps: ["افتح التطبيق وسجّل الدخول.", "اذهب إلى الملف الشخصي.", "انزل إلى «حذف حسابي».", "اكتب كلمة المرور، وضع علامة في المربع، ثم اضغط «حذف حسابي»."],
      after: "إذا لم يكن هناك شيء مفتوح، تُمسح بياناتك فوراً. إذا كان هناك درس مخطط أو دفعة مفتوحة، نسجل طلبك ونُبلغ مدرسة القيادة، ويُمسح حسابك تلقائياً بمجرد ألا يبقى شيء مفتوح (خلال شهر واحد على الأكثر).",
    },
    others: {
      title: "المدربون وموظفو المدرسة",
      body: "حسابك تابع لمدرسة القيادة. اطلب من مالك المدرسة إزالتك من الفريق، فيتوقف دخولك فوراً. يمكن لمالكي المدارس الذين يريدون التوقف عن استخدام الخدمة مراسلتنا على العنوان أدناه؛ تُحذف كل بيانات المدرسة خلال 30 يوماً بعد أن تستلم المدرسة نسخة منها.",
    },
    noApp: {
      title: "بدون التطبيق",
      body: "لا تستطيع تسجيل الدخول؟ راسل مدرسة القيادة، أو راسلنا على {contact}، من البريد الإلكتروني المسجل في حسابك واطلب حذفه. نؤكد خلال شهر واحد.",
    },
    kept: {
      title: "ما الذي يُمسح وما الذي يبقى",
      items: [
        "يُمسح: اسمك، بريدك الإلكتروني، رقم هاتفك، تاريخ ميلادك، عناوينك، أوقات توفرك، نصوص الملاحظات على الدروس، الملاحظات الداخلية، بيانات CBR، الرسائل، وبيانات الدخول.",
        "يبقى بدون بياناتك: الدروس والدفعات والفواتير، لأن إدارة المدرسة تحتاجها.",
        "يبقى الاسم على الفواتير 7 سنوات لأن قانون الضرائب الهولندي يفرض ذلك.",
        "نحتفظ بالنسخ الاحتياطية 30 يوماً على الأكثر؛ بعدها تختفي البيانات الممسوحة منها أيضاً.",
      ],
    },
    timing: "لا يمكن التراجع عن الحذف.",
    privacyLink: "بيان الخصوصية",
    missingContact: "عنوان الخصوصية المذكور في بيان الخصوصية",
  },
};
