import { Button, Group, PasswordInput, Space, Text } from "@mantine/core"
import { useForm } from "@mantine/form"
import { IconEye, IconEyeOff } from "@tabler/icons-react"
import {
  Fragment,
  FunctionComponent,
  useCallback,
  useEffect,
  useRef,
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
import { useYubiKeyTouchAwaited } from "@/src/main/utilities/useYubiKeyTouchAwaited"
import { useTrapFocusOnceWindowFocused } from "@/src/main/utilities/windowFocus"
import { TranslationKey } from "@/src/shared/types/i18n"
import { SlotOption } from "@/src/shared/yubikeySlot"

interface PassphraseModalProps {
  error: null | TranslationKey
  isUnlocking: boolean
  onClose: () => void
  onReset?: () => void
  onSubmit: (
    passphrase: string,
    options: { slot: SlotOption; yubikey: boolean }
  ) => void
  opened: boolean
  // Where the focus goes as the modal closes, when a way out of it
  // leaves something showing that should take it (see
  // src/main/components/Modal.tsx)
  returnFocusTo?: FocusReturn
  // Another way out of the modal than its passphrase, offered beside
  // the button that submits it — the form is emptied as it is taken
  secondaryAction?: { label: string; onClick: () => void }
  submitLabel: string
  title: string
  // Worded by what is unlocked, as it agrees with it in French
  yubiKeyLabel: string
}

const initialValues = (slot: SlotOption) => {
  return {
    passphrase: "",
    slot: slot,
    yubikey: false,
  }
}

// Asks for the passphrase that unlocks something, with the YubiKey that
// may protect it: a block (see src/main/routes/Restore.tsx) or an
// archive (see src/main/components/RestoreArchiveModal.tsx), each in its
// own words
const PassphraseModal: FunctionComponent<PassphraseModalProps> = (props) => {
  const { i18n, t } = useTranslation()
  const { defaultSlot, setDefaultSlot } = useDefaultYubiKeySlot()
  // Opened by a drop as often as by a scan — the field takes focus only
  // once the window has it (see src/main/utilities/windowFocus.ts)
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
  // The YubiKey step takes the form’s place while the key awaits touch
  const touchAwaited = useYubiKeyTouchAwaited(props.isUnlocking)
  // A failed attempt puts the caret back in the passphrase field, which
  // was disabled (or replaced by the touch step) while it ran — also
  // when the button was clicked, where the focus would otherwise go
  // back: the passphrase is what is typed again, and Enter in the field
  // tries it again all the same
  const formRef = useRef<HTMLFormElement>(null)
  const passphraseRef = useRef<HTMLInputElement>(null)
  const passphraseFocusReturn = useFocusReturnTarget()
  useRestoreFocusAfter(props.isUnlocking, {
    containerRef: formRef,
    focusReturn: passphraseFocusReturn,
  })
  const handleSecondaryAction = useCallback(() => {
    form.reset()
    props.onReset?.()
    props.secondaryAction?.onClick()
  }, [form, props])
  const handleSubmit = useCallback(() => {
    const validation = form.validate()
    if (validation.hasErrors === false) {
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
  // The form is emptied whenever the modal closes, whatever closed it —
  // the host closes it once the passphrase unlocked what it was asked
  // for — so a passphrase is never shown again when the modal opens for
  // something else
  useEffect(() => {
    if (props.opened === false) {
      form.reset()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.opened])
  return (
    // While it works the modal stays, like the one that creates an
    // archive (see src/main/components/CreateArchiveModal.tsx) — closing
    // it would leave the work running out of sight, to show its result
    // or its error after it was dismissed
    <Modal
      centered
      closeButtonProps={{ disabled: props.isUnlocking }}
      closeOnClickOutside={props.isUnlocking === false}
      closeOnEscape={props.isUnlocking === false}
      layer="task"
      onClose={handleClose}
      opened={props.opened}
      returnFocusTo={props.returnFocusTo}
      title={props.title}
      trapFocus={trapFocus}
    >
      {touchAwaited === true ? (
        <YubiKeyTouchPrompt />
      ) : (
        <form
          noValidate
          onSubmit={(event) => {
            // Wrapped at event time: handleSubmit names the passphrase
            // field through a ref, which render must not read
            form.onSubmit(handleSubmit)(event)
          }}
          ref={formRef}
        >
          <PasswordInput
            // Marked although the rule would pick it while it is empty:
            // after a failed attempt that took the form away it is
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
            label={props.yubiKeyLabel}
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
            {/* Set like the second button of every modal: the default
                variant beside the one that stands out */}
            {props.secondaryAction !== undefined ? (
              <Button
                disabled={props.isUnlocking}
                onClick={handleSecondaryAction}
                variant="default"
              >
                {props.secondaryAction.label}
              </Button>
            ) : null}
            <Button
              disabled={props.isUnlocking}
              loading={props.isUnlocking}
              onClick={handleSubmit}
              variant="signatureGradient"
            >
              {props.submitLabel}
            </Button>
          </Group>
        </form>
      )}
    </Modal>
  )
}

export default PassphraseModal
