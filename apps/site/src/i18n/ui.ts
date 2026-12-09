/** Every string on the Home page and the shared chrome, in both languages. */

export type Locale = "ar" | "en";
export const locales: Locale[] = ["ar", "en"];
export const defaultLocale: Locale = "ar";

export interface Ui {
  htmlLang: string;
  name: string;
  switchShort: string;
  skip: string;
  nav: {
    home: string;
    remote: string;
    selfHosting: string;
    privacy: string;
    beta: string;
    pricing: string;
    roadmap: string;
    changelog: string;
  };
  footerNote: string;
  footerSource: string;
  footerContact: string;
  footerTrademark: [string, string];
  footerFeed: string;
  /** Names for the mascots once they react to a touch, hover or key press. */
  mascots: { elephant: string; chick: string; sleepy: string };
  siteDescription: string;
  home: {
    title: string;
    description: string;
    eyebrow: string;
    heading: [string, string];
    intro: string;
    summary: string;
    cta: string;
    how: string;
    features: string[];
    phoneAlt: string;
    waysTitle: string;
    ways: { title: string; text: string; link?: string }[];
    cloud: string;
    soon: string;
    privacyTitle: string;
    privacyIntro: string;
    promises: string[];
    policyLink: string;
    plansTitle: string;
    freeTitle: string;
    freeItems: string[];
    freeNote: string;
    paidTitle: string;
    /** `%price%` marks where the (direction-isolated) price goes. */
    paidLabel: string;
    paidText: string;
    playBadgeAlt: string;
    playBetaNote: string;
    priceNote: string;
    openTitle: string;
    openText: (live: boolean) => string;
    repoLink: string;
    faqTitle: string;
    faq: { q: string; a: string }[];
    betaTitle: string;
    betaText: string;
    betaButton: string;
    betaAccount: string;
    betaStep1: string;
    betaStep2: string;
    betaTestButton: string;
    betaEmailLink: string;
    betaSubject: string;
    betaBody: string;
  };
  guide: { sourceCode: string; repoNote: string; backHome: string };
  notFound: { title: string; description: string; heading: string; text: string; home: string };
  privacy: {
    title: string;
    description: string;
    heading: string;
    lead: string;
    contact: string;
    otherLanguage: string;
  };
}

