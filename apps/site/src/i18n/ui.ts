/** Every string on the Home page and the shared chrome, in both languages. */

export type Locale = "ar" | "en";
export const locales: Locale[] = ["ar", "en"];
export const defaultLocale: Locale = "ar";

export interface Ui {
  htmlLang: string;
  name: string;
  switchLabel: string;
  switchShort: string;
  skip: string;
  nav: { home: string; remote: string; selfHosting: string; privacy: string; beta: string };
  footerNote: string;
  footerSource: string;
  footerContact: string;
  siteDescription: string;
  home: {
    title: string;
    description: string;
    heading: [string, string];
    intro: string;
    summary: string;
    cta: string;
    how: string;
    features: string[];
    sceneAlt: string;
    waysTitle: string;
    ways: { title: string; text: string; link?: string; alt: string }[];
    cloud: string;
    soon: string;
    cloudAlt: string;
    privacyTitle: string;
    privacyIntro: string;
    promises: string[];
    policyLink: string;
    privacyAlt: string;
    plansTitle: string;
    freeTitle: string;
    freeItems: string[];
    freeNote: string;
    paidTitle: string;
    paidLabel: (price: string) => string;
    paidText: string;
    playLink: string;
    playPending: string;
    priceNote: string;
    openTitle: string;
    openText: string;
    repoLink: string;
    repoPending: string;
    faqTitle: string;
    faq: { q: string; a: string }[];
    betaTitle: string;
    betaText: string;
    betaButton: string;
    betaSubject: string;
    betaPending: string;
  };
  guide: { sourceCode: string; sourcePending: string; backHome: string };
  privacy: {
    title: string;
    description: string;
    heading: string;
    lead: string;
    draftNotice: (open: number) => string;
    otherLanguage: string;
  };
}

