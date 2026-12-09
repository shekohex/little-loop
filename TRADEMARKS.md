# Trademarks and brand art

LittleLoop's **code** is open source under the [AGPL-3.0-or-later](LICENSE). Its **brand** is
not. This file says what the brand is, why it is kept apart, and what you may and may not do
with it.

## Why

Parents trust LittleLoop with their children's videos. The name, the icon and the two
mascots are how a parent recognises the real app, in a store and on a phone. If a lookalike
app, with a different owner and different rules, used the same name and art, a family
could install it believing it was this one. Keeping the brand separate protects them.

It also keeps the project paid for. The Play and App Store builds are how LittleLoop is funded,
and they are the convenient route for most families.

None of this limits what you can do with the code. Run it, change it, learn from it, fork it,
build it and publish the result, as the AGPL allows. Just give your version its own name and look.

## What is covered

All rights are reserved for:

- the **LittleLoop** name and the wordmark;
- the **logo** and the **app icon**, with its adaptive and PWA variants;
- the **mascots**, the elephant and the chick, in every pose and expression;
- **all other artwork** made for LittleLoop: the illustrations, album artwork, avatars, empty
  and error-state art, sprite packs, demo thumbnails, store art, screenshots and the Open Graph
  images.

In this repository that art is in:

- `design-handoff/LittleLoop/assets/` (see [LICENSE-ASSETS.md](design-handoff/LittleLoop/LICENSE-ASSETS.md)) and `design-handoff/LittleLoop/store-art/`;
- `apps/client/assets/` (`images`, `illustrations`, `sprites`) and `apps/client/public/`;
- `apps/site/public/` (the icon, `og`, `sprites`) and the artwork under `apps/site/src/`.

The AGPL does not give you any licence to these files, even though they sit in a repository
that is otherwise AGPL. They are not "the program", and they are not under the AGPL.

## What is not covered

These belong to their own authors and keep their own licences, listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md): the fonts (SIL Open Font License), the Lucide
icons (ISC), the Simple Icons glyphs (CC0), and all the code. The "Get it on Google Play" badge
and the Google and Apple marks belong to Google and Apple.

## What you may do

- **Say what your software does with LittleLoop.** "Works with a LittleLoop server" or
  "compatible with LittleLoop's API" is fine, in plain text, as long as it is true and does not
  suggest that we made, approve or support your software.
- **Self-host the unmodified server for yourself and your family.** Running the official images
  as they are, with the name and art they come with, is fine. So is building the app for your own
  devices and using it there. Do not hand that build to other people (see below).
- **Link to us**, write about LittleLoop, review it, teach with it, and show screenshots of it in
  articles, videos and talks.
- **Keep a fork on GitHub** to send us pull requests. A fork that stays a fork is fine.
- **Reuse the code** in your own product under the AGPL, with your own name and art.

## What you may not do

- **Publish an app, a server image or a service under the LittleLoop name, or with the logo,
  icon or mascots**, in any store, registry, website or device. That includes Google Play, the
  App Store, F-Droid, other app stores, Docker Hub and any Compose or Helm package that you
  publish.
- **Use the mascots or the art in your own product**, site, merchandise or marketing.
- **Use a name, domain, handle or icon that is confusingly similar** to ours.
- **Say or imply that your version is official**, endorsed by us, or the app behind our store
  listing, or copy our store listing text and screenshots for yours.
- **Operate a hosted LittleLoop service for other people under our name.** (You may host a
  modified version for others if you rename it and offer its source, as the AGPL requires.)

## If you fork or distribute a build

Before you share anything (an APK, an image, a site), change:

1. the app name, and the Android package name (`me.shadykhalifa.littleloop` in
   `apps/client/app.json`) and every place the old name is shown;
2. the icons: `apps/client/assets/images` (`app-icon.png`, `adaptive-*.png`, `logo.png`) and the
   web icons under `apps/client/public`;
3. the illustrations, the sprite pack and the avatars the app shows;
4. the site, store text and screenshots, if you publish them;
5. the image names (`ghcr.io/shekohex/littleloop-*`), if you publish images.

You will also need your own Google OAuth client and your own signing key; ours are not in the
repository. The code needs no other change.

## Asking

If you want to do something this file does not cover, or you think a use is fine and we
disagree, write to <hello@littleloop.page>. We are happy to say yes to a sensible request, and
we would rather be asked than surprised.

Google Play and Android are trademarks of Google LLC. Apple and App Store are trademarks of
Apple Inc. YouTube, Instagram, Facebook and Meta belong to their owners. LittleLoop is not
affiliated with or endorsed by any of them.
