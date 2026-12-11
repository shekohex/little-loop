# Google Play listing draft

**This file is the source of truth for the listing text.** `pnpm --filter @littleloop/play-release run listing` turns the fenced blocks below (title, short description, full description and release notes, per language) into `fastlane/metadata/android/<locale>/`, which `fastlane metadata` uploads. Edit here, run the script, commit both. `listing -- --check` fails if the generated files drift from this file or break a Play length limit. The Arabic copy is written in Egyptian, but Play has one Arabic code, `ar` ([Play's language list](https://support.google.com/googleplay/android-developer/answer/3125566): "Arabic – ar", no `ar-EG`), so it is the `ar` listing; English is `en-US`. See [../release.md](../release.md).

The copy describes the existing single-device Local flows. Capture images again on the final store build using fictional profiles and original or licensed media. Exclude beta banners, private details, pairing codes and actual PINs. Use the eight caption ideas with matching en and ar-EG captures. The examples below show the real screens and are capture references.

Google allows up to 30 characters for the title, 80 for the short description and 4,000 for the full description. Metadata must accurately represent the app. Provide localized screenshots for text-heavy captures and keep overlays brief. [Google Play listing field limits](https://support.google.com/googleplay/android-developer/answer/9859152), [Metadata policy](https://support.google.com/googleplay/android-developer/answer/9898842), [Store listing best practices](https://support.google.com/googleplay/android-developer/answer/13393723), [Preview asset requirements](https://support.google.com/googleplay/android-developer/answer/10761833).

## العربية (مصر) · ar-EG

### العنوان

```text
LittleLoop
```

### الوصف القصير

```text
اختار فيديوهات لطفلك يتفرج عليها من غير نت أو إعلانات.
```

### الوصف الكامل

```text
LittleLoop مكتبة فيديوهات خاصة لطفلك. اختار الفيديوهات اللي عندك، رتّبها في ألبومات، وشوفها قبل ما تخليها تظهر في وضع الأطفال.

في وضع الأطفال، طفلك يختار ألبوم من صور كبيرة ويتفرج على فيديو واحد في كل مرة. يقدر يعيد الفيديو أو يسحب عشان يروح للي بعده. اللي بيظهر هو الفيديوهات اللي إنت ضفتها وسمحت بيها. مفيش إعلانات ولا فيديوهات مقترحة.

تقدر تضيف فيديو من الصور أو الملفات على جهازك وتحفظه عشان يشتغل من غير نت. لو بتستخدم نفس الجهاز ليك ولطفلك، تقدر تجهّز المكتبة من غير حساب. الرقم السري للكبار بيحمي المكتبة والإعدادات، وتقدر تحدد وقت لكل قعدة فرجة.

التطبيق مجاني وبدون إعلانات: طفل واحد، ألبوم واحد من عندك، وعشرة فيديوهات في المرة، على جهاز واحد للطفل. الرقم السري وتحديد الوقت والتشغيل من غير نت مجانيين دايمًا. دفعة واحدة بتفتح الحدود دي لبيتك كله: في مصر 199.99 جنيه، وفي باقي البلاد بالسعر اللي بيظهرلك في جوجل بلاي.

التطبيق بالمصري أو بالإنجليزي.
```

### ملاحظات الإصدار

```text
ضيف فيديوهات كتير مرة واحدة، أو شاركهم من أي تطبيق تاني. الأطفال بقى عندهم معرض يختاروا منه أي فيديو، والفيديو اللي بعده بيشتغل لوحده، أو بيتعاد لو اخترت كده من الإعدادات. ولما الطفل يسحب، صوت الفيديو القديم بيقف على طول. ووضع الطفل بقى أصعب في الخروج منه: التطبيق بينبّهك لو سحبة واحدة ممكن تفك التثبيت، وممكن يبقى هو الشاشة الرئيسية في وضع الطفل. قولنا رأيك من الإعدادات.
```

### أفكار لنقط المزايا

- اختار الفيديوهات وشوفها قبل ما تظهر لطفلك.
- رتّب الفيديوهات في ألبومات بصور سهلة الاختيار.
- شغّل الفيديوهات المحفوظة من غير نت ومن غير إعلانات.
- حدّد وقت الفرجة واقفل إعدادات الكبار برقم سري.
- استخدم التطبيق بالمصري أو بالإنجليزي.

## English · en

### Title

```text
LittleLoop
```

### Short description

```text
Choose videos for your child to watch offline, without ads.
```

### Full description

```text
LittleLoop is a private video library for your child. Add clips from your device, put them in albums, and preview them before they appear in child mode.

Your child can pick an illustrated album and watch one video at a time. They can replay a clip or swipe to the next one. They see only the videos you publish. There are no ads or suggested videos.

Add a clip from your photos or files and save it for offline viewing. Set up a library on a shared device without an account. A parent PIN protects the library and settings, and you can set a time limit for each viewing session.

LittleLoop is free and has no ads: one child, one album of your own and ten videos at a time, on one child device. The PIN, time limits and offline playback are always free. One payment unlocks those limits for your whole household: EGP 199.99 in Egypt, and the price Google Play shows you elsewhere.

Use LittleLoop in Egyptian Arabic or English.
```

### Release notes

```text
Add many videos at once, or share several from another app. Kids get a gallery to jump to any video, and the next video now plays by itself, or repeats if you choose that in Settings. Swiping stops the old video's sound right away. Child mode is harder to leave: the app warns you when one swipe could unpin it, and it can be the Home screen in child mode. Tell us what you think from Settings.
```

### Feature bullet ideas

- Choose and preview videos before your child sees them.
- Organize clips in illustrated albums.
- Play saved videos offline with no ads.
- Set viewing limits and protect parent settings with a PIN.
- Switch between Egyptian Arabic and English.

**Free tier and unlock (store build), now in the full description above.** LittleLoop is free with no ads: one child, one album of your own and ten videos at a time, on one child device, with the PIN, time limits and offline playback always free. One payment unlocks the whole household. Say this in the listing in plain words, with the Egypt price taken from Play Console (EGP 199.99 at launch), and do not mention a link importer: the Play build has none.

## Eight phone screenshots to capture

| #   | Capture                                                                                                                                                                   | English caption                 | كابشن بالمصري                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | -------------------------------------- |
| 1   | Child album picker with two demo albums and All Videos. [Existing screen](../screenshots/local-single-device/38-child-albums.png)                                         | A library of videos you picked  | مكتبة فيها الفيديوهات اللي إنت اخترتها |
| 2   | Portrait child player on a licensed or original animal clip. [Existing screen](../screenshots/local-single-device/39-feed-1.png)                                          | One video at a time             | فيديو واحد في كل مرة                   |
| 3   | Local playback with airplane-mode indicator visible. Capture the actual player and status bar. [Existing screen](../screenshots/local-single-device/60-airplane-play.png) | Saved videos play offline       | الفيديوهات المحفوظة بتشتغل من غير نت   |
| 4   | Parent's Add video screen with the photo and file choices. [Existing screen](../screenshots/local-single-device/08-add-video.png)                                         | Add a clip from your device     | ضيف فيديو من جهازك                     |
| 5   | Publish screen with a demo title and a selected album. [Existing screen](../screenshots/local-single-device/13-publish.png)                                               | You decide what your child sees | إنت اللي بتحدد طفلك يشوف إيه           |
| 6   | Parent album editor with a short ordered list. [Existing screen](../screenshots/local-single-device/35-reordered.png)                                                     | Put clips in the order you want | رتّب الفيديوهات زي ما تحب               |
| 7   | Viewing time settings showing the available session lengths. [Existing screen](../screenshots/local-single-device/47-limit-options.png)                                   | Set a viewing time limit        | حدّد وقت الفرجة                         |
| 8   | Parent unlock screen before any digits are entered. [Existing screen](../screenshots/local-single-device/41-pin-gate.png)                                                 | A PIN for the grown-up settings | رقم سري لإعدادات الكبار                 |

## Search terms for copy research

Use these as themes for natural copy. Avoid publishing a keyword block or lookalike brand terms. [Google Play metadata policy](https://support.google.com/googleplay/android-developer/answer/9898842).

- **ar-EG:** فيديوهات أطفال من غير نت، مكتبة فيديوهات للأطفال، فيديوهات أطفال من غير إعلانات، ألبومات فيديو للأطفال، تحديد وقت الفرجة، فيديوهات من اختيار الأهل، مشغل فيديو للأطفال بالمصري.
- **en:** offline kids video player, private video library for kids, parent-curated videos, ad-free kids video player, video albums for kids, kids viewing time limits, Egyptian Arabic kids app.
