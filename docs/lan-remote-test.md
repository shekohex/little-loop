# Manual test: a parent's phone managing a child's phone (two real phones)

About 20 minutes. Needs two Android phones (8 or later) with the release APK, on the
same home Wi-Fi (not a guest network), and two short videos in the parent phone's
gallery. Emulators proved the protocol and flows; this checks what they cannot.

**Child phone** = the one that will serve (Local mode). **Parent phone** = the remote.

## Set up

1. Child: install, choose **Keep everything on this device**, finish setup and set a PIN.
2. Parent: install, leave on the Welcome screen.

## 1. Turn on and pair

1. Child: Settings, enter PIN, **Parent's phone**, switch on **Allow the parent's phone to manage this device**. Accept the notifications prompt.
   - Expect: a quiet ongoing notification appears; no sound, no location prompt.
2. Child: **Show a pairing code**. Note the fingerprint under the QR.
3. Parent: Welcome, **Manage my child's device**, **Scan the QR code**, allow the camera, scan.
   - Expect: the device's name appears, a short wait, then the library.
   - Also try once with **paste the code** (copy it on the child, send it to the parent phone by chat).
4. Wrong or old code: wait 11 minutes, or scan a code the child has since replaced. Expect a plain "expired" message, nothing paired.

## 2. Discovery (no code needed to find it again)

1. Parent: close the app fully, reopen. Expect it connects without scanning again.
2. Turn the child's Wi-Fi off and on. Expect the parent shows "last seen", then reconnects within a minute.
3. If the parent says the child cannot be found but both are on Wi-Fi: the router probably blocks device-to-device traffic (client isolation / guest network). Note the router and result.

## 3. Add videos and watch them arrive

1. Parent: **Add videos**, pick the two videos from the gallery.
   - Expect: progress for each, then a draft on the child's library.
2. Child: open the library and watch both play. Expect no stutter on the Wi-Fi.
3. While the second video is sending, turn the parent's Wi-Fi off for 20 seconds, then on. Expect it says it will sync when on the same Wi-Fi and finishes by itself, with no duplicate.

## 4. Manage from the parent

1. Rename a video, publish it, put it in an album, change the time limit, turn calm mode on.
2. Child: confirm each change appears in the child's feed and Settings.

## 5. Child away, then back

1. Turn the child's phone off (or Wi-Fi off). On the parent rename a video and change the time limit.
   - Expect "2 edits waiting", the old values shown with last seen.
2. Turn the child back on. Expect the edits arrive in order within a minute and the notice disappears.
3. Leave the child idle on battery with the screen off for 30 minutes, then edit on the parent. Note whether it answers right away, after a delay, or only after waking it (Doze and battery limits).

## 6. Remove the parent

1. Child: Settings, Parent's phone, the list, **Remove** next to the parent's phone.
2. Parent: try to rename anything. Expect "this device removed your permissions" and a **Pair again** button; nothing changes on the child.
3. Pair again, then turn the switch off on the child. Expect the notification disappears and the parent says it cannot reach the device.

## 7. Check from a laptop on the same Wi-Fi (optional)

With the child's switch on and its IP from the router's page:

```
curl -k -i https://<child-ip>:<port>/v1/hello          # expect 401, no data
curl -i http://<child-ip>:<port>/v1/hello              # expect connection refused / empty reply
```

## Record

Phone models and Android versions, the router, which steps passed, and anything
that differs from "Expect". Specifically: step 1 (camera QR), step 2.3 (router
isolation), step 3.3 (a drop in the middle of a transfer), step 5.3 (Doze), and
whether the notification prompt appeared on Android 13+. On Android 17, also note
whether any "local network" permission prompt appears (see docs/decisions.md, LAN remote).
