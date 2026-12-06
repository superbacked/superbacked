import {
  FocusTrap,
  Modal as MantineModal,
  ModalProps as MantineModalProps,
} from "@mantine/core"
import { useMergedRef } from "@mantine/hooks"
import {
  FunctionComponent,
  Ref,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react"
import { useTranslation } from "react-i18next"

import { useCloseUtilityModal } from "@/src/main/components/ModalLayers"
import {
  FocusReturn,
  focusModalContent,
  useModalFocusReturn,
} from "@/src/main/utilities/focus"
import { ModalLayer, layers } from "@/src/main/utilities/layers"

// The layer is the only way to place a modal, so the number Mantine
// would take is not offered
type ModalProps = Omit<MantineModalProps, "zIndex"> & {
  // What the modal is for, which decides what it shows above (see
  // src/main/utilities/layers.ts)
  layer: ModalLayer
  // The modal’s root element, for a modal that moves the focus when it
  // swaps its content (see src/main/utilities/focus.ts)
  ref?: Ref<HTMLDivElement>
  // Where the focus goes as the modal closes, for a modal whose outcome
  // has a say — in place of Mantine’s own return, which is then off
  // (see useModalFocusReturn in src/main/utilities/focus.ts)
  returnFocusTo?: FocusReturn
}

// The modals showing, in the order they opened. Two things follow from
// the order, neither of which Mantine does on its own:
//
// - a modal shows above the modals of its layer that opened before it —
//   left alone, modals of one layer stack in the order they sit in the
//   document, so one opened later could show underneath
// - only the modal in front answers Escape — Mantine has every open
//   modal listen for it, so one key press would close a whole stack and
//   with it what the modals underneath hold
const openedModals: { id: string; layer: ModalLayer; zIndex: number }[] = []
// Where each modal stood when it last opened — kept after it closes, so
// it holds its place while it fades out
const zIndexes = new Map<string, number>()
const listeners = new Set<() => void>()

// What a modal is raised by above the front modal of its layer — two,
// as a modal takes its own number and the one above it
const step = 2

const notify = () => {
  for (const listener of listeners) {
    listener()
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// A modal takes its place as it opens and keeps it — the ones showing
// are never moved, so nothing shifts when another closes
const open = (id: string, layer: ModalLayer) => {
  let zIndex = layers[layer]
  for (const openedModal of openedModals) {
    if (openedModal.layer === layer && openedModal.zIndex >= zIndex) {
      zIndex = openedModal.zIndex + step
    }
  }
  openedModals.push({ id: id, layer: layer, zIndex: zIndex })
  zIndexes.set(id, zIndex)
  notify()
}

const close = (id: string) => {
  const index = openedModals.findIndex((openedModal) => {
    return openedModal.id === id
  })
  if (index !== -1) {
    openedModals.splice(index, 1)
  }
  notify()
}

const isInFront = (id: string): boolean => {
  let front: null | { id: string; zIndex: number } = null
  for (const openedModal of openedModals) {
    if (front === null || openedModal.zIndex > front.zIndex) {
      front = openedModal
    }
  }
  return front !== null && front.id === id
}

// Key presses that began while a modal was showing. Escape closes the
// front modal before the press reaches what listens to keys further on
// (Mantine listens first, and the modal is gone by the time its
// handler returns), so asking whether a modal is showing would then say
// no — and one press would close the modal and act under it too (see
// isModalKey).
// Recorded here, before Mantine’s own listeners: this one is added as
// the module loads, theirs as modals mount
const modalKeyEvents = new WeakSet<Event>()

window.addEventListener(
  "keydown",
  (event) => {
    if (openedModals.length > 0) {
      modalKeyEvents.add(event)
    }
  },
  true
)

/**
 * Tell whether any modal is showing
 * @returns `true` when a modal is showing
 */
export const isModalOpened = (): boolean => {
  return openedModals.length > 0
}

/**
 * Tell whether a key press belongs to a modal — for what listens to
 * keys of its own and must leave them to a modal
 * @param event key press being handled
 * @returns `true` when a modal is showing, or was when the key press began
 */
export const isModalKey = (event: Event): boolean => {
  return openedModals.length > 0 || modalKeyEvents.has(event) === true
}

// Every modal of the window — Mantine’s, placed by role rather than by a
// number of its own. Any modal but a utility one dismisses the utility
// modal showing as it opens (see src/main/components/ModalLayers.tsx) —
// utility modals show above a view’s, so one left open would cover
// something that needs an answer
const Modal: FunctionComponent<ModalProps> = (props) => {
  const { layer, ref: forwardedRef, returnFocusTo, ...modalProps } = props
  const { t } = useTranslation()
  const closeUtilityModal = useCloseUtilityModal()
  const opened = props.opened
  const id = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const mergedRef = useMergedRef(rootRef, forwardedRef)
  useModalFocusReturn(opened, rootRef, returnFocusTo)
  useEffect(() => {
    if (opened === true && layer !== "utility") {
      closeUtilityModal()
    }
  }, [closeUtilityModal, layer, opened])
  // Before the modal is painted, so it never shows a frame out of place
  useLayoutEffect(() => {
    if (opened === false) {
      return
    }
    open(id, layer)
    return () => {
      close(id)
    }
  }, [id, layer, opened])
  useEffect(() => {
    return () => {
      zIndexes.delete(id)
    }
  }, [id])
  const zIndex = useSyncExternalStore(subscribe, () => {
    return zIndexes.get(id) ?? null
  })
  const inFront = useSyncExternalStore(subscribe, () => {
    return isInFront(id)
  })
  return (
    <MantineModal
      {...modalProps}
      // The close button is an icon, named here for every modal
      closeButtonProps={{
        "aria-label": t("common.close"),
        ...modalProps.closeButtonProps,
      }}
      closeOnEscape={modalProps.closeOnEscape !== false && inFront === true}
      ref={mergedRef}
      returnFocus={returnFocusTo === undefined ? modalProps.returnFocus : false}
      zIndex={zIndex ?? layers[layer]}
    >
      {/* Where a modal’s initial focus is decided. Mantine’s focus trap
          focuses the first element marked `data-autofocus` as it
          activates — this one, not shown — and the focus goes on from
          here by the rule every view follows, or stays parked here
          (see src/main/utilities/focus.ts). A trap held off until the
          window has the focus holds this off too (see
          src/main/utilities/windowFocus.ts) */}
      <FocusTrap.InitialFocus
        data-focus-park
        onFocus={(event) => {
          focusModalContent(event.currentTarget)
        }}
      />
      {modalProps.children}
    </MantineModal>
  )
}

export default Modal
