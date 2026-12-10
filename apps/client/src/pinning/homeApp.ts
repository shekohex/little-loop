/** LittleLoop as Android's Home app, which a parent can ask for (`HomeApp.kt`). */
export interface HomeApp {
  /** The parent has asked for it here. */
  readonly on: boolean;
  /** Android has LittleLoop as its Home app. */
  readonly isDefault: boolean;
}
