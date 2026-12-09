/**
 * Copy for the newer pages and sections: how it works, pricing, roadmap, changelog, store
 * buttons, ratings and quotes. Same rules as ui.ts: Egyptian Arabic and English side by side.
 */
import type { Locale } from "./ui.ts";

export interface Extra {
  how: { title: string; steps: { title: string; text: string; alt: string }[] };
  stores: {
    label: string;
    play: string;
    apple: string;
    soon: string;
    getPlay: string;
    appleSoon: string;
  };
  ratings: {
    title: string;
    googlePlay: string;
    appStore: string;
    /** `%score%` and `%count%` mark where the numbers go. */
    summary: string;
    aria: (store: string, score: string, count: string) => string;
  };
  quotes: { title: string };
  pricing: {
    title: string;
    description: string;
    eyebrow: string;
    heading: string;
    lead: string;
    priceLabel: string;
    priceSub: string;
    priceNote: string;
    tableCaption: string;
    feature: string;
    free: string;
    unlocked: string;
    limits: { name: string; free: string; unlocked: string; note?: string }[];
    alwaysTitle: string;
    always: string[];
    yes: string;
    no: string;
    unlimited: string;
    notSubscription: string;
    getTitle: string;
    getText: string;
    faqTitle: string;
    faq: { q: string; a: string }[];
    productName: string;
    productDescription: string;
    freeOfferName: string;
  };
  roadmap: {
    title: string;
    description: string;
    heading: string;
    lead: string;
    note: string;
    status: Record<"now" | "next" | "later" | "done", string>;
    statusHint: Record<"now" | "next" | "later" | "done", string>;
    feedback: string;
  };
  changelog: {
    title: string;
    description: string;
    heading: string;
    lead: string;
    feed: string;
    feedTitle: string;
    versionLabel: string;
  };
}

