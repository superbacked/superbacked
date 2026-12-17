import {
  Fragment,
  FunctionComponent,
  useCallback,
  useEffect,
  useState,
} from "react"
import { useTranslation } from "react-i18next"

import ConfirmationModal from "@/src/main/components/ConfirmationModal"
import {
  getConcealedSecretsGuard,
  setConcealedSecretsEnabled,
  useConcealedSecretsEnabled,
} from "@/src/main/utilities/concealedSecrets"

// The View menu’s concealed secrets item (see src/menu.ts), answered
// from any view: turning the feature on explains it first, and turning
// it off asks first only when the view showing would lose concealed
// secrets (see the guard in src/main/utilities/concealedSecrets.ts). The
// feature itself shows on the create route’s secrets step (see
// src/main/routes/Create.tsx)
const ConcealedSecrets: FunctionComponent = () => {
  const { t } = useTranslation()
  const enabled = useConcealedSecretsEnabled()
  const [showEnableDisclaimer, setShowEnableDisclaimer] = useState(false)
  const [showDisableDisclaimer, setShowDisableDisclaimer] = useState(false)
  const toggle = useCallback(() => {
    const guard = getConcealedSecretsGuard()
    if (enabled === false) {
      setShowEnableDisclaimer(true)
    } else if (guard !== null && guard.wouldLoseConcealedSecrets === true) {
      setShowDisableDisclaimer(true)
    } else {
      // Concealed secrets that hold nothing are removed all the same,
      // so none stays in the form once the selector is gone
      guard?.remove()
      setConcealedSecretsEnabled(false)
    }
  }, [enabled])
  useEffect(() => {
    const removeListener = window.api.events.menuToggleConcealedSecrets(toggle)
    return () => {
      removeListener()
    }
  }, [toggle])
  // The menu is built in the main process, which names the item for
  // what pressing it does — the state is stated outright, on and off
  // alike, at mount and at every change, never left to a matching
  // message sent earlier. The choice is each window’s own and the main
  // process keeps it per window, so the menu names the window in front
  // (see src/menu.ts)
  useEffect(() => {
    if (enabled === true) {
      void window.api.invoke.enableModes(["concealedSecretsEnabled"])
    } else {
      void window.api.invoke.disableModes(["concealedSecretsEnabled"])
    }
  }, [enabled])
  return (
    <Fragment>
      <ConfirmationModal
        callToAction="confirm"
        confirmLabel={t("components.concealedSecrets.enable")}
        description={t(
          "components.concealedSecrets.enableConcealedSecretsDescription"
        )}
        layer="application"
        onCancel={() => setShowEnableDisclaimer(false)}
        onConfirm={() => {
          setShowEnableDisclaimer(false)
          setConcealedSecretsEnabled(true)
        }}
        opened={showEnableDisclaimer}
        title={t("components.concealedSecrets.enableConcealedSecrets")}
      />
      <ConfirmationModal
        callToAction="cancel"
        confirmLabel={t("components.concealedSecrets.disable")}
        description={t(
          "components.concealedSecrets.disableConcealedSecretsDescription"
        )}
        layer="application"
        onCancel={() => setShowDisableDisclaimer(false)}
        onConfirm={() => {
          setShowDisableDisclaimer(false)
          getConcealedSecretsGuard()?.remove()
          setConcealedSecretsEnabled(false)
        }}
        opened={showDisableDisclaimer}
        title={t("components.concealedSecrets.disableConcealedSecrets")}
      />
    </Fragment>
  )
}

export default ConcealedSecrets
