import { BrowserWindow, app } from "electron"

import { setLocale as setLocaleI18n } from "@/src/i18n"
import { Locale, defaultLocale, locales } from "@/src/shared/i18n"
import { sendEvent } from "@/src/utilities/ipc/sendEvent"

// The language the app runs in, kept by the main process — windows ask
// for it as they open (see getLocale in src/registerHandlers.ts) and are
// told when it changes. The i18next instance itself is in src/i18n.ts,
// which windows load too
let locale: Locale = defaultLocale

/**
 * Get the language the app runs in
 * @returns locale
 */
export const getLocale = (): Locale => {
  return locale
}

/**
 * Start in the system’s language when the app has it, in the default
 * one otherwise — called once by the entry point before any window
 * opens (see src/index.ts)
 */
export const initLocale = async (): Promise<void> => {
  const preferredSystemLanguages = app.getPreferredSystemLanguages()
  const preferredLanguage = preferredSystemLanguages[0]
  if (preferredLanguage !== undefined && preferredLanguage !== "") {
    const systemLocale = preferredLanguage.split("-")[0] as Locale
    if (locales.includes(systemLocale)) {
      locale = systemLocale
    }
  }
  await setLocaleI18n(locale)
}

/**
 * Change the language the app runs in and tell every window
 * @param updatedLocale locale to change to
 */
export const setLocale = async (updatedLocale: Locale): Promise<void> => {
  locale = updatedLocale
  await setLocaleI18n(updatedLocale)
  const windows = BrowserWindow.getAllWindows()
  for (const window of windows) {
    sendEvent(window, "systemLocaleChange", updatedLocale)
  }
}