export const ui: Record<Locale, Ui> = {
  ar: {
    htmlLang: "ar-EG",
    name: "LittleLoop",
    switchLabel: "Switch to English",
    switchShort: "English",
    skip: "روح للمحتوى",
    nav: {
      home: "الرئيسية",
      remote: "ربط تليفون الأهل",
      selfHosting: "السيرفر الخاص",
      privacy: "الخصوصية",
      beta: "جرّب النسخة التجريبية",
    },
    footerNote: "فيديوهات لطفلك من اختيارك. من غير إعلانات.",
    footerSource: "الكود المفتوح",
    footerContact: "تواصل معانا",
    siteDescription:
      "مكتبة فيديوهات خاصة لطفلك بالمصري والإنجليزي. اختار الفيديوهات اللي يتفرج عليها من غير نت أو إعلانات.",
    home: {
      title: "LittleLoop | فيديوهات لطفلك من اختيارك",
      description:
        "مكتبة فيديوهات خاصة لطفلك بالمصري والإنجليزي. اختار الفيديوهات اللي يتفرج عليها، وشغّلها من غير نت ومن غير إعلانات.",
      heading: ["فيديوهات لطفلك.", "إنت اللي بتختارها."],
      intro: "مكتبة فيديوهات خاصة للأطفال الصغيرين، بالمصري والإنجليزي.",
      summary:
        "ضيف فيديوهات من الصور أو الملفات، ورتّبها في ألبومات. طفلك يتفرّج على اللي إنت سمحت بيه بس، حتى من غير نت.",
      cta: "جرّب النسخة التجريبية",
      how: "شوف طرق الاستخدام",
      features: [
        "الفيديوهات من اختيارك",
        "الفيديوهات المحفوظة بتشتغل من غير نت",
        "مفيش إعلانات ولا فيديوهات مقترحة",
      ],
      sceneAlt: "فيل LittleLoop الأخضر بيرفع خرطومه المدور، وجنبه كتكوت أصفر",
      waysTitle: "كل عيلة وليها طريقتها",
      ways: [
        {
          title: "على نفس الجهاز",
          text: "جهّز المكتبة على الموبايل أو التابلت اللي طفلك هيتفرّج عليه. تقدر تبدأ من غير حساب.",
          alt: "فيل أخضر قاعد في وضع الأطفال، مستني أول ألبوم",
        },
        {
          title: "من تليفون الأهل",
          text: "اربط تليفونك بجهاز طفلك على واي فاي البيت، وضيف فيديوهات وحدد وقت الفرجة من عندك. المكتبة بتفضل على جهاز الطفل.",
          link: "خطوات الربط",
          alt: "تليفونين أندرويد بيتبادلوا إشارة على واي فاي البيت",
        },
        {
          title: "على السيرفر بتاعك",
          text: "شغّل سيرفر LittleLoop بنفسك. المكتبة بتفضل على سيرفر إنت أو عيلتك بتديروه، ومعاه لوحة تحكم لأكتر من ولي أمر.",
          link: "دليل السيرفر الخاص",
          alt: "تروس ملونة وكتكوت بيساعد في الضبط",
        },
      ],
      cloud: "السحابة",
      soon: "قريبًا",
      cloudAlt: "سحابة صغيرة نايمة",
      privacyTitle: "مكتبة عيلتك تفضل معاكم",
      privacyIntro: "اللي بنوعد بيه هو اللي التطبيق بيعمله النهارده:",
      promises: [
        "مفيش إعلانات في التطبيق.",
        "مبنستخدمش أدوات إحصائيات عشان نتتبع استخدامك أو استخدام طفلك للتطبيق.",
        "الفيديوهات بتفضل على أجهزة العيلة أو على السيرفر اللي بتديروه. مبنرفعهاش عندنا.",
        "الطفل يتفرج من غير إيميل أو حساب أو تاريخ ميلاد.",
        "رقم سري للكبار بيحمي المكتبة والإعدادات، وحد لوقت كل قعدة فرجة.",
      ],
      policyLink: "اقرأ سياسة الخصوصية كاملة",
      privacyAlt: "فيل أخضر نايم، هادي",
      plansTitle: "ابدأ مجانًا. وافتح المزايا بدفعة واحدة.",
      freeTitle: "الخطة المجانية",
      freeItems: [
        "ملف لطفل واحد",
        "جهاز واحد للفرجة",
        "ألبوم واحد من تصميمك",
        "10 فيديوهات في المكتبة في نفس الوقت",
      ],
      freeNote:
        "الرقم السري وحدود وقت الفرجة وتشغيل الفيديوهات المحفوظة من غير نت متاحين مجانًا دايمًا، ومفيش إعلانات في أي خطة.",
      paidTitle: "فتح المزايا للعيلة",
      paidLabel: (price) => `دفعة واحدة على Google Play · ${price}`,
      paidText:
        "ولي أمر واحد يدفع مرة واحدة، والحدود بتتشال عن العيلة كلها، على الجهاز المشترك أو مع تليفون الأهل المربوط. والفتح ده مش اشتراك.",
      playLink: "افتح LittleLoop على Google Play",
      playPending: "رابط Google Play هيتضاف قريب",
      priceNote: "السعر ده سعر الإطلاق في مصر، والسعر النهائي بتشوفه في Google Play.",
      openTitle: "كود مفتوح وسيرفر خاص",
      openText:
        "تقدر تبني النسخة الكاملة من الكود وتشغّل LittleLoop على سيرفر بتاعك. اسم LittleLoop والأيقونة والرسومات بتفضل تبعنا.",
      repoLink: "شوف الكود",
      repoPending: "رابط الكود لسه هيتضاف",
      faqTitle: "أسئلة بتتكرر",
      faq: [
        {
          q: "LittleLoop بييجي مع فيديوهات جاهزة؟",
          a: "لأ. إنت بتضيف فيديوهات من الصور أو الملفات عندك، وطفلك بيشوف بس اللي إنت اخترت تنشره.",
        },
        {
          q: "طفلي هيشوف فيديوهات مقترحة أو إعلانات؟",
          a: "لأ. مفيش إعلانات ولا فيديوهات مقترحة. الطفل بيختار ألبوم ويتفرج على فيديو واحد في كل مرة.",
        },
        {
          q: "ينفع يتفرّج من غير نت؟",
          a: "أيوه. الفيديوهات المحفوظة على جهاز الفرجة بتشتغل من غير إنترنت.",
        },
        {
          q: "لازم أعمل حساب؟",
          a: "لأ، لو هتستخدمه على جهاز واحد أو تربط تليفونك بجهاز الطفل على واي فاي البيت. تسجيل الدخول بحساب Google مطلوب بس في وضع السيرفر الخاص.",
        },
        {
          q: "أقدر أحدد وقت الفرجة؟",
          a: "أيوه. من إعدادات الكبار المحمية برقم سري، تقدر تحدد وقت لكل قعدة فرجة.",
        },
        {
          q: "إيه اللي بيحصل لو مدفعتش؟",
          a: "التطبيق بيفضل شغال مجانًا بحدود الخطة المجانية، من غير مدة تجربة. الدفعة الواحدة بتشيل الحدود دي.",
        },
        {
          q: "التطبيق على أندرويد بس؟",
          a: "النهارده أيوه، وبنجرّبه الأول في اختبار مغلق على Google Play.",
        },
      ],
      betaTitle: "جرّب LittleLoop على أندرويد",
      betaText: "ابعتلنا إيميل لو حابب تشارك في الاختبار المغلق على Google Play.",
      betaButton: "ابعت إيميل للتسجيل",
      betaSubject: "عايز أجرّب LittleLoop",
      betaPending: "العنوان ده مؤقت لحد ما يتضاف إيميل التسجيل الفعلي.",
    },
    guide: {
      sourceCode: "الكود المفتوح للمشروع",
      sourcePending: "رابط الكود لسه هيتضاف.",
      backHome: "رجوع للرئيسية",
    },
    privacy: {
      title: "سياسة الخصوصية | LittleLoop",
      description:
        "إزاي LittleLoop بيتعامل مع بيانات العيلة: الوضع المحلي، السيرفر الخاص، الشراء من Google Play ومسح البيانات.",
      heading: "سياسة الخصوصية",
      lead: "دي سياسة الخصوصية بتاعة تطبيق LittleLoop بالمصري. النص الإنجليزي ليه نسخة كاملة كمان.",
      draftNotice: (open) =>
        `مسودة: لسه فيه ${open} خانة لازم صاحب المشروع يملاها قبل النشر. هي الخانات المعلّمة بالأصفر.`,
      otherLanguage: "Read this policy in English",
    },
  },
  en: {
    htmlLang: "en",
    name: "LittleLoop",
    switchLabel: "التبديل إلى العربية",
    switchShort: "عربي",
    skip: "Skip to content",
    nav: {
      home: "Home",
      remote: "Pair a phone",
      selfHosting: "Self-hosting",
      privacy: "Privacy",
      beta: "Join the beta",
    },
    footerNote: "Videos for your child, chosen by you. No ads.",
    footerSource: "Source code",
    footerContact: "Contact",
    siteDescription:
      "A private video library for little kids in Egyptian Arabic and English. Choose what they watch, with offline playback and no ads.",
    home: {
      title: "LittleLoop | Videos for kids, chosen by you",
      description:
        "A private video library for little kids in Egyptian Arabic and English. Choose what they watch, with offline playback and no ads.",
      heading: ["Videos for kids.", "Chosen by you."],
      intro: "A private video library for little kids, in Egyptian Arabic and English.",
      summary:
        "Add clips from your photos or files and sort them into albums. Your child watches only the videos you approve, even offline.",
      cta: "Join the beta",
      how: "See how it works",
      features: [
        "Only videos you choose",
        "Saved videos play offline",
        "No ads or suggested videos",
      ],
      sceneAlt: "LittleLoop’s mint-green elephant raises its curled trunk beside a yellow chick",
      waysTitle: "Three ways to use LittleLoop",
      ways: [
        {
          title: "On this device",
          text: "Set up the library on the phone or tablet your child watches on. You can get started without an account.",
          alt: "A green elephant sitting in child mode, waiting for its first album",
        },
        {
          title: "A parent’s phone as a remote",
          text: "Pair your phone with your child’s device over home Wi-Fi to add videos and set viewing limits. The library stays on the child’s device.",
          link: "How to pair a phone",
          alt: "Two phones swapping a signal over home Wi-Fi",
        },
        {
          title: "Your own server",
          text: "Run the LittleLoop server yourself. The library stays on a server you or your family manage, with a dashboard for more than one parent.",
          link: "Self-hosting guide",
          alt: "Coloured gears and a chick helping with the setup",
        },
      ],
      cloud: "Cloud",
      soon: "Coming soon",
      cloudAlt: "A small sleeping cloud",
      privacyTitle: "Your library stays with your family",
      privacyIntro: "These promises describe what the app does today:",
      promises: [
        "There are no ads in the app.",
        "We don’t use analytics to track how you or your child use the app.",
        "Videos stay on your family’s devices or on a server you run. We don’t upload them to ours.",
        "A child can watch without an email address, an account or a date of birth.",
        "A parent PIN protects the library and settings, and you can set a time limit for each viewing session.",
      ],
      policyLink: "Read the full privacy policy",
      privacyAlt: "A calm sleeping green elephant",
      plansTitle: "Start free. Unlock with one payment.",
      freeTitle: "Free tier",
      freeItems: [
        "One child profile",
        "One child playback device",
        "One album of your own",
        "10 stored videos at a time",
      ],
      freeNote:
        "The parent PIN, viewing time limits and offline playback for saved videos are always free, and no plan has ads.",
      paidTitle: "Household unlock",
      paidLabel: (price) => `One-time purchase on Google Play · ${price}`,
      paidText:
        "One parent pays once and the limits are lifted for the whole household, on a shared device or with a paired parent phone. The unlock is not a subscription.",
      playLink: "Open LittleLoop on Google Play",
      playPending: "The Google Play link is coming soon",
      priceNote:
        "This is the launch price in Egypt. Google Play shows the final price for your region.",
      openTitle: "Open source and self-hosting",
      openText:
        "Build the full version from source and run LittleLoop on your own server. The LittleLoop name, icon and mascot art stay ours.",
      repoLink: "View the source code",
      repoPending: "The source code link is coming soon",
      faqTitle: "Frequently asked questions",
      faq: [
        {
          q: "Does LittleLoop come with videos?",
          a: "No. You add videos from your own photos or files, and your child sees only the clips you choose to publish.",
        },
        {
          q: "Will my child see suggested videos or ads?",
          a: "No. There are no ads and no suggested videos. A child picks an album and watches one video at a time.",
        },
        {
          q: "Can my child watch offline?",
          a: "Yes. Videos saved on the playback device work without an internet connection.",
        },
        {
          q: "Do I need an account?",
          a: "Not for one shared device, or for pairing your phone with your child’s device over home Wi-Fi. A Google sign-in is needed only in self-hosted mode.",
        },
        {
          q: "Can I set a viewing time limit?",
          a: "Yes. In the PIN-protected parent settings you can set a time limit for each viewing session.",
        },
        {
          q: "What happens if I don’t pay?",
          a: "The app keeps working for free within the free-tier limits, with no trial period. The one-time payment removes those limits.",
        },
        {
          q: "Is it only for Android?",
          a: "Today, yes. We’re testing it first in a closed beta on Google Play.",
        },
      ],
      betaTitle: "Try LittleLoop on Android",
      betaText: "Email us to ask to join the closed beta on Google Play.",
      betaButton: "Email to sign up",
      betaSubject: "LittleLoop beta sign-up",
      betaPending: "This address is a placeholder until the real sign-up email is added.",
    },
    guide: {
      sourceCode: "The project’s source code",
      sourcePending: "The source code link is coming soon.",
      backHome: "Back to home",
    },
    privacy: {
      title: "Privacy policy | LittleLoop",
      description:
        "How LittleLoop handles your family’s data: Local mode, self-hosted mode, Google Play purchases and deleting your data.",
      heading: "Privacy policy",
      lead: "This is LittleLoop’s privacy policy in English. An Egyptian Arabic version follows the same structure.",
      draftNotice: (open) =>
        `Draft: ${open} field${open === 1 ? "" : "s"} still need the owner’s details before publication. They are highlighted in yellow.`,
      otherLanguage: "اقرأ السياسة بالمصري",
    },
  },
};
