---

title: Pair a parent's phone over home Wi-Fi
description: Use your phone as a remote for your child's device. The library lives on the child's device, so saved videos play offline.
lang: en
page: lan-remote
---

In this mode the **child's phone or tablet holds the library** and plays it, with no server and no account. Your phone is a remote: from it you add videos, publish them, change albums and set the viewing time limit. Both devices need to be on the same home Wi-Fi to talk to each other. You need two Android devices (Android 8 or later) with LittleLoop installed.

## On your child's device

1. Choose **Keep everything on this device**, finish the setup and set a parent PIN.
2. Open **Settings**, then **Parent's phone**. Enter your PIN if asked, turn on **Allow the parent's phone to manage this device**, and allow notifications if Android asks.
3. Tap **Show a pairing code** and leave the QR code on the screen.

![The Parent's phone screen with the switch on and the Show a pairing code button](../../assets/guides/parent-phone-on.en.webp)
![The same screen showing the pairing QR code](../../assets/guides/pairing-qr.en.webp)

The switch is off until a grown-up turns it on. While it's on, LittleLoop shows a quiet, ongoing notification (no sound) so you can see it is active.

## On the parent's phone

1. Open LittleLoop and choose **Manage my child's device**, then **Pair with my child's device**. If the phone already has a library, switch from **Settings**, then **Where your videos live**.
2. Tap **Scan the QR code**, allow the camera if asked, and scan the code on the child's device. If you'd rather not scan, copy the code from the child's device, send it to your phone, and choose **Paste the code instead**.
3. When the library opens, you can add videos and change settings from your phone.

A pairing code works once and expires after ten minutes. After pairing, the phones find each other again on their own, so you don't scan every time.

## Keeping your child inside LittleLoop

In child mode on Android, LittleLoop asks to pin itself to the screen, so the Home and recent apps buttons don't leave it. Android always has its own way to unpin: swipe up and hold, or with three navigation buttons, hold Back and Recents together. No app can block that. What you can do is make it stop at your screen lock:

1. Set a screen lock (PIN, pattern or password) on your child's device.
2. In Android's settings, open **Security & privacy**, then **More security & privacy**, then **App pinning**. On Samsung it is **Security and privacy**, then **More security settings** (or **Other security settings**), then **Pin app**. Names vary a little between phones.
3. Turn it on, then turn on **Ask for PIN before unpinning**.

Unpinning then locks the device. LittleLoop's **Settings** tells you whether this is set, and how often it was unpinned during child mode. A child who knows the device's PIN, or whose face or fingerprint is saved on it, can still get through.

### Make LittleLoop the Home screen (optional)

In LittleLoop, open **Settings** and turn on **Make LittleLoop the Home screen in child mode**, then pick LittleLoop on the page Android opens (on Samsung: **Apps**, **Choose default apps**, **Home app**). Use it together with pinning:

- In child mode, pressing Home or swiping up brings your child back to LittleLoop, even after an unpin.
- Outside child mode, after your parent PIN, Home opens the Home screen you used before.
- It does not block the notification shade, so keep pinning on.

To stop, turn the switch off, then check that your usual Home app is selected.

For a tablet that is only your child's, there are stronger options outside LittleLoop:

- **Samsung Kids**, on Galaxy phones and tablets: add LittleLoop to it. Leaving Samsung Kids asks for your PIN.
- **Google Family Link**, for a device signed in with your child's supervised account: block the other apps, so there is little to get out to.
- **A kiosk app set up as device owner**: management software that locks a tablet to one app, usually set up after a factory reset. LittleLoop does not do this itself.

## If the devices can't connect

- **Check the Wi-Fi.** Both devices must be on the same network. Guest networks, and router settings called client isolation or AP isolation, stop devices from reaching each other even when both show as connected. Switch both to the main network, or turn isolation off in the router's settings.
- **Check the switch and the notification.** On the child's device, open **Settings**, then **Parent's phone**, and make sure **Allow the parent's phone to manage this device** is still on. With notifications allowed, you should see the quiet LittleLoop notification. If it's missing, check Android's notification settings for LittleLoop. After the child's device restarts, open LittleLoop on it once so remote management starts again.
- **Get a fresh code.** If a code has expired, or you've shown a newer one since, tap **Show a pairing code** again and scan the new one. An expired code is refused with a plain message, and nothing gets paired.
- **Battery limits.** Some phones put apps to sleep when the screen has been off for a while. If edits take a long time to arrive, wake the child's device and try again.

## When the child's device is away

If the child's device is off or on another network, edits you make on your phone wait in your phone's outbox, and your phone shows them as waiting along with when the child's device was last seen. They arrive in order the next time both devices are on the same Wi-Fi.

## Things to know

- **Videos are not backed up.** A video you add from your phone lives on the child's device only. If you replace that device, add the videos again.
- **Free tier.** The free tier allows one child playback device. The phone that controls it doesn't count.

## Remove a paired phone

On the child's device, open **Settings**, then **Parent's phone**, and tap **Remove** next to that phone. It’s unpaired straight away and has to pair again. Turn the switch off to stop remote management for every paired phone.

![The Paired phones list on the child's device, with a Remove button next to the paired phone](../../assets/guides/paired-phones.en.webp)