export const ui: Record<Locale, Ui> = {
  ar: {
    htmlLang: "ar-EG",
    name: "LittleLoop",
    switchShort: "English",
    skip: "روح للمحتوى",
    nav: {
      home: "الرئيسية",
      remote: "ربط تليفون الأهل",
      selfHosting: "السيرفر الخاص",
      privacy: "الخصوصية",
      beta: "جرّب النسخة التجريبية",
      pricing: "الأسعار",
      roadmap: "الخطة",
      changelog: "آخر التحديثات",
    },
    footerNote: "فيديوهات لطفلك من اختيارك. من غير إعلانات.",
    footerSource: "الكود المفتوح",
    footerContact: "تواصل معانا",
    footerTrademark: [
      "Google Play وشعار Google Play وAndroid علامات تجارية لشركة Google LLC. Apple وشعار Apple علامات تجارية لشركة Apple Inc.",
      "تطبيق LittleLoop مش تابع لجوجل ولا لأبل، ومش معتمد منهم.",
    ],
    footerFeed: "تحديثات RSS",
    mascots: { elephant: "سلّم على الفيل", chick: "خلّي الكتكوت يقفز", sleepy: "الفيل النعسان" },
    siteDescription:
      "مكتبة فيديوهات خاصة لطفلك بالمصري والإنجليزي. اختار الفيديوهات اللي يتفرج عليها من غير نت أو إعلانات.",
    home: {
      title: "فيديوهات لطفلك من اختيارك | LittleLoop",
      description:
        "مكتبة فيديوهات خاصة لطفلك بالمصري والإنجليزي. اختار الفيديوهات اللي يتفرج عليها، وشغّلها من غير نت ومن غير إعلانات.",
      eyebrow: "تطبيق أندرويد للأهالي",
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
      phoneAlt:
        "شاشة وضع الأطفال في LittleLoop: ألبومات بصور كبيرة، منها كل الفيديوهات والحيوانات والأرقام",
      waysTitle: "كل عيلة وليها طريقتها",
      ways: [
        {
          title: "على نفس الجهاز",
          text: "جهّز المكتبة على التليفون أو التابلت اللي طفلك هيتفرّج عليه. تقدر تبدأ من غير حساب.",
        },
        {
          title: "من تليفون الأهل",
          text: "اربط تليفونك بجهاز طفلك على واي فاي البيت، وضيف فيديوهات وحدد وقت الفرجة من عندك. المكتبة بتفضل على جهاز الطفل.",
          link: "خطوات الربط",
        },
        {
          title: "على السيرفر بتاعك",
          text: "شغّل سيرفر LittleLoop بنفسك. المكتبة بتفضل على سيرفر إنت أو عيلتك بتديروه، ومعاه لوحة تحكم لأكتر من ولي أمر.",
          link: "دليل السيرفر الخاص",
        },
      ],
      cloud: "السحابة",
      soon: "قريبًا",
      privacyTitle: "مكتبة عيلتك تفضل معاكم",
      privacyIntro: "ده اللي التطبيق بيعمله فعلًا النهارده:",
      promises: [
        "مفيش إعلانات في التطبيق.",
        "مفيش أدوات تتبّع أو إحصائيات في التطبيق.",
        "الفيديوهات بتفضل على أجهزة العيلة أو على السيرفر اللي بتديروه. مبنرفعهاش عندنا.",
        "الطفل يتفرج من غير إيميل أو حساب أو تاريخ ميلاد.",
        "رقم سري للكبار بيحمي المكتبة والإعدادات، وتقدر تحدد وقت لكل قعدة فرجة.",
      ],
      policyLink: "اقرأ سياسة الخصوصية كاملة",
      plansTitle: "ابدأ مجانًا، وافتح كل المزايا بدفعة واحدة.",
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
      paidLabel: "%price% · دفعة واحدة على جوجل بلاي",
      paidText:
        "ولي أمر واحد يدفع مرة واحدة، والحدود بتتشال عن العيلة كلها، على الجهاز المشترك أو مع تليفون الأهل المربوط. ومش اشتراك: بتدفع مرة واحدة بس.",
      playBadgeAlt: "احصل عليه من جوجل بلاي",
      playBetaNote: "نسخة تجريبية مغلقة",
      priceNote: "السعر ده سعر الإطلاق في مصر، والسعر النهائي بتشوفه في جوجل بلاي.",
      openTitle: "كود مفتوح وسيرفر خاص",
      openText: (live) =>
        live
          ? "LittleLoop كود مفتوح. تقدر تبني النسخة الكاملة وتشغّل سيرفر بتاعك. اسم LittleLoop والأيقونة والرسومات بتفضل تبعنا."
          : "LittleLoop هيبقى كود مفتوح. ساعتها تقدر تبني النسخة الكاملة وتشغّل سيرفر بتاعك. اسم LittleLoop والأيقونة والرسومات هتفضل تبعنا.",
      repoLink: "شوف الكود",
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
          q: "إيه الفرق بينه وبين يوتيوب كيدز؟",
          a: "يوتيوب كيدز خدمة بث فيها مكتبة كبيرة من فيديوهات يختارها يوتيوب. LittleLoop مكتبة خاصة مفيهاش غير الفيديوهات اللي إنت ضفتها. مفيش خوارزمية ولا إعلانات ولا فيديوهات مقترحة، والفيديوهات المحفوظة بتشتغل من غير نت.",
        },
        {
          q: "إيه اللي بيحصل لو مدفعتش؟",
          a: "التطبيق بيفضل شغال مجانًا بحدود الخطة المجانية، من غير مدة تجربة. الدفعة الواحدة بتشيل الحدود دي.",
        },
        {
          q: "التطبيق على أندرويد بس؟",
          a: "النهارده أيوه، وبنجرّبه الأول في اختبار مغلق على جوجل بلاي. نسخة آيفون وآيباد جاية بعد كده.",
        },
      ],
      betaTitle: "جرّب LittleLoop على أندرويد",
      betaText: "انضم لمجموعة الاختبار المغلق، وبعدها نزّل LittleLoop من جوجل بلاي.",
      betaButton: "انضم للنسخة التجريبية",
      betaAccount: "انضم بحساب Google اللي بتستخدمه على تليفونك الأندرويد.",
      betaStep1: "انضم لمجموعة الاختبار بتاعتنا على Google Groups",
      betaStep2:
        "بعد ما تنضم، افتح صفحة الاختبار على جوجل بلاي، دوس «أصبح مختبِرًا»، وبعدين نزّل التطبيق.",
      betaTestButton: "افتح صفحة الاختبار",
      betaEmailLink: "أو ابعتلنا إيميل",
      betaSubject: "طلب تجربة LittleLoop",
      betaBody: "إيميل حساب Google على تليفون الأندرويد:\n\nموديل التليفون:\n",
    },
    guide: {
      sourceCode: "الكود المفتوح للمشروع",
      repoNote:
        "الخطوات دي بتستخدم مستودع LittleLoop، وده لسه مش متاح للعامة. LittleLoop هيبقى كود مفتوح، والدليل ده بيشرح إزاي السيرفر الخاص بيشتغل.",
      backHome: "رجوع للرئيسية",
    },
    notFound: {
      title: "الصفحة مش موجودة | LittleLoop",
      description: "الصفحة اللي بتدوّر عليها مش موجودة.",
      heading: "الصفحة مش موجودة",
      text: "ممكن الرابط اتغيّر. ارجع للرئيسية وكمّل من هناك.",
      home: "الرئيسية",
    },
    privacy: {
      title: "سياسة الخصوصية | LittleLoop",
      description:
        "إزاي LittleLoop بيتعامل مع بيانات العيلة: الوضع المحلي، السيرفر الخاص، الشراء من جوجل بلاي ومسح البيانات.",
      heading: "سياسة الخصوصية",
      lead: "دي سياسة خصوصية تطبيق LittleLoop بالمصري، وفيه نسخة كاملة بالإنجليزي كمان.",
      contact: "أي سؤال عن الخصوصية؟ ابعتلنا على",
      otherLanguage: "Read this policy in English",
    },
  },
  en: {
    htmlLang: "en",
    name: "LittleLoop",
    switchShort: "عربي",
    skip: "Skip to content",
    nav: {
      home: "Home",
      remote: "Pair a phone",
      selfHosting: "Self-hosting",
      privacy: "Privacy",
      beta: "Join the beta",
      pricing: "Pricing",
      roadmap: "Roadmap",
      changelog: "Changelog",
    },
    footerNote: "Videos for your child, chosen by you. No ads.",
    footerSource: "Source code",
    footerContact: "Contact",
    footerTrademark: [
      "Google Play, the Google Play logo and Android are trademarks of Google LLC. Apple and the Apple logo are trademarks of Apple Inc.",
      "LittleLoop is not affiliated with or endorsed by Google or Apple.",
    ],
    footerFeed: "Changelog feed",
    mascots: {
      elephant: "Say hi to the elephant",
      chick: "Make the chick hop",
      sleepy: "The sleepy elephant",
    },
    siteDescription:
      "A private video library for little kids in Egyptian Arabic and English. Choose what they watch, with offline playback and no ads.",
    home: {
      title: "LittleLoop | Videos for kids, chosen by you",
      description:
        "A private video library for little kids in Egyptian Arabic and English. Choose what they watch, with offline playback and no ads.",
      eyebrow: "An Android app for parents",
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
      phoneAlt:
        "LittleLoop’s child mode: large illustrated albums for all videos, animals and numbers",
      waysTitle: "Three ways to use LittleLoop",
      ways: [
        {
          title: "On this device",
          text: "Set up the library on the phone or tablet your child watches on. You can get started without an account.",
        },
        {
          title: "A parent’s phone as a remote",
          text: "Pair your phone with your child’s device over home Wi-Fi to add videos and set viewing limits. The library stays on the child’s device.",
          link: "How to pair a phone",
        },
        {
          title: "Your own server",
          text: "Run the LittleLoop server yourself. The library stays on a server you or your family manage, with a dashboard for more than one parent.",
          link: "Self-hosting guide",
        },
      ],
      cloud: "Cloud",
      soon: "Coming soon",
      privacyTitle: "Your library stays with your family",
      privacyIntro: "These promises describe what the app does today:",
      promises: [
        "There are no ads in the app.",
        "There are no analytics or tracking tools in the app.",
        "Videos stay on your family’s devices or on a server you run. We don’t upload them to ours.",
        "A child can watch without an email address, an account or a date of birth.",
        "A parent PIN protects the library and settings, and you can set a time limit for each viewing session.",
      ],
      policyLink: "Read the full privacy policy",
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
      paidLabel: "One-time purchase on Google Play · %price%",
      paidText:
        "One parent pays once and the limits are lifted for the whole household, on a shared device or with a paired parent phone. The unlock is not a subscription.",
      playBadgeAlt: "Get it on Google Play",
      playBetaNote: "Closed beta",
      priceNote:
        "This is the launch price in Egypt. Google Play shows the final price for your region.",
      openTitle: "Open source and self-hosting",
      openText: (live) =>
        live
          ? "LittleLoop is open source. Build the full version from source and run your own server. The LittleLoop name, icon and mascot art stay ours."
          : "LittleLoop will be open source. Then you’ll be able to build the full version and run your own server. The LittleLoop name, icon and mascot art will stay ours.",
      repoLink: "View the source code",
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
          q: "How is it different from YouTube Kids?",
          a: "YouTube Kids is a streaming service with a large catalog of videos that YouTube chooses. LittleLoop is a private library that holds only the videos you add. There is no recommendation algorithm, no ads and no suggested videos, and saved videos play offline.",
        },
        {
          q: "What happens if I don’t pay?",
          a: "The app keeps working for free within the free-tier limits, with no trial period. The one-time payment removes those limits.",
        },
        {
          q: "Is it only for Android?",
          a: "Today, yes. We’re testing it first in a closed beta on Google Play. An iPhone and iPad version is planned.",
        },
      ],
      betaTitle: "Try LittleLoop on Android",
      betaText: "Join the closed beta group, then get LittleLoop from Google Play.",
      betaButton: "Join the beta",
      betaAccount: "Join with the Google account you use on your Android phone.",
      betaStep1: "Join the test group on Google Groups.",
      betaStep2:
        "Once you’re in, open the testing page on Google Play, tap “Become a tester”, then install the app.",
      betaTestButton: "Open the testing page",
      betaEmailLink: "Or email us",
      betaSubject: "LittleLoop beta request",
      betaBody: "Google account email used on the Android phone:\n\nPhone model:\n",
    },
    guide: {
      sourceCode: "The project’s source code",
      repoNote:
        "The steps below use the LittleLoop repository, which isn’t public yet. LittleLoop will be open source, and this guide shows how self-hosting works.",
      backHome: "Back to home",
    },
    notFound: {
      title: "Page not found | LittleLoop",
      description: "The page you’re looking for doesn’t exist.",
      heading: "Page not found",
      text: "The link may have changed. Go back to the home page and carry on from there.",
      home: "Home",
    },
    privacy: {
      title: "Privacy policy | LittleLoop",
      description:
        "How LittleLoop handles your family’s data: Local mode, self-hosted mode, Google Play purchases and deleting your data.",
      heading: "Privacy policy",
      lead: "This is LittleLoop’s privacy policy in English. An Egyptian Arabic version follows the same structure.",
      contact: "Questions about privacy? Email us at",
      otherLanguage: "اقرأ السياسة بالمصري",
    },
  },
};
