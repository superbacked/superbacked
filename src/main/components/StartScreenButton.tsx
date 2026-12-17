import { ActionIcon } from "@mantine/core"
import { IconLayoutGrid } from "@tabler/icons-react"
import { FunctionComponent } from "react"
import { useTranslation } from "react-i18next"
import { useLocation } from "react-router"

import { useMenuTrigger } from "@/src/main/components/MenuEvents"
import { startScreenPath } from "@/src/main/utilities/routes"

// The way back to the start screen from any step of any route, where
// people look for it: the top right (the top left holds the window
// controls on macOS). The start screen lists the routes, so one button
// reaches them all (its icon is the grid of cards the view lays them
// in). Triggered through the same rule as the File menu (see
// src/main/components/MenuEvents.tsx), which asks before discarding
// input that was not submitted. The app’s bordered icon button, round,
// at the xs input height, inset 24px from the top and the right edges of
// the window, named for assistive technology only (no tooltip). Hidden
// on the start screen. The button sits below overlays and modals (≥200),
// so a route’s modal keeps the focus
const StartScreenButton: FunctionComponent = () => {
  const { t } = useTranslation()
  const location = useLocation()
  const trigger = useMenuTrigger()
  if (location.pathname === startScreenPath) {
    return null
  }
  return (
    <ActionIcon
      aria-label={t("components.startScreenButton.startScreen")}
      onClick={() => {
        trigger(startScreenPath)
      }}
      // A click leaves the focus where it is, so the prompt it may
      // raise gives the focus back to the field being worked in when
      // it is declined — reached with Tab, the button holds the focus
      // and gets it back itself
      onMouseDown={(event) => {
        event.preventDefault()
      }}
      radius="xl"
      size="input-xs"
      style={{
        position: "fixed",
        right: 24,
        top: 24,
        zIndex: 100,
      }}
      variant="default"
    >
      <IconLayoutGrid size={18} />
    </ActionIcon>
  )
}

export default StartScreenButton
