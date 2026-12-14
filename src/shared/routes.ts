import { TranslationKey } from "@/src/shared/types/i18n"

// The routes the app offers, in the order and the groups the File menu
// lists them — the one list behind the File menu (see src/menu.ts) and
// the start screen (see src/main/routes/StartScreen.tsx), so the two
// cannot drift. Shared because the File menu is built in the main
// process: nothing here may touch the window

export type RouteId = "create" | "duplicate" | "provisionYubiKey" | "restore"

export type Route = {
  // The File menu separates the block routes from the YubiKey one (see
  // startsGroup below)
  group: "block" | "yubikey"
  id: RouteId
  // The name, as the File menu shows it
  labelKey: TranslationKey
  // The letter of the File menu accelerator
  shortcutKey: string
  to: string
}

export const routes: Route[] = [
  {
    group: "block",
    id: "create",
    labelKey: "menu.file.create",
    shortcutKey: "C",
    to: "/create",
  },
  {
    group: "block",
    id: "restore",
    labelKey: "menu.file.restore",
    shortcutKey: "R",
    to: "/restore",
  },
  {
    group: "block",
    id: "duplicate",
    labelKey: "menu.file.duplicate",
    shortcutKey: "D",
    to: "/duplicate",
  },
  {
    group: "yubikey",
    id: "provisionYubiKey",
    labelKey: "menu.file.provisionYubiKey",
    shortcutKey: "Y",
    to: "/provision-yubikey",
  },
]

// The view that shows the hash of blocks and verifies them against
// saved hashes (see src/main/routes/VerifyBlockIntegrity.tsx). Not a
// route of the list above: the File menu alone leads to it, in a
// section of its own, and the start screen has no card for it
export const verifyBlockIntegrityPath = "/verify-block-integrity"

// Whether the route at this index opens a new group — where the File
// menu draws its separator
export const startsGroup = (index: number) => {
  const route = routes[index]
  const previousRoute = routes[index - 1]
  return (
    route !== undefined &&
    previousRoute !== undefined &&
    previousRoute.group !== route.group
  )
}
