import { Route, RouteId, routes as sharedRoutes } from "@/src/shared/routes"
import { TranslationKey } from "@/src/shared/types/i18n"

// The shared route list (see src/shared/routes.ts) with what only the
// window needs: the start screen’s path and descriptions and the
// shortcut rendering

// The start screen — the view the app opens on and the routes are chosen
// from (see src/main/routes/StartScreen.tsx). Not a route of the shared
// list, as no menu leads to it
export const startScreenPath = "/"

export type DescribedRoute = Route & {
  descriptionKey: TranslationKey
}

// Keyed by id, so a route added to the shared list without a description
// fails to type-check here
const descriptionKeys: Record<RouteId, TranslationKey> = {
  create: "routes.startScreen.createDescription",
  duplicate: "routes.startScreen.duplicateDescription",
  provisionYubiKey: "routes.startScreen.provisionYubiKeyDescription",
  restore: "routes.startScreen.restoreDescription",
}

export const routes: DescribedRoute[] = sharedRoutes.map((route) => {
  return { ...route, descriptionKey: descriptionKeys[route.id] }
})

const runningMacOS = window.api.platform === "darwin"

// Rendered the way the File menu shows its accelerators (see
// src/menu.ts), so the start screen’s cards teach the shortcut that
// reaches each route
export const shortcut = (key: string) => {
  return runningMacOS === true ? `⇧⌘${key}` : `Shift+Ctrl+${key}`
}

// Roboto Mono has no glyphs for the modifier symbols, so a fallback font
// draws them at another size — the system font draws the shortcut the
// way the menu bar does. The other platforms spell the modifiers out,
// which Roboto Mono covers
export const shortcutFontFamily =
  runningMacOS === true ? "-apple-system, system-ui, sans-serif" : undefined
