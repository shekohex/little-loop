#!/usr/bin/env node
// Shows or changes the app's version.
//
//   node scripts/version.mjs                 show
//   node scripts/version.mjs 0.2.0           set the name, and add 1 to the code
//   node scripts/version.mjs 0.2.0 12        set both
//   node scripts/version.mjs --code          keep the name, add 1 to the code
//
// `version` (the name people see) and `android.versionCode` (the number Play
// compares: every upload needs a higher one than any before it) both live in
// `app.json`, and nowhere else. The store and full builds share them.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const file = fileURLToPath(new URL("../app.json", import.meta.url));
const app = JSON.parse(readFileSync(file, "utf8"));
const [first, second] = process.argv.slice(2);

if (first === undefined) {
  console.log(`versionName ${app.expo.version}, versionCode ${app.expo.android.versionCode}`);
  process.exit(0);
}

if (first !== "--code") {
  if (!/^\d+\.\d+\.\d+$/.test(first)) {
    console.error("The version name looks like 1.2.3");
    process.exit(2);
  }
  app.expo.version = first;
}
const code = second === undefined ? app.expo.android.versionCode + 1 : Number(second);
if (
  !Number.isInteger(code) ||
  code <= app.expo.android.versionCode - (second === undefined ? 1 : 0)
) {
  if (second !== undefined && Number.isInteger(code) && code > 0) {
    // Setting a lower code on purpose is allowed; Play will refuse the upload, not this script.
  } else {
    console.error("The version code is a whole number above 0");
    process.exit(2);
  }
}
app.expo.android.versionCode = code;
writeFileSync(file, `${JSON.stringify(app, null, 2)}\n`);
console.log(`versionName ${app.expo.version}, versionCode ${app.expo.android.versionCode}`);
