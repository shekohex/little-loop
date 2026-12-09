/**
 * Who uses the device: the household, its child profile, the language and the
 * motion switches. There is no account. The device's owner is the one grown-up,
 * kept behind the PIN, and the household exists from the first setup step.
 */
import type { ChildProfile, Household, Member } from "@littleloop/shared";
import { childNameMaxLength } from "@littleloop/shared/household";
import type { Locale } from "@littleloop/shared/locale";
import { locales } from "@littleloop/shared/locale";
import { defaultMotion, type MotionSettings } from "@littleloop/shared/sprites";
import { randomUUID } from "expo-crypto";
import { adoptLegacyViewing, deviceViewing, dropAllowance } from "../../viewing/allowance.ts";
import { ApiError } from "../errors.ts";
import type { ChildEntry, HouseholdApi, SessionApi, SettingsApi } from "../types.ts";
import { database, setting } from "./db.ts";
import { libraryOverview } from "./library.ts";
import { requireRoom } from "./room.ts";

/** The one grown-up of a device with no accounts. Their PIN is kept under this name. */
export const localOwner = "local";

interface HouseholdRow {
  readonly id: string;
  readonly child_setup_at: number | null;
  readonly motion: string | null;
}

const householdRow = () =>
  database().getFirstSync<HouseholdRow>("select id, child_setup_at, motion from household limit 1");

/** The first profile: the interface has one child today, and the table has room for more. */
const firstChild = (householdId: string) =>
  database().getFirstSync<{
    id: string;
    display_name: string | null;
    avatar: ChildProfile["avatar"];
  }>(
    "select id, display_name, avatar from child where household_id = ? order by created_at limit 1",
    householdId,
  );

const toHousehold = (row: HouseholdRow): Household => {
  const child = firstChild(row.id);
  return {
    id: row.id,
    childSetupDone: row.child_setup_at !== null,
    child: child ? { name: child.display_name, avatar: child.avatar } : null,
  };
};

const mustHaveHousehold = (id: string) => {
  const row = householdRow();
  if (!row || row.id !== id) throw new ApiError(404);
  return row;
};

interface ChildRow {
  readonly id: string;
  readonly display_name: string | null;
  readonly avatar: ChildProfile["avatar"];
}

const toEntry = (row: ChildRow): ChildEntry => ({
  id: row.id,
  name: row.display_name,
  avatar: row.avatar,
});

const allChildren = (householdId: string) =>
  database().getAllSync<ChildRow>(
    "select id, display_name, avatar from child where household_id = ? order by created_at, id",
    householdId,
  );

const cleanName = (name: string | null) => name?.trim().slice(0, childNameMaxLength) || null;

