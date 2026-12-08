import { Random } from "alchemy/Random";

/**
 * What importer secrets are encrypted with. Alchemy generates and keeps it, so it
 * is in its state, not on the data volume the secrets are stored on.
 */
export const ImporterSettingsKey = Random("ImporterSettingsKey");