export const extra: Record<Locale, Extra> = {
  ar: {
    how: {
      title: "إزاي بيشتغل",
      steps: [
        {
          title: "ضيف الفيديو",
          text: "اختار فيديو من الصور أو الملفات اللي على تليفونك، واكتب له اسم.",
          alt: "شاشة إضافة فيديو في LittleLoop: اختيار من الصور أو من الملفات",
        },
        {
          title: "حطه في ألبوم وانشره",
          text: "رتّب الفيديوهات في ألبومات. طفلك مش هيشوف غير اللي إنت تنشره.",
          alt: "شاشة إعدادات النشر في LittleLoop: اختيار الألبوم اللي هيظهر فيه الفيديو",
        },
        {
          title: "طفلك يتفرج",
          text: "بيختار ألبوم ويتفرج على فيديو واحد في كل مرة، حتى من غير نت لو الفيديو محفوظ.",
          alt: "شاشة تشغيل الفيديو في وضع الأطفال في LittleLoop",
        },
      ],
    },
    stores: {
      label: "حمّل التطبيق",
      play: "Google Play",
      apple: "App Store",
      soon: "قريبًا",
      getPlay: "حمّل LittleLoop من Google Play",
      appleSoon: "نسخة App Store قريبًا",
    },
    ratings: {
      title: "تقييمات الأهالي",
      googlePlay: "Google Play",
      appStore: "App Store",
      summary: "%score% من 5 · %count% تقييم",
      aria: (store, score, count) => `تقييم ${store}: ${score} من 5، من ${count} تقييم`,
    },
    quotes: { title: "كلام أهالي" },
    pricing: {
      title: "الأسعار | LittleLoop",
      description:
        "LittleLoop مجاني لطفل واحد، ودفعة واحدة على جوجل بلاي بتفتح كل المزايا لبيتك كله. مش اشتراك.",
      eyebrow: "الأسعار",
      heading: "ابدأ مجانًا. افتح كل حاجة بدفعة واحدة.",
      lead: "التطبيق شغال مجانًا من غير مدة تجربة ومن غير إعلانات. لو احتجت أكتر من طفل أو ألبوم أو جهاز، دفعة واحدة بتشيل الحدود عن العيلة كلها.",
      priceLabel: "فتح المزايا للعيلة",
      priceSub: "دفعة واحدة على جوجل بلاي، مش اشتراك",
      priceNote: "ده سعر الإطلاق في مصر. جوجل بلاي بيعرض السعر النهائي حسب بلدك.",
      tableCaption: "الفرق بين الخطة المجانية والفتح بدفعة واحدة",
      feature: "المزايا",
      free: "مجاني",
      unlocked: "بعد الفتح",
      limits: [
        { name: "ملفات الأطفال", free: "طفل واحد", unlocked: "على قد ما تحب" },
        { name: "أجهزة الفرجة للأطفال", free: "جهاز واحد", unlocked: "على قد ما تحب" },
        {
          name: "ألبومات من تصميمك",
          free: "ألبوم واحد",
          unlocked: "على قد ما تحب",
          note: "الألبومات الجاهزة مش بتتحسب.",
        },
        { name: "الفيديوهات المحفوظة", free: "10 فيديوهات في المرة", unlocked: "على قد ما تحب" },
      ],
      alwaysTitle: "متاح مجانًا دايمًا",
      always: [
        "رقم سري للكبار",
        "حدود وقت الفرجة",
        "إضافة فيديوهات",
        "تشغيل الفيديوهات من غير نت",
        "من غير إعلانات",
      ],
      yes: "متاح",
      no: "مش متاح",
      unlimited: "من غير حدود",
      notSubscription: "دفعة واحدة على جوجل بلاي، مش اشتراك",
      getTitle: "جاهز تبدأ؟",
      getText:
        "حمّل التطبيق مجانًا. الفتح بدفعة واحدة بيتم من جوجل بلاي جوه التطبيق، في شاشة الكبار المحمية بالرقم السري.",
      faqTitle: "أسئلة عن الدفع",
      faq: [
        {
          q: "غيّرت التليفون. هستعيد اللي دفعته إزاي؟",
          a: "نزّل LittleLoop على التليفون الجديد وسجّل دخول جوجل بلاي بنفس حساب Google اللي دفعت بيه. افتح شاشة فتح المزايا من إعدادات الكبار واختار «أنا دفعت قبل كده»، وجوجل بلاي هيدوّر على مشترياتك.",
        },
        {
          q: "إزاي أسترجع فلوسي؟",
          a: "الدفع بيتم عن طريق جوجل بلاي، فطلبات الاسترداد بتتقدم له وبتتعامل حسب سياسة الاسترداد بتاعته. لو حصل استرداد، الحدود المجانية بتسري على اللي هتضيفه بعد كده، ومفيش حاجة ضفتها قبل كده بتتمسح.",
        },
        {
          q: "لو فيه ولي أمر تاني في نفس البيت، هيدفع تاني؟",
          a: "لأ. دفعة واحدة بتفتح المزايا للبيت كله: على الجهاز المشترك، ومع تليفون الأهل المربوط، ولكل ولي أمر على نفس السيرفر الخاص.",
        },
        {
          q: "أجهزة الأطفال بتتدفع؟",
          a: "لأ. مفيش دفع على كل جهاز. جهاز الطفل بيشغّل اللي جهّزه ولي الأمر، والدفع بيتم مرة واحدة من ولي الأمر. في الخطة المجانية فيه جهاز طفل واحد شغال، والفتح بيشيل الحد ده.",
        },
        {
          q: "لو بشغّل السيرفر الخاص، فيه تطبيق مختلف؟",
          a: "لأ. العيلات اللي بتستخدم السيرفر الخاص بتاخد نفس التطبيق من جوجل بلاي، بنفس الخطة المجانية ونفس الفتح بدفعة واحدة. مفيش رسوم على السيرفر نفسه.",
        },
        {
          q: "إيه اللي بيحصل لو مدفعتش؟",
          a: "التطبيق بيفضل شغال مجانًا بحدود الخطة المجانية، من غير مدة تجربة ومن غير تاريخ انتهاء. الرقم السري وحدود الوقت وإضافة الفيديوهات والتشغيل من غير نت متاحين مجانًا دايمًا.",
        },
        {
          q: "هو اشتراك؟",
          a: "لأ. دفعة واحدة بس، ومفيش تجديد ولا خصم تاني.",
        },
      ],
      productName: "LittleLoop: فتح المزايا للعيلة",
      productDescription:
        "دفعة واحدة على جوجل بلاي بتشيل حدود الخطة المجانية (طفل واحد وجهاز واحد وألبوم واحد و10 فيديوهات) عن العيلة كلها.",
      freeOfferName: "الخطة المجانية",
    },
    roadmap: {
      title: "الخطة | LittleLoop",
      description: "اللي خلصناه في LittleLoop، واللي شغالين عليه، واللي جاي بعد كده.",
      heading: "الخطة",
      lead: "ده اللي خلصناه واللي ناويين نعمله، مكتوب بصراحة.",
      note: "دي خطة مش وعود بمواعيد. ممكن تتغيّر حسب اللي بنتعلمه من الأهالي.",
      status: { now: "دلوقتي", next: "الجاي", later: "بعد كده", done: "خلصنا" },
      statusHint: {
        now: "بنشتغل عليه دلوقتي",
        next: "الخطوة اللي بعد كده",
        later: "أفكار لسه مش أكيدة",
        done: "موجود فعلًا في التطبيق",
      },
      feedback: "عندك اقتراح؟ ابعتلنا على",
    },
    changelog: {
      title: "آخر التحديثات | LittleLoop",
      description: "إيه الجديد في كل نسخة من LittleLoop.",
      heading: "آخر التحديثات",
      lead: "إيه الجديد في كل نسخة من LittleLoop، من الأحدث للأقدم.",
      feed: "اشترك بالـ RSS",
      feedTitle: "LittleLoop: آخر التحديثات",
      versionLabel: "نسخة",
    },
  },
  en: {
    how: {
      title: "How it works",
      steps: [
        {
          title: "Add a video",
          text: "Pick a clip from your photos or files and give it a name.",
          alt: "LittleLoop’s Add a video screen: choose from photos or from files",
        },
        {
          title: "Put it in an album and publish",
          text: "Sort videos into albums. Your child only sees what you publish.",
          alt: "LittleLoop’s publish settings: choose which albums the video appears in",
        },
        {
          title: "Your child watches",
          text: "They pick an album and watch one video at a time, even offline when it is saved.",
          alt: "LittleLoop’s child mode playing a video",
        },
      ],
    },
    stores: {
      label: "Get the app",
      play: "Google Play",
      apple: "App Store",
      soon: "Coming soon",
      getPlay: "Get LittleLoop on Google Play",
      appleSoon: "App Store version coming soon",
    },
    ratings: {
      title: "What parents rate us",
      googlePlay: "Google Play",
      appStore: "App Store",
      summary: "%score% out of 5 · %count% ratings",
      aria: (store, score, count) => `${store} rating: ${score} out of 5, from ${count} ratings`,
    },
    quotes: { title: "What parents say" },
    pricing: {
      title: "Pricing | LittleLoop",
      description:
        "LittleLoop is free for one child. One payment on Google Play unlocks everything for your whole household. Not a subscription.",
      eyebrow: "Pricing",
      heading: "Start free. Unlock once.",
      lead: "The app works for free with no trial period and no ads. If you need more children, albums or devices, one payment lifts the limits for the whole household.",
      priceLabel: "Household unlock",
      priceSub: "One-time purchase on Google Play, not a subscription",
      priceNote:
        "This is the launch price in Egypt. Google Play shows the final price for your region.",
      tableCaption: "Free tier compared with the one-time unlock",
      feature: "What you get",
      free: "Free",
      unlocked: "Unlocked",
      limits: [
        { name: "Child profiles", free: "1 child", unlocked: "As many as you like" },
        { name: "Child playback devices", free: "1 device", unlocked: "As many as you like" },
        {
          name: "Albums of your own",
          free: "1 album",
          unlocked: "As many as you like",
          note: "The starter albums don’t count.",
        },
        { name: "Stored videos", free: "10 at a time", unlocked: "As many as you like" },
      ],
      alwaysTitle: "Always free",
      always: [
        "Parent PIN",
        "Viewing time limits",
        "Adding your own videos",
        "Offline playback of saved videos",
        "No ads",
      ],
      yes: "Included",
      no: "Not included",
      unlimited: "No limits",
      notSubscription: "One-time purchase on Google Play, not a subscription",
      getTitle: "Ready to start?",
      getText:
        "Get the app for free. The one-time unlock is bought from Google Play inside the app, on the parent screen behind your PIN.",
      faqTitle: "Questions about paying",
      faq: [
        {
          q: "I got a new phone. How do I restore my purchase?",
          a: "Install LittleLoop on the new phone and sign in to Google Play with the same Google account you paid with. Open the unlock screen in the parent settings and choose “I already paid”. Google Play looks up your purchases.",
        },
        {
          q: "How do I get a refund?",
          a: "The payment is made through Google Play, so refund requests go to Google Play and follow its refund policy. After a refund the free limits apply to anything new you add, and nothing you added before is deleted.",
        },
        {
          q: "Does a second parent in my household pay again?",
          a: "No. One payment unlocks the whole household: on a shared device, with a paired parent phone, and for every parent on the same self-hosted server.",
        },
        {
          q: "Do child devices cost anything?",
          a: "No. You never pay per device. A child device plays what a parent set up, and the one payment is made by a parent. The free tier has one active child device, and the unlock removes that limit.",
        },
        {
          q: "I run my own server. Is it a different app?",
          a: "No. Self-hosted families get the same app from Google Play, with the same free tier and the same one-time unlock. We don’t charge for the server itself.",
        },
        {
          q: "What happens if I never pay?",
          a: "The app keeps working for free within the free-tier limits, with no trial period and no expiry date. The parent PIN, time limits, adding videos and offline playback are always free.",
        },
        {
          q: "Is it a subscription?",
          a: "No. It is one payment, with no renewal and no further charges.",
        },
      ],
      productName: "LittleLoop household unlock",
      productDescription:
        "A one-time purchase on Google Play that lifts the free-tier limits (one child, one device, one album and 10 videos) for the whole household.",
      freeOfferName: "Free tier",
    },
    roadmap: {
      title: "Roadmap | LittleLoop",
      description: "What LittleLoop has done, what we are working on and what comes later.",
      heading: "Roadmap",
      lead: "What we have finished and what we plan to do, written plainly.",
      note: "This is a plan, not a promise of dates. It can change as we learn from parents.",
      status: { now: "Now", next: "Next", later: "Later", done: "Done" },
      statusHint: {
        now: "Being worked on today",
        next: "The step after that",
        later: "Ideas that are not certain yet",
        done: "Already in the app",
      },
      feedback: "Have a suggestion? Email us at",
    },
    changelog: {
      title: "Changelog | LittleLoop",
      description: "What is new in each LittleLoop release.",
      heading: "Changelog",
      lead: "What is new in each LittleLoop release, newest first.",
      feed: "Subscribe with RSS",
      feedTitle: "LittleLoop changelog",
      versionLabel: "Version",
    },
  },
};
