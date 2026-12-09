/** The dashboard's words for the server's states, actions and refusals. */
import { useLingui } from "@lingui/react/macro";
import { formattingLocale } from "@littleloop/i18n";
import type { AdultStatus, AuditEntry } from "@littleloop/shared";
import { ApiError } from "../../backend/errors.ts";
import { useLocale } from "../../locale/LocaleProvider.tsx";

/** Addresses and ids read left to right even inside an Arabic sentence. */
export const ltr = (text: string) => `⁦${text}⁩`;

export const useWhen = () => {
  const { locale } = useLocale();
  return (at: number) =>
    new Date(at).toLocaleString(formattingLocale[locale], {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    });
};

export const useAdultStatus = () => {
  const { t } = useLingui();
  const names: Record<AdultStatus, string> = {
    invited: t`Invited`,
    active: t`Active`,
    suspended: t`Suspended`,
  };
  return (status: AdultStatus) => names[status];
};

/** A household's label: the one the administrator gave it, or its parents. */
export const useHouseholdName = () => {
  const { t } = useLingui();
  return (household: {
    name: string | null;
    parents: ReadonlyArray<string | { email: string }>;
  }) => {
    if (household.name) return household.name;
    const emails = household.parents.map((parent) =>
      typeof parent === "string" ? parent : parent.email,
    );
    return emails.length > 0 ? ltr(emails.join(", ")) : t`Library with no parents`;
  };
};

export const useActionName = () => {
  const { t } = useLingui();
  const names: Record<string, string> = {
    approve_email: t`Approved an email`,
    email_changed: t`A Google account changed its email`,
    refused_other_account: t`Refused a different Google account`,
    suspend: t`Suspended an account`,
    reactivate: t`Reactivated an account`,
    sign_out: t`Signed an account out everywhere`,
    remove_email: t`Removed an email`,
    grant_admin: t`Made a server admin`,
    revoke_admin: t`Removed server admin`,
    assign_household: t`Changed household`,
    add_household: t`Added a library`,
    rename_household: t`Renamed a library`,
    unpublish_video: t`Unpublished a video`,
    delete_video: t`Deleted a video`,
    delete_album: t`Deleted an album`,
    remove_from_album: t`Removed a video from an album`,
    review_video: t`Watched a video`,
    retry_import: t`Retried an import`,
    cancel_import: t`Stopped an import`,
    remove_orphans: t`Removed unused files`,
    set_cookies: t`Set importer cookies`,
    clear_cookies: t`Cleared importer cookies`,
    set_proxy: t`Set the importer proxy`,
    clear_proxy: t`Cleared the importer proxy`,
    set_quota: t`Changed a storage quota`,
    set_token_server: t`Changed the YouTube token server`,
    upload_sprite_pack: t`Uploaded a sprite pack`,
    seed_sprite_pack: t`Installed the default sprite pack`,
    activate_sprite_pack: t`Turned on a sprite pack`,
    reset_sprite_slot: t`Reset a sprite slot`,
    delete_sprite_pack: t`Deleted a sprite pack`,
  };
  return (entry: Pick<AuditEntry, "action"> | string) => {
    const action = typeof entry === "string" ? entry : entry.action;
    return names[action] ?? action;
  };
};

export const useProblemText = () => {
  const { t } = useLingui();
  const reasons: Record<string, string> = {
    "invalid-email": t`That isn't an email address.`,
    "already-listed": t`That email is already on the list.`,
    "managed-by-env": t`This admin comes from ADMIN_EMAILS. Change it in the server's .env file.`,
    "own-account": t`You can't do this to your own account.`,
    "not-retryable": t`This import can't be tried again.`,
    "no-room": t`There isn't room for it: the library or the server's disk is full.`,
    "not-ready": t`That isn't possible in its current state.`,
    "in-use": t`Turn it off everywhere first.`,
    invalid: t`That value isn't in the expected form.`,
  };
  return (error: unknown) => {
    if (error instanceof ApiError) {
      const reason = error.refusal.reason;
      if (reason && reasons[reason]) return reasons[reason];
      if (error.status === 404) return t`It's no longer there. Reload the page.`;
    }
    return t`We couldn't reach the server. Check your connection and try again.`;
  };
};
