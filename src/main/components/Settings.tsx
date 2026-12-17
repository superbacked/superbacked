import { Button, Group, Select, Space, Switch, Text } from "@mantine/core"
import { Fragment, FunctionComponent, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

import ConfirmationModal from "@/src/main/components/ConfirmationModal"
import Modal from "@/src/main/components/Modal"
import { useUtilityModal } from "@/src/main/components/ModalLayers"
import { layers } from "@/src/main/utilities/layers"
import { showInNotificationSlot } from "@/src/main/utilities/notificationSlot"
import { kdfProfileChangedEvent } from "@/src/main/utilities/useActiveKdfProfile"
import {
  clipboardClearSecondsOptions,
  defaultClipboardClearSeconds,
  nearestClipboardClearSeconds,
} from "@/src/shared/clipboardClearSeconds"

// The slot of what the settings say of themselves — saved, reset — one
// at a time (see src/main/utilities/notificationSlot.ts)
const settingsNotificationSlot = "settings"

const Settings: FunctionComponent = () => {
  const { t } = useTranslation()
  const { close, open, opened } = useUtilityModal("settings")
  // Lazy so the config read happens once at mount — the toggle below is
  // the only writer, so state and config cannot drift
  const [paranoid, setParanoid] = useState(
    () => window.api.invokeSync.getConfig("kdfProfile") === "paranoid"
  )
  // Snapped to a dropdown choice for a value the 2.2.0 config migration
  // has not seen yet (see src/utilities/config.ts) — development builds
  // run at the previous version, so the migration has not fired there
  const [clipboardClearSeconds, setClipboardClearSeconds] = useState(() =>
    String(
      nearestClipboardClearSeconds(
        window.api.invokeSync.getConfig("clipboardClearSeconds") ??
          defaultClipboardClearSeconds
      )
    )
  )
  const [disableBlockBranding, setDisableBlockBranding] = useState(
    () => window.api.invokeSync.getConfig("disableBlockBranding") === true
  )
  const [blockCutLine, setBlockCutLine] = useState(
    () => window.api.invokeSync.getConfig("blockCutLine") === true
  )
  // One slot, so rapid toggles share one toast instead of stacking —
  // each is said in the place of the one before, with a sign that this
  // change was saved too (see src/main/utilities/notificationSlot.ts)
  const showSaved = () => {
    showInNotificationSlot(settingsNotificationSlot, {
      message: t("components.settings.saved"),
    })
  }
  // Everything saved goes back to its default (see reset in
  // src/utilities/config.ts) and the settings shown here follow. Views
  // read what they remember as they open (the scanner its source, the
  // print modal its printer), so one that is open keeps what it has
  // until it is opened again — reloading the window instead would take
  // a secret being typed with it
  const [showResetConfirmation, setShowResetConfirmation] = useState(false)
  // The settings can be dismissed from outside (another modal opening,
  // see src/main/components/ModalLayers.tsx), and the question goes
  // with them — it does not come back with the settings. Adjusted
  // while rendering rather than in an effect (React’s pattern for state
  // that follows props)
  const [wasOpened, setWasOpened] = useState(opened)
  if (opened !== wasOpened) {
    setWasOpened(opened)
    if (opened === false) {
      setShowResetConfirmation(false)
    }
  }
  const reset = () => {
    window.api.invokeSync.resetConfig()
    setBlockCutLine(false)
    setClipboardClearSeconds(String(defaultClipboardClearSeconds))
    setDisableBlockBranding(false)
    setParanoid(false)
    window.dispatchEvent(new Event(kdfProfileChangedEvent))
    setShowResetConfirmation(false)
    // In the slot of the saved toast, which no longer holds if showing
    showInNotificationSlot(settingsNotificationSlot, {
      message: t("components.settings.settingsReset"),
    })
  }
  useEffect(() => {
    const removeListener = window.api.events.menuSettings(open)
    return () => {
      removeListener()
    }
  }, [open])
  return (
    <Modal
      centered
      layer="utility"
      onClose={close}
      opened={opened}
      title={t("components.settings.settings")}
    >
      {/* Applies to app copies only — the command-line interface reads
          its --clear flags (see src/utilities/config.ts) */}
      <Select
        allowDeselect={false}
        // The dropdown portals to the body at Mantine’s popover layer
        // (300), under this modal — lifted to the layer kept for it,
        // just above the modal’s (see src/main/utilities/layers.ts)
        comboboxProps={{
          keepMounted: false,
          zIndex: layers.utilityPopover,
        }}
        data={clipboardClearSecondsOptions.map((seconds) => ({
          label: `${seconds} ${t("components.settings.seconds")}`,
          value: String(seconds),
        }))}
        label={t("components.settings.clearClipboardAfter")}
        onChange={(value) => {
          if (value === null) {
            return
          }
          setClipboardClearSeconds(value)
          window.api.invokeSync.setConfig(
            "clipboardClearSeconds",
            Number(value)
          )
          showSaved()
        }}
        value={clipboardClearSeconds}
      />
      <Space h="lg" />
      {/* Read by the block renderer at creation, duplication and print
          time (see src/handlers/create.ts), so the toggle applies to the
          next block rendered — never to blocks already on screen */}
      <Switch
        checked={disableBlockBranding}
        label={t("components.settings.disableBlockBranding")}
        onChange={(event) => {
          const checked = event.currentTarget.checked
          setDisableBlockBranding(checked)
          window.api.invokeSync.setConfig("disableBlockBranding", checked)
          showSaved()
        }}
        withThumbIndicator={false}
      />
      {disableBlockBranding === true ? (
        <Fragment>
          <Space h="sm" />
          <Text c="dimmed" size="xs">
            {t("components.settings.disableBlockBrandingDescription", {
              // Quoted from the block’s own string so the description
              // cannot drift from what is printed
              notice: t("block.importantDocumentDoNotDiscard"),
            })}
          </Text>
        </Fragment>
      ) : null}
      <Space h="lg" />
      {/* Read by the block renderer at print time (see
          src/handlers/create.ts), so the toggle applies to the next
          block printed, the calibration block included */}
      <Switch
        checked={blockCutLine}
        label={t("components.settings.blockCutLine")}
        onChange={(event) => {
          const checked = event.currentTarget.checked
          setBlockCutLine(checked)
          window.api.invokeSync.setConfig("blockCutLine", checked)
          showSaved()
        }}
        withThumbIndicator={false}
      />
      {blockCutLine === true ? (
        <Fragment>
          <Space h="sm" />
          <Text c="dimmed" size="xs">
            {t("components.settings.blockCutLineDescription")}
          </Text>
        </Fragment>
      ) : null}
      <Space h="lg" />
      <Switch
        checked={paranoid}
        label={t("components.settings.paranoidMode")}
        onChange={(event) => {
          const checked = event.currentTarget.checked
          setParanoid(checked)
          window.api.invokeSync.setConfig(
            "kdfProfile",
            checked ? "paranoid" : "standard"
          )
          // Creation surfaces re-read the profile so the estimator and
          // gate follow the toggle immediately (see useActiveKdfProfile)
          window.dispatchEvent(new Event(kdfProfileChangedEvent))
          showSaved()
        }}
        withThumbIndicator={false}
      />
      {paranoid === true ? (
        <Fragment>
          <Space h="sm" />
          <Text c="dimmed" size="xs">
            {t("components.settings.paranoidModeDescription")}
          </Text>
        </Fragment>
      ) : null}
      <Space h="xl" />
      <Group justify="flex-end">
        <Button
          onClick={() => {
            setShowResetConfirmation(true)
          }}
          variant="default"
        >
          {t("components.settings.resetSettings")}…
        </Button>
      </Group>
      {/* On the utility layer like the settings themselves — any other
          layer would dismiss them as it opens (see
          src/main/components/ModalLayers.tsx), and this one shows above
          them, as it opened after. Cancel is the prominent answer:
          resetting forgets choices made over time, and turns paranoid
          mode off, which blocks created with it need to be restored */}
      <ConfirmationModal
        callToAction="cancel"
        confirmLabel={t("components.settings.reset")}
        description={t("components.settings.resetSettingsDescription")}
        layer="utility"
        onCancel={() => {
          setShowResetConfirmation(false)
        }}
        onConfirm={reset}
        opened={opened === true && showResetConfirmation === true}
        title={t("components.settings.resetSettings")}
      />
    </Modal>
  )
}

export default Settings