export const household: HouseholdApi = {
  create: async () => {
    const existing = householdRow();
    if (existing) return toHousehold(existing);
    const id = randomUUID();
    database().runSync(
      "insert into household (id, name, created_at) values (?, '', ?)",
      id,
      Date.now(),
    );
    return toHousehold(mustHaveHousehold(id));
  },
  get: async (id) => toHousehold(mustHaveHousehold(id)),
  saveChild: async (id, profile) => {
    mustHaveHousehold(id);
    const db = database();
    const now = Date.now();
    db.withTransactionSync(() => {
      // Skipping never removes a profile that is already there.
      if (profile) {
        const child = firstChild(id);
        if (child) {
          db.runSync(
            "update child set display_name = ?, avatar = ?, updated_at = ? where id = ?",
            profile.name || null,
            profile.avatar,
            now,
            child.id,
          );
        } else {
          db.runSync(
            `insert into child (id, household_id, display_name, avatar, created_at, updated_at)
             values (?, ?, ?, ?, ?, ?)`,
            randomUUID(),
            id,
            profile.name || null,
            profile.avatar,
            now,
            now,
          );
        }
      }
      db.runSync(
        "update household set child_setup_at = coalesce(child_setup_at, ?) where id = ?",
        now,
        id,
      );
    });
    return toHousehold(mustHaveHousehold(id));
  },
  overview: async () => libraryOverview(),
  children: async (id) => {
    mustHaveHousehold(id);
    const rows = allChildren(id);
    if (rows[0]) await adoptLegacyViewing(rows[0].id);
    return rows.map(toEntry);
  },
  addChild: async (id, profile) => {
    mustHaveHousehold(id);
    requireRoom("children");
    const db = database();
    const now = Date.now();
    const childId = randomUUID();
    db.withTransactionSync(() => {
      db.runSync(
        `insert into child (id, household_id, display_name, avatar, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?)`,
        childId,
        id,
        cleanName(profile.name),
        profile.avatar,
        now,
        now,
      );
      db.runSync(
        "update household set child_setup_at = coalesce(child_setup_at, ?) where id = ?",
        now,
        id,
      );
    });
    return { id: childId, name: cleanName(profile.name), avatar: profile.avatar };
  },
  updateChild: async (id, childId, profile) => {
    mustHaveHousehold(id);
    const db = database();
    if (!db.getFirstSync("select 1 from child where id = ? and household_id = ?", childId, id)) {
      throw new ApiError(404);
    }
    db.runSync(
      "update child set display_name = ?, avatar = ?, updated_at = ? where id = ?",
      cleanName(profile.name),
      profile.avatar,
      Date.now(),
      childId,
    );
    return { id: childId, name: cleanName(profile.name), avatar: profile.avatar };
  },
  removeChild: async (id, childId) => {
    mustHaveHousehold(id);
    const db = database();
    if (!db.getFirstSync("select 1 from child where id = ? and household_id = ?", childId, id)) {
      throw new ApiError(404);
    }
    // Their profile, their time limit and their place in the albums' audiences go.
    // An album that was only for them stays limited, so it does not suddenly open to
    // the others; the parent chooses who sees it again.
    db.withTransactionSync(() => {
      db.runSync("delete from album_child where child_id = ?", childId);
      db.runSync("delete from child where id = ?", childId);
    });
    await dropAllowance(childId);
  },
};

const installedAt = () => {
  const kept = setting.get("installed_at");
  if (kept) return Number(kept);
  const now = Date.now();
  setting.set("installed_at", String(now));
  return now;
};

const storedLocale = (): Locale | null => {
  const value = setting.get("locale");
  return locales.find((locale) => locale === value) ?? null;
};

const unavailable = (): never => {
  throw new ApiError(501);
};

export const session: SessionApi = {
  // Always "signed in": this device's owner is the household's parent. Nothing
  // reaches a server, so the sign-in is never stale and never needs renewing.
  me: async (): Promise<Member> => ({
    userId: localOwner,
    email: "",
    name: "",
    isServerAdmin: false,
    householdId: householdRow()?.id ?? null,
    signedInAt: installedAt(),
    signInAgeSeconds: 0,
    locale: storedLocale(),
  }),
  accountEmail: async () => null,
  signInWithGoogle: async () => unavailable(),
  // A sign-in link that arrives here (an old one, replayed when the app restarts after
  // a mode change) is not for this mode, so it changes nothing.
  finishSignIn: async () => ({ returnTo: "/", problem: null }),
  signOut: async () => false,
};

const motionOf = (row: HouseholdRow | null): MotionSettings => ({
  ...defaultMotion,
  ...(row?.motion ? (JSON.parse(row.motion) as Partial<MotionSettings>) : {}),
});

export const settings: SettingsApi = {
  saveLocale: async (locale) => setting.set("locale", locale),
  motion: async (id) => motionOf(mustHaveHousehold(id)),
  saveMotion: async (id, next) => {
    mustHaveHousehold(id);
    database().runSync("update household set motion = ? where id = ?", JSON.stringify(next), id);
    return motionOf(mustHaveHousehold(id));
  },
  childMotion: async () => motionOf(householdRow()),
  ...deviceViewing,
};
