import * as Workerd from "@alchemy.run/workerd";

/** Private media bytes. Only this Worker's binding can read them. */
export const Media = Workerd.R2.Bucket("Media");
