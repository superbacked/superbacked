import { useEffect, useRef } from "react"

import { isModalOpened } from "@/src/main/components/Modal"

// Who Escape is for. One press dismisses one thing — the one on top:
//
// - a layer above the view when the press began in one: the front
//   modal, a popover or an open dropdown. Mantine closes these itself
// - else what the view last gave Escape a meaning for (a scan under
//   way, the scanner’s settings, the file overlay — see useEscape)
//
// The first has to be settled as the press begins. Mantine listens
// before anything here does, and the layer is gone by the time its
// handler returns, so asking then whether one is showing would say no
// — and one press would close the layer and act under it too.

// Key presses that began in a layer above the view. Recorded before
// Mantine’s own listeners: this one is added as the module loads and
// runs first, theirs as modals, popovers and dropdowns mount. The class
// is the one Mantine gives a popover’s dropdown, and the attribute the
// one it sets on a select while its dropdown is open
const layerKeyEvents = new WeakSet<Event>()

window.addEventListener(
  "keydown",
  (event) => {
    if (
      isModalOpened() === true ||
      (event.target instanceof Element &&
        (event.target.closest(".mantine-Popover-dropdown") !== null ||
          event.target.getAttribute("data-mantine-stop-propagation") ===
            "true"))
    ) {
      layerKeyEvents.add(event)
    }
  },
  true
)

const isLayerKey = (event: Event): boolean => {
  return isModalOpened() === true || layerKeyEvents.has(event) === true
}

// What the view gave Escape a meaning for, in the order it did — the
// last is the one on top
const escapeHandlers: { handle: () => void }[] = []

// A key held down repeats, and each repeat would dismiss the next thing
// under the one the press dismissed — a modal, then the files gathered
// behind it. One press is one dismissal, however long it is held
window.addEventListener("keydown", (event) => {
  if (
    event.key !== "Escape" ||
    event.repeat === true ||
    isLayerKey(event) === true
  ) {
    return
  }
  escapeHandlers[escapeHandlers.length - 1]?.handle()
})

/**
 * Give Escape a meaning in the view for as long as it has one — a
 * press that is a layer’s (a modal, a popover, an open dropdown) is
 * left to it, and of the meanings given, only the last applies
 * @param active Escape has this meaning now
 * @param handler what Escape does
 */
export const useEscape = (active: boolean, handler: () => void): void => {
  const handlerRef = useRef(handler)
  useEffect(() => {
    handlerRef.current = handler
  }, [handler])
  useEffect(() => {
    if (active === false) {
      return
    }
    const entry = {
      handle: () => {
        handlerRef.current()
      },
    }
    escapeHandlers.push(entry)
    return () => {
      const index = escapeHandlers.indexOf(entry)
      if (index !== -1) {
        escapeHandlers.splice(index, 1)
      }
    }
  }, [active])
}
