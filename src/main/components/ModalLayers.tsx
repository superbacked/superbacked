import React, {
  FunctionComponent,
  createContext,
  useCallback,
  useContext,
  useState,
} from "react"
import { useLocation } from "react-router"

// The modals opened from the menu over whatever shows — one at a time
type UtilityModal = "about" | "clipboardQrCode" | "settings"

// Which utility modal shows, held here rather than in each of them so
// the rules that close one live in one place: another utility modal
// opening (the state holds a single name), any other modal opening (see
// src/main/components/Modal.tsx) and a route change. Utility modals
// show above every other (see src/main/utilities/layers.ts), so one
// left open would otherwise cover a confirmation raised from the menu,
// or follow the user to another view
const ModalLayersContext = createContext<{
  closeUtilityModal: () => void
  openUtilityModal: (name: UtilityModal) => void
  openedUtilityModal: null | UtilityModal
}>({
  closeUtilityModal: () => {
    // Without a provider there is nothing to close
  },
  openUtilityModal: () => {
    // Without a provider there is nothing to open
  },
  openedUtilityModal: null,
})

// For a utility modal: whether it shows and how to show and dismiss it
export const useUtilityModal = (name: UtilityModal) => {
  const { closeUtilityModal, openUtilityModal, openedUtilityModal } =
    useContext(ModalLayersContext)
  const open = useCallback(() => {
    openUtilityModal(name)
  }, [name, openUtilityModal])
  return {
    close: closeUtilityModal,
    open: open,
    opened: openedUtilityModal === name,
  }
}

// For every other modal: called as it opens, to dismiss a utility modal
export const useCloseUtilityModal = () => {
  return useContext(ModalLayersContext).closeUtilityModal
}

interface ModalLayersProps {
  children?: React.ReactNode
}

const ModalLayers: FunctionComponent<ModalLayersProps> = (props) => {
  const location = useLocation()
  // Kept with the location it opened on — a route change dismisses it
  const [utilityModal, setUtilityModal] = useState<null | {
    locationKey: string
    name: UtilityModal
  }>(null)
  // Dropped during render rather than in an effect — React renders
  // again at once with the state cleared, so the modal never shows over
  // the new route, even for a frame
  if (utilityModal !== null && utilityModal.locationKey !== location.key) {
    setUtilityModal(null)
  }

  const openUtilityModal = useCallback(
    (name: UtilityModal) => {
      setUtilityModal({ locationKey: location.key, name: name })
    },
    [location.key]
  )

  const closeUtilityModal = useCallback(() => {
    setUtilityModal(null)
  }, [])

  return (
    <ModalLayersContext.Provider
      value={{
        closeUtilityModal: closeUtilityModal,
        openUtilityModal: openUtilityModal,
        openedUtilityModal: utilityModal?.name ?? null,
      }}
    >
      {props.children}
    </ModalLayersContext.Provider>
  )
}

export default ModalLayers
