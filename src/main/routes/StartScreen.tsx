import { Card, Group, Kbd, SimpleGrid, Text } from "@mantine/core"
import { FunctionComponent, useCallback, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import ActionBadge from "@/src/main/components/ActionBadge"
import ChooseHint from "@/src/main/components/ChooseHint"
import FileManager, { FileManagerRef } from "@/src/main/components/FileManager"
import Frame from "@/src/main/components/Frame"
import { useMenuTrigger } from "@/src/main/components/MenuEvents"
import {
  useFocusOnShow,
  useFocusReturnTarget,
} from "@/src/main/utilities/focus"
import {
  routes,
  shortcut,
  shortcutFontFamily,
} from "@/src/main/utilities/routes"

// The view the app opens on — one entry per route the File menu offers,
// so every route is visible in the window, plus the standalone archive
// affordance, which has no route of its own

// The standalone archive handling is self-contained in the file manager
// (its overlay and modals) — the files it reports are not needed here
const ignoreFiles = () => {
  // Nothing to track
}

// The signature gradient runs between two colors only (see --sb-gradient
// in src/main/App.tsx), so the color at any point along it is a mix of
// its ends — each title paints the slice of the range its position in
// the list covers, and the titles stacked read as the signature gradient
// flowing down the list. Continuous in list order rather than in pixels
// (descriptions and gaps are skipped), and top to bottom rather than
// diagonal, so the flow across rows is true
const gradientSlice = (index: number, count: number) => {
  const stop = (position: number) => {
    const percentage = Math.round((position / count) * 100)
    return `color-mix(in srgb, var(--mantine-color-gradient-9), var(--mantine-color-gradient-0) ${percentage}%)`
  }
  return `linear-gradient(180deg, ${stop(index)} 0%, ${stop(index + 1)} 100%)`
}

const StartScreen: FunctionComponent = () => {
  const { t } = useTranslation()
  // Through the trigger, like every control that leaves a view — a
  // standalone archive being put together is asked about first (see
  // src/main/components/MenuEvents.tsx)
  const trigger = useMenuTrigger()
  // While the file manager’s overlay covers the cards they are inert —
  // out of sight, so out of reach of Tab as well
  const [covered, setCovered] = useState(false)
  const fileManagerRef = useRef<FileManagerRef>(null)
  // The overlay takes the focus as it opens (the file manager sees to
  // that) and is gone with it when it closes, cancelled or done — the
  // focus then goes to the hint’s first link, which is where a
  // keyboard user came from and the way back in. Named as the overlay
  // goes and focused once the view shows again (see
  // src/main/utilities/focus.ts), as the hint is inert until then
  const hintRef = useRef<HTMLDivElement>(null)
  const overlayFocusReturn = useFocusReturnTarget()
  const frameRef = useFocusOnShow<HTMLDivElement>(
    String(covered),
    false,
    overlayFocusReturn
  )
  const handleOverlayChange = useCallback(
    (opened: boolean) => {
      overlayFocusReturn.set(
        opened === true
          ? null
          : (hintRef.current?.querySelector<HTMLElement>("button") ?? null)
      )
      setCovered(opened)
    },
    [overlayFocusReturn]
  )
  return (
    <Frame ref={frameRef}>
      <FileManager
        handleFiles={ignoreFiles}
        mode="standalone"
        onOverlayChange={handleOverlayChange}
        ref={fileManagerRef}
      />
      {/* One card per route, two to a row — the four routes fill a
          2 × 2 grid, so the group boundary the File menu draws with a
          separator (see src/shared/routes.ts) is not marked here */}
      <SimpleGrid cols={2} inert={covered} spacing="lg">
        {routes.map((route, index) => {
          return (
            // The website’s feature card (dark-7 surface, 10px radius,
            // 1px border), made pressable — the whole card is the
            // button, so the description is a target too. No hover
            // state, as the website’s cards have none — the focus ring
            // is the one every other control draws. Padding and type
            // are the app’s rather than the website’s: padding equal
            // to the gap between cards and titles at the size of every
            // other label, so the view keeps the scale of the views
            // around it
            <Card
              component="button"
              key={route.to}
              onClick={() => {
                trigger(route.to)
              }}
              p="lg"
              radius={10}
              sx={{
                display: "flex",
                flexDirection: "column",
                height: "100%",
                background: "var(--mantine-color-dark-7)",
                border: "1px solid var(--sb-border)",
                textAlign: "left",
                cursor: "pointer",
                "&:focus-visible": {
                  outline: "2px solid var(--mantine-primary-color-filled)",
                  outlineOffset: 2,
                },
              }}
              type="button"
            >
              {/* The shortcut sits top right on the label’s line as a
                  key cap (see the Kbd theme entry in src/main/App.tsx),
                  pairing each route with its accelerator the way the
                  File menu does (see src/menu.ts) */}
              <Group justify="space-between" mb="sm" wrap="nowrap">
                <Text
                  fw="bold"
                  size="sm"
                  style={{
                    backgroundImage: gradientSlice(index, routes.length),
                  }}
                  variant="signatureGradient"
                >
                  {t(route.labelKey)}
                </Text>
                <Kbd ff={shortcutFontFamily} size="sm">
                  {shortcut(route.shortcutKey)}
                </Kbd>
              </Group>
              <Text c="dimmed" size="sm">
                {t(route.descriptionKey)}
              </Text>
            </Card>
          )
        })}
      </SimpleGrid>
      {/* Discovery hint for the one feature without a route — the drop
          target is the whole window, and what a standalone archive is
          gets explained once files are dropped or chosen (see
          src/main/components/FileManager.tsx). Inert behind the
          overlay like the cards, as its links are controls too — the
          wrapper lays nothing out of its own */}
      <div inert={covered} ref={hintRef} style={{ display: "contents" }}>
        <ActionBadge>
          <ChooseHint
            i18nKey="routes.startScreen.dropOrChooseFileOrFolderToCreateOrRestoreStandaloneArchive"
            onChooseAny={() => {
              void fileManagerRef.current?.chooseFiles("filesAndFolders")
            }}
            onChooseFile={() => {
              void fileManagerRef.current?.chooseFiles("files")
            }}
            onChooseFolder={() => {
              void fileManagerRef.current?.chooseFiles("folders")
            }}
          />
        </ActionBadge>
      </div>
    </Frame>
  )
}

export default StartScreen
