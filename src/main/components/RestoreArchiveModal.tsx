import { Button, Group, PasswordInput, Space, Text } from "@mantine/core"
import { useForm } from "@mantine/form"
import { IconEye, IconEyeOff } from "@tabler/icons-react"
import {
  Fragment,
  FunctionComponent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"

import Modal from "@/src/main/components/Modal"
import YubiKeyProtection from "@/src/main/components/YubiKeyProtection"
import YubiKeyTouchPrompt from "@/src/main/components/YubiKeyTouchPrompt"
import {
  FocusReturn,
  focusFirstInvalidField,
  useFocusReturnTarget,
  useRestoreFocusAfter,
} from "@/src/main/utilities/focus"
import { useDefaultYubiKeySlot } from "@/src/main/utilities/useDefaultYubiKeySlot"
import { useTrapFocusOnceWindowFocused } from "@/src/main/utilities/windowFocus"
import { TranslationKey } from "@/src/shared/types/i18n"
import { SlotOption } from "@/src/shared/yubikeySlot"

interface RestoreArchiveModalProps {
  opened: boolean
  onAddToArchive: () => void
  onClose: () => void
  onReset?: () => void
  onSubmit: (
    passphrase: string,
    options: { slot: SlotOption; yubikey: boolean }
  ) => void
  isUnlocking: boolean
  error: null | TranslationKey
  // Where the focus goes as the modal closes, when a way out of it
  // leaves something showing that should take it (see
  // src/main/components/Modal.tsx)
  returnFocusTo?: FocusReturn
}

const initialValues = (slot: SlotOption) => {
  return {
    passphrase: "",
    slot: slot,
    yubikey: false,
  }
}

const RestoreArchiveModal: FunctionComponent<RestoreArchiveModalProps> = (
  props
) => {
  const { i18n, t } = useTranslation()
  const { defaultSlot, setDefaultSlot } = useDefaultYubiKeySlot()
  // Opened by a drop — the field takes focus only once the window has it
  // (see src/main/utilities/windowFocus.ts)
  const trapFocus = useTrapFocusOnceWindowFocused(props.opened)
  const form = useForm({
    initialValues: initialValues(defaultSlot),
    // The error describes the attempt that raised it — editing the form
    // starts another, so it goes, like a field’s own error does
    onValuesChange: () => {
      props.onReset?.()
    },
    validate: {
      passphrase: (value) => {
        if (value === "") {
          return t("common.passphraseRequired")
        }
        return null
      },
    },
  })
  // The YubiKey step appears only when the hardware reports it is awaiting
  // touch (the key is blinking at that exact moment) — no-touch slots
  // derive without any step (see onTouchRequired in
  // src/utilities/yubikey/otp.ts)
  const [touchAwaited, setTouchAwaited] = useState(false)
  // A failed restore puts the caret back in the passphrase field, which
  // was disabled (or replaced by the touch step) while it ran — also
  // when the button was clicked, as when a block is unlocked (see
  // src/main/components/PassphraseModal.tsx)
  const formRef = useRef<HTMLFormElement>(null)
  const passphraseRef = useRef<HTMLInputElement>(null)
  const passphraseFocusReturn = useFocusReturnTarget()
  useRestoreFocusAfter(props.isUnlocking, {
    containerRef: formRef,
    focusReturn: passphraseFocusReturn,
  })
  useEffect(() => {
    return window.api.events.yubikeyTouchRequired(() => {
      setTouchAwaited(true)
    })
  }, [])
  const handleAddToArchive = useCallback(() => {
    form.reset()
    props.onReset?.()
    props.onAddToArchive()
  }, [form, props])
  const handleRestore = useCallback(() => {
    const validation = form.validate()
    if (validation.hasErrors === false) {
      // Reset here rather than syncing state in an effect — a stale value
      // cannot render, as the step also requires isUnlocking
      setTouchAwaited(false)
      if (form.values.yubikey === true) {
        setDefaultSlot(form.values.slot)
        // Updating the baseline keeps resets restoring the new default slot
        form.setInitialValues(initialValues(form.values.slot))
      }
      passphraseFocusReturn.set(passphraseRef, { outlined: true })
      props.onSubmit(form.values.passphrase, {
        slot: form.values.slot,
        yubikey: form.values.yubikey,
      })
    } else {
      focusFirstInvalidField(validation.errors, ["passphrase"], (path) => {
        return form.getInputNode(path)
      })
    }
  }, [form, passphraseFocusReturn, props, setDefaultSlot])
  const handleClose = useCallback(() => {
    form.reset()
    props.onReset?.()
    props.onClose()
  }, [form, props])
  const handleYubikeyChange = useCallback(
    (checked: boolean) => {
      form.setFieldValue("yubikey", checked)
    },
    [form]
  )
  const handleSlotChange = useCallback(
    (slot: SlotOption) => {
      form.setFieldValue("slot", slot)
    },
    [form]
  )
  useEffect(() => {
    if (Object.keys(form.errors).length > 0) {
      form.validate()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i18n.language])
  return (
    // While the archive is being restored the modal stays, like the one
    // that creates (see
    // src/main/components/CreateArchiveModal.tsx)
    <Modal
      centered
      closeButtonProps={{ disabled: props.isUnlocking }}
      closeOnClickOutside={props.isUnlocking === false}
      closeOnEscape={props.isUnlocking === false}
      layer="task"
      onClose={handleClose}
      opened={props.opened}
      returnFocusTo={props.returnFocusTo}
      title={t("components.restoreArchiveModal.restoreArchive")}
      trapFocus={trapFocus}
    >
      {touchAwaited === true && props.isUnlocking === true ? (
        <YubiKeyTouchPrompt />
      ) : (
        <form
          noValidate
          onSubmit={(event) => {
            // Wrapped at event time: handleRestore names the passphrase
            // field through a ref, which render must not read
            form.onSubmit(handleRestore)(event)
          }}
          ref={formRef}
        >
          <PasswordInput
            // Marked although the rule would pick it while it is empty:
            // after a failed restore that took the form away it is
            // filled, and the mark is what puts the caret back in it
            data-autofocus
            disabled={props.isUnlocking}
            label={t("common.passphrase")}
            placeholder={t("common.typePassphrase")}
            ref={passphraseRef}
            required
            spellCheck={false}
            visibilityToggleIcon={({ reveal }) =>
              reveal === true ? <IconEyeOff size={16} /> : <IconEye size={16} />
            }
            {...form.getInputProps("passphrase", { withFocus: false })}
          />
          <Space h="lg" />
          <YubiKeyProtection
            checked={form.values.yubikey}
            disabled={props.isUnlocking}
            label={t("components.restoreArchiveModal.yubiKeyProtected")}
            onChange={handleYubikeyChange}
            onSlotChange={handleSlotChange}
            slot={form.values.slot}
          />
          <Space h="xl" />
          {props.error !== null ? (
            <Fragment>
              <Text c="red" role="alert" size="sm">
                {t(props.error)}
              </Text>
              <Space h="md" />
            </Fragment>
          ) : null}
          <Group justify="flex-end">
            <Button
              disabled={props.isUnlocking}
              onClick={handleAddToArchive}
              variant="signatureTextGradient"
            >
              {t("components.fileManager.addToArchive")}
            </Button>
            <Button
              disabled={props.isUnlocking}
              loading={props.isUnlocking}
              onClick={handleRestore}
              variant="signatureGradient"
            >
              {t("components.restoreArchiveModal.restore")}
            </Button>
          </Group>
        </form>
      )}
    </Modal>
  )
}

export default RestoreArchiveModal
