import {
  RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react"

import { useCovered } from "@/src/main/utilities/cover"

// Where keyboard focus goes when the app moves it, and whether it
// shows — two questions, answered apart.
//
// Where, by what is known, most certain first:
//
// - the app names the control: the field a failed validation found at
//   fault, the control that had the focus before work disabled it (or
//   the one that led to the modal the work started from), the one a
//   modal’s outcome points to as it closes, or the one that led away
//   from a view, on the way back to it
// - the code marks it with `data-autofocus` (the mark Mantine’s modals
//   take their initial focus from): the answer where it cannot be
//   inferred — a view’s primary button, a field that takes the focus
//   whatever it holds
// - else the first field that needs attention: enabled, required and
//   empty
// - else the primary button, when it can be used: nothing is left to
//   fill in (a form that comes filled in, a step returned to), so what
//   is next is to go on — and the button says so itself, as it is
//   disabled while it cannot. Not from a control of the content that
//   still has the focus, which keeps it
// - else none: the focus is parked where it shows on no control, and
//   Tab goes on to the first one. Parked, it goes on to what the
//   second, third or fourth of these would have picked if that turns
//   up later (a marked button that was disabled while what it acts on
//   loaded), for as long as the user has not moved it
//
// Whether it shows follows how the app is being used. With the keyboard
// the focused control is outlined, as ever. With the pointer a control
// the app focused takes the focus (a field, the caret) without the
// outline, so nothing looks chosen that was not — until a key is
// pressed, as the keyboard then acts on that control and it has to
// show, text goes into it, or the field or a control of its own is
// clicked. A field the user asked for (the one at fault, the one a
// button of its own acts on) shows its outline from the start. Leaving
// the control ends this, as there is then no focus to show — but not
// leaving the window, which gives the focus back to it.
// Buttons are covered too: the browser outlines them for the keyboard
// only, but takes a drop for no use of the pointer, and outlines the
// button the focus goes to from a field.

// Whether the last thing used was the keyboard. Keys held for a
// shortcut do not count, as they act on the app, not on a control
let keyboardUsed = false

// The control focused without its outline, if any
let quietControl: null | HTMLElement = null

const showOutline = (): void => {
  if (quietControl !== null) {
    quietControl.removeAttribute("data-quiet-focus")
    quietControl = null
  }
}

// The control is quiet for as long as it keeps the focus. Focus leaving
// the window (switching apps) is not the control losing it: the control
// has it again when the window does. The listener stays on a control
// once added (adding it again does nothing) and only acts for the quiet
// one
const handleQuietBlur = (event: FocusEvent): void => {
  if (event.currentTarget !== quietControl || document.hasFocus() === false) {
    return
  }
  showOutline()
}

window.addEventListener(
  "keydown",
  (event) => {
    if (
      event.altKey === true ||
      event.ctrlKey === true ||
      event.metaKey === true ||
      ["Alt", "Control", "Meta", "Shift"].includes(event.key) === true
    ) {
      return
    }
    keyboardUsed = true
    showOutline()
  },
  true
)

// Text going into the quiet field shows it too, however it gets there —
// pasted with a shortcut (a key press with a modifier, which the
// listener above leaves alone) or from a menu, or typed with a key that
// takes a modifier on some layouts. The field is being worked in
window.addEventListener(
  "input",
  (event) => {
    if (event.target === quietControl) {
      showOutline()
    }
  },
  true
)

// Files dropped on the window are the pointer in use, whatever was used
// before them — no button is pressed in the window as they are dragged
// in from another one
window.addEventListener(
  "drop",
  () => {
    keyboardUsed = false
  },
  true
)

window.addEventListener(
  "pointerdown",
  (event) => {
    keyboardUsed = false
    // A click on the field asks for it, and so does one on a control
    // of its own (the button that generates its value, say) — both are
    // inside the wrapper Mantine gives an input. A click elsewhere
    // either takes the focus from it, which ends the quiet too, or
    // leaves it as it is (the title bar, a button that keeps the focus
    // in place)
    if (quietControl !== null && event.target instanceof Node) {
      const field =
        quietControl.closest(".mantine-Input-wrapper") ?? quietControl
      if (field.contains(event.target) === true) {
        showOutline()
      }
    }
  },
  true
)

// A modal’s close button is never where focus is sent while the modal
// has anything else (Enter would close the modal) — the class is the
// one Mantine gives it
const controls =
  'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]):not(.mantine-Modal-close), [tabindex]:not([tabindex="-1"])'

// What the user can have put the focus on — any control, a modal’s
// close button included, but not where the focus is parked
const focusables =
  'input, textarea, select, button, a[href], [tabindex]:not([tabindex="-1"])'

// The mark, on a control that can take the focus — the element a modal
// parks the focus on carries it too (for Mantine), and is not a control
const marked = "[data-autofocus]:not([disabled]):not([data-focus-park])"

// The primary button — the one set in the signature gradient, by the
// attribute Mantine gives a button for its variant (the one its styles
// are keyed on, see src/main/App.tsx). Found rather than marked, so a
// view has nothing to do for its button to take the focus once there
// is nothing left to fill in
const primaryButton = 'button[data-variant="signatureGradient"]:not([disabled])'

// Fields that have to be filled in. A select is one: it shows its
// choice in an input, which carries the attribute
const requiredFields =
  'input[required]:not([disabled]):not([type="hidden"]), textarea[required]:not([disabled])'

// Content kept in the page but not shown (a view hidden while another
// takes its place) has no box, and cannot take the focus
const allShown = <T extends HTMLElement = HTMLElement>(
  container: HTMLElement,
  selector: string
): T[] => {
  return Array.from(container.querySelectorAll<T>(selector)).filter(
    (element) => {
      return element.getClientRects().length > 0
    }
  )
}

const firstShown = (
  container: HTMLElement,
  selector: string
): null | HTMLElement => {
  return allShown(container, selector)[0] ?? null
}

// A checkbox or a radio is an input, but not a field to fill in
const isField = (element: HTMLElement): boolean => {
  if (element instanceof HTMLTextAreaElement) {
    return true
  }
  return (
    element instanceof HTMLInputElement &&
    ["checkbox", "radio"].includes(element.type) === false
  )
}

// The first field that needs attention: required and still empty
const firstFieldToFill = (container: HTMLElement): null | HTMLElement => {
  const fields = allShown<HTMLInputElement | HTMLTextAreaElement>(
    container,
    requiredFields
  )
  for (const field of fields) {
    if (isField(field) === true && field.value === "") {
      return field
    }
  }
  return null
}

// What the content asks for with nothing left to fill in: its primary
// button — unless a control of the content still has the focus, which
// keeps it (a switcher being moved through with the arrow keys). Where
// the focus is parked is not a control
const primaryButtonToFocus = (container: HTMLElement): null | HTMLElement => {
  const activeElement = document.activeElement
  if (
    activeElement instanceof HTMLElement &&
    activeElement !== container &&
    container.contains(activeElement) === true &&
    activeElement.hasAttribute("data-focus-park") === false
  ) {
    return null
  }
  return firstShown(container, primaryButton)
}

// Focus a control the way the app is being used: it takes the focus
// without the outline while the pointer is in use (see src/main/App.tsx
// for the styles the attribute switches)
const focusControl = (element: HTMLElement): void => {
  showOutline()
  if (keyboardUsed === false) {
    element.setAttribute("data-quiet-focus", "")
    element.addEventListener("blur", handleQuietBlur)
    quietControl = element
  }
  element.focus()
}

/**
 * Focus a field the user asked for — the one a failed validation points
 * to, the one a button of its own acts on, the one named as `outlined`
 * from a modal — which shows its outline whatever is in use, as one
 * that was clicked does. Every focus the app gives a field outside the
 * rule goes through here: focusing it directly would leave a field that
 * already has the focus without its outline as it was. The one
 * exception is the focus given back to the very control that had it
 * (see useModalFocusReturn and useRestoreFocusAfter), which is meant to
 * leave it as it was
 * @param element field to focus, if it is there
 */
export const focusOutlined = (element: null | HTMLElement): void => {
  if (element === null) {
    return
  }
  showOutline()
  element.focus()
}

// A field the app sends the user to shows what it holds with the caret
// after it, so typing adds to it and Backspace takes from it — wherever
// the caret was left, or the start for a field that never had it. Not a
// field that already has the focus: the caret is where the user put it
const placeCaretAtEnd = (element: HTMLElement): void => {
  if (document.activeElement === element) {
    return
  }
  if (
    element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLInputElement &&
      ["password", "text"].includes(element.type) === true)
  ) {
    element.setSelectionRange(element.value.length, element.value.length)
  }
}

/**
 * Focus the field there is something to correct in — the one a failed
 * validation found at fault, the one of a form whose attempt failed —
 * with its outline (see focusOutlined) and the caret after what it
 * holds
 * @param element field to focus, if it is there
 */
export const focusFieldToCorrect = (element: null | HTMLElement): void => {
  if (element === null) {
    return
  }
  placeCaretAtEnd(element)
  focusOutlined(element)
}

// Park the focus where it shows on no control, so that it is not lost:
// on the container when it can take the focus (one rendered with
// `tabIndex={-1}`, see src/main/components/Frame.tsx), else on the
// element a modal holds for that (see src/main/components/Modal.tsx),
// else, for a container that is part of a modal’s content (the scanner
// in one, while it scans), on the modal itself — which keeps Tab within
// the modal, as Mantine’s focus trap goes on from the modal when it
// has the focus. The class is the one Mantine gives a modal’s content.
// A control of the container that still has the focus keeps it (a
// switcher being moved through with the arrow keys). Returns where the
// focus is parked, if it is
const parkFocus = (container: HTMLElement): null | HTMLElement => {
  const activeElement = document.activeElement
  if (
    activeElement instanceof HTMLElement &&
    activeElement !== container &&
    container.contains(activeElement) === true
  ) {
    return activeElement.hasAttribute("data-focus-park") === true
      ? activeElement
      : null
  }
  const park =
    container.hasAttribute("tabindex") === true
      ? container
      : (container.querySelector<HTMLElement>("[data-focus-park]") ??
        container.closest<HTMLElement>(".mantine-Modal-content"))
  park?.focus()
  return park
}

// What the content asks for may not be there yet as it shows: a marked
// button is disabled until what it acts on has loaded (the copy button
// of a mnemonic being derived, the print button while the printer’s
// paper sizes are read), and a field is disabled until another is
// filled. Parked meanwhile, the focus goes on to it once it is there —
// for as long as it is still parked, so never from where the user has
// put it since. Without this the same view would take the focus the
// second time it shows and not the first
let parkWatch: null | { observer: MutationObserver; park: HTMLElement } = null

const stopParkWatch = (): void => {
  if (parkWatch !== null) {
    parkWatch.observer.disconnect()
    parkWatch.park.removeEventListener("blur", handleParkBlur)
    parkWatch = null
  }
}

// Focus leaving the window is not the focus leaving where it is parked
// (see handleQuietBlur)
function handleParkBlur(): void {
  if (document.hasFocus() === true) {
    stopParkWatch()
  }
}

const watchPark = (container: HTMLElement, park: HTMLElement): void => {
  stopParkWatch()
  const observer = new MutationObserver(() => {
    if (document.activeElement !== park) {
      stopParkWatch()
      return
    }
    const target =
      firstShown(container, marked) ??
      firstFieldToFill(container) ??
      firstShown(container, primaryButton)
    if (target !== null) {
      stopParkWatch()
      placeCaretAtEnd(target)
      focusControl(target)
    }
  })
  observer.observe(container, {
    attributeFilter: ["data-autofocus", "disabled"],
    attributes: true,
    childList: true,
    subtree: true,
  })
  park.addEventListener("blur", handleParkBlur)
  parkWatch = { observer: observer, park: park }
}

/**
 * Focus what a container’s content asks for: its marked control, else
 * its first required field still empty, else its primary button, else
 * nothing — the focus is then parked. A field it picks shows its focus
 * the way the app is being used, unless asked for with its outline:
 * for content the user is sent back to (a form whose attempt failed),
 * where the field is the one to correct
 * @param container element holding the controls
 * @param options `outlined` to show a field’s outline whatever is in use (optional)
 */
export const focusContent = (
  container: null | HTMLElement,
  options?: { outlined?: boolean }
): void => {
  if (container === null) {
    return
  }
  const target =
    firstShown(container, marked) ??
    firstFieldToFill(container) ??
    primaryButtonToFocus(container)
  if (target === null) {
    const park = parkFocus(container)
    if (park !== null) {
      watchPark(container, park)
    }
    return
  }
  stopParkWatch()
  if (options !== undefined && options.outlined === true) {
    focusFieldToCorrect(target)
  } else {
    // A field that holds something — one returned to with what was
    // typed in it — takes the caret after it, like every field the app
    // sends the user to (see placeCaretAtEnd)
    placeCaretAtEnd(target)
    focusControl(target)
  }
}

/**
 * Give a modal’s content the focus by the same rule as a view’s, from
 * the element Mantine’s focus trap hands the modal’s initial focus to
 * (see src/main/components/Modal.tsx). One addition: a modal with
 * nothing but its close button gives it the focus, so Enter dismisses
 * a message that has no other answer
 * @param park element the trap focused, first in the modal’s body
 */
export const focusModalContent = (park: HTMLElement): void => {
  const body = park.parentElement
  if (body === null) {
    return
  }
  if (firstShown(body, controls) === null) {
    const closeButton =
      park
        .closest(".mantine-Modal-content")
        ?.querySelector<HTMLElement>(".mantine-Modal-close") ?? null
    if (closeButton !== null) {
      focusControl(closeButton)
    }
    return
  }
  focusContent(body)
}

/**
 * Focus the first field a failed validation found at fault, so the
 * caret is where the correction goes — wherever the focus was when the
 * form was submitted, the button that was clicked included. The field
 * shows its focus however the app is being used: it is the answer to
 * what was just asked.
 *
 * One exception: a passphrase that is too weak is not a fault to
 * correct but a question to answer (see
 * src/main/components/WeakPassphraseDisclaimerModal.tsx), so it does
 * not move the caret. The question’s own answers decide where the
 * focus goes: back to the passphrase field to change it, back to where
 * it was to use it as it is
 * @param errors errors the validation returned, by field path
 * @param paths field paths in the order the fields show
 * @param getInputNode finds a field’s element by its path (the form’s)
 * @param weakPassphraseError error a passphrase that is too weak gets
 */
export const focusFirstInvalidField = (
  errors: Record<string, unknown>,
  paths: string[],
  getInputNode: (path: string) => null | HTMLElement,
  weakPassphraseError?: string
): void => {
  const path = paths.find((candidate) => {
    return candidate in errors && errors[candidate] !== weakPassphraseError
  })
  if (path !== undefined) {
    focusFieldToCorrect(getInputNode(path))
  }
}

// The control named as where the focus goes next, by what leads there:
// a way out of a modal, for when the modal closes, or the way back from
// a view, for when the view it returns to shows again. Set before
// closing or going back, and taken (and so forgotten) as the focus is
// moved. Given as a ref when the control is not there yet — a view
// that is shown again is built again, and the ref is read once it is.
//
// A field named this way shows its focus the way the app is being used
// (the caret without the outline, for the pointer) when the app picked
// it — the field an action has just changed. Named as `outlined`, it
// shows the outline whatever is in use: for a field the user asked for
// by name (the passphrase, from “change” on the weak passphrase
// disclaimer), which is theirs as much as one they clicked
export interface NamedControl {
  element: HTMLElement
  outlined: boolean
}

export interface FocusReturnTarget {
  set: (
    control: null | HTMLElement | RefObject<null | HTMLElement>,
    options?: { outlined?: boolean }
  ) => void
  take: () => null | NamedControl
}

/**
 * Hold the control named as where the focus goes next — for a modal’s
 * `returnFocusTo` (see src/main/components/Modal.tsx) or a view’s
 * useFocusOnShow. Nothing set leaves the focus to what they do
 * otherwise
 * @returns target to hand to the modal or view and to set from what leads back
 */
export const useFocusReturnTarget = (): FocusReturnTarget => {
  const namedRef = useRef<null | {
    control: HTMLElement | RefObject<null | HTMLElement>
    outlined: boolean
  }>(null)
  const set = useCallback(
    (
      control: null | HTMLElement | RefObject<null | HTMLElement>,
      options?: { outlined?: boolean }
    ) => {
      namedRef.current =
        control === null
          ? null
          : {
              control: control,
              outlined: options !== undefined && options.outlined === true,
            }
    },
    []
  )
  const take = useCallback(() => {
    const named = namedRef.current
    namedRef.current = null
    if (named === null) {
      return null
    }
    const element =
      named.control instanceof HTMLElement
        ? named.control
        : named.control.current
    return element === null
      ? null
      : { element: element, outlined: named.outlined }
  }, [])
  return useMemo(() => {
    return { set: set, take: take }
  }, [set, take])
}

// Focus a named control, if it is there to take it. A field shows what
// it holds with the caret after it, and its outline when named so (see
// FocusReturnTarget) — an outline it was focused without comes back.
// One that already has the focus is left as it is, caret included: it
// was named so that nothing else would take the focus from it
const focusNamedControl = (named: null | NamedControl): boolean => {
  if (named === null || named.element.isConnected === false) {
    return false
  }
  const element = named.element
  if (document.activeElement === element) {
    return true
  }
  placeCaretAtEnd(element)
  if (named.outlined === true) {
    focusOutlined(element)
  } else {
    focusControl(element)
  }
  return true
}

/**
 * Move focus into a container when it first shows and whenever what it
 * shows changes — a view arrived at, a step, a secret, the content of a
 * modal. The control that had the focus is gone with the content it was
 * part of, and focus would otherwise fall to the page. Arriving and
 * changing follow one rule, so a form is as ready to fill in when its
 * view opens as when a step leads to it.
 *
 * A container that something else covers or focuses as it first shows
 * leaves arrival out: a modal’s initial focus comes through its focus
 * trap, and a view under a modal has nothing to focus until the modal
 * is answered (which then counts as a change, when the key says so).
 *
 * A way back to a view shown before can name the control that led away
 * from it, and the focus returns there in place of what the rule would
 * pick — back to where it was, as when a modal is cancelled
 * @param key names what the container shows
 * @param onArrival focus when the container first shows, defaults to `true`
 * @param focusReturn holds the control a way back named, if any (optional)
 * @returns ref for the container
 */
export const useFocusOnShow = <T extends HTMLElement>(
  key: string,
  onArrival = true,
  focusReturn?: FocusReturnTarget
): RefObject<null | T> => {
  const containerRef = useRef<null | T>(null)
  const keyRef = useRef<null | string>(null)
  useEffect(() => {
    if (keyRef.current === null) {
      keyRef.current = key
      if (onArrival === true) {
        focusContent(containerRef.current)
      }
    } else if (keyRef.current !== key) {
      keyRef.current = key
      const named = focusReturn === undefined ? null : focusReturn.take()
      if (focusNamedControl(named) === false) {
        focusContent(containerRef.current)
      }
    }
    // Arrival is decided once, as the container first shows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return containerRef
}

/**
 * Return the focus as a popover closes, in place of Mantine’s own
 * return — which gives the focus back to where it was whatever closed
 * the popover, taking it from a field clicked to close it. By the rule
 * modals follow (see useModalFocusReturn): nowhere, when the focus has
 * already left the popover, else where it was when the popover opened,
 * as it was. Read once the click or key that closed the popover has
 * moved the focus itself
 * @param opened popover is open
 * @returns ref for the popover’s content
 */
export const usePopoverFocusReturn = <T extends HTMLElement>(
  opened: boolean
): RefObject<null | T> => {
  const contentRef = useRef<null | T>(null)
  const openerRef = useRef<null | HTMLElement>(null)
  const wasOpenedRef = useRef(false)
  // Before paint, so where the focus was is read before the popover’s
  // focus trap takes it
  useLayoutEffect(() => {
    if (opened === true) {
      if (wasOpenedRef.current === false) {
        wasOpenedRef.current = true
        openerRef.current =
          document.activeElement instanceof HTMLElement &&
          document.activeElement !== document.body
            ? document.activeElement
            : null
      }
      return
    }
    if (wasOpenedRef.current === false) {
      return
    }
    wasOpenedRef.current = false
    const opener = openerRef.current
    openerRef.current = null
    const timeout = window.setTimeout(() => {
      const activeElement = document.activeElement
      const content = contentRef.current
      if (
        activeElement instanceof HTMLElement &&
        activeElement !== document.body &&
        (content === null || content.contains(activeElement) === false)
      ) {
        return
      }
      if (opener !== null && opener.isConnected === true) {
        opener.focus({ preventScroll: true })
      }
    })
    return () => {
      window.clearTimeout(timeout)
    }
  }, [opened])
  return contentRef
}

// Where the focus goes as a modal closes, for a modal whose outcome has
// a say (see useModalFocusReturn): back to where it was when the modal
// opened, or to the control a way out of the modal names
export type FocusReturn = "opener" | FocusReturnTarget

/**
 * Return the focus as a modal closes, in place of Mantine’s own return
 * (which only knows where the focus was, and which the modal turns off
 * — see src/main/components/Modal.tsx). Decided once, after the modal
 * has closed and what is under it shows what the modal changed, so a
 * field is focused holding its new value. In order:
 *
 * - the control a way out of the modal named: the way the app is being
 *   used (the field an action has just changed), or with its outline
 *   when named so (the field the user asked for — see
 *   FocusReturnTarget)
 * - nowhere, when the focus has already left the modal (a way out put
 *   it somewhere itself)
 * - where the focus was when the modal opened, as it was — the user
 *   put it there
 * @param opened modal is open
 * @param rootRef modal’s root element
 * @param focusReturn where the focus goes, or `undefined` to leave it to Mantine
 */
export const useModalFocusReturn = (
  opened: boolean,
  rootRef: RefObject<null | HTMLElement>,
  focusReturn?: FocusReturn
): void => {
  const openerRef = useRef<null | HTMLElement>(null)
  const wasOpenedRef = useRef(false)
  useEffect(() => {
    if (focusReturn === undefined) {
      return
    }
    const target = focusReturn === "opener" ? null : focusReturn
    if (opened === true) {
      if (wasOpenedRef.current === false) {
        wasOpenedRef.current = true
        // Read as the modal opens and before it takes the focus itself
        openerRef.current =
          document.activeElement instanceof HTMLElement &&
          document.activeElement !== document.body
            ? document.activeElement
            : null
        // A control named for an earlier opening does not carry over
        target?.set(null)
      }
      return
    }
    if (wasOpenedRef.current === false) {
      return
    }
    wasOpenedRef.current = false
    const named = target === null ? null : target.take()
    if (focusNamedControl(named) === true) {
      return
    }
    const activeElement = document.activeElement
    const root = rootRef.current
    if (
      activeElement instanceof HTMLElement &&
      activeElement !== document.body &&
      (root === null || root.contains(activeElement) === false)
    ) {
      return
    }
    const opener = openerRef.current
    if (opener !== null && opener.isConnected === true) {
      opener.focus()
    }
  }, [focusReturn, opened, rootRef])
  // A modal opened by the focus leaving a field (the weak passphrase
  // disclaimer, as its field is left) opens between two controls: the
  // field has given the focus up and the one clicked or tabbed to does
  // not have it yet, so there is nothing to read above. That control
  // takes the focus next, and is where the focus was — the modal’s own
  // take comes after, and is not it
  useEffect(() => {
    if (
      focusReturn === undefined ||
      opened === false ||
      openerRef.current !== null
    ) {
      return
    }
    const handleFocusIn = (event: FocusEvent) => {
      const root = rootRef.current
      if (
        event.target instanceof HTMLElement &&
        (root === null || root.contains(event.target) === false)
      ) {
        openerRef.current = event.target
      }
    }
    document.addEventListener("focusin", handleFocusIn, {
      capture: true,
      once: true,
    })
    return () => {
      document.removeEventListener("focusin", handleFocusIn, true)
    }
  }, [focusReturn, opened, rootRef])
}

/**
 * Give the focus back when work ends — a control is disabled while the
 * work it started runs, which takes the focus from it, and without
 * this a failed attempt would leave nothing focused beside the field
 * to correct. Never from where the user has put the focus since: work
 * can take a while and leave the rest of the view usable (a print), and
 * a control clicked meanwhile keeps the focus. Otherwise the focus
 * goes, in order, to:
 *
 * - the control named by what started the work — for work started from
 *   a modal that closes as it starts (a confirmation): its button is
 *   what had the focus, and is gone once the modal has closed, which
 *   may be before or after the work ends. The control that led to that
 *   modal stands in for it, whichever comes first
 * - the control that had the focus as the work started, when it is
 *   still there
 * - the container’s content — for a form that was replaced meanwhile,
 *   with its outline when that is a field, as it is the one to correct
 *
 * Work that covers the window (see src/main/utilities/cover.ts) leaves
 * the views inert for a moment after it ends — the cover lifts once the
 * frame that ended the work has been painted — and nothing inert takes
 * the focus, so the focus is given back as the cover lifts
 * @param busy work is under way
 * @param fallback `focusReturn` holding a named control and `containerRef` for a container, both optional
 */
export const useRestoreFocusAfter = (
  busy: boolean,
  fallback?: {
    containerRef?: RefObject<null | HTMLElement>
    focusReturn?: FocusReturnTarget
  }
): void => {
  const containerRef = fallback?.containerRef
  const focusReturn = fallback?.focusReturn
  const elementRef = useRef<null | HTMLElement>(null)
  const startedRef = useRef(false)
  const covered = useCovered()
  // Before paint, so the focus is read before the browser takes it from
  // the control that was just disabled, and given back with the frame
  // that enables it again
  useLayoutEffect(() => {
    if (busy === true) {
      // Read once, as the work starts — a cover showing later would
      // otherwise have the focus read again, after it took it
      if (startedRef.current === false) {
        startedRef.current = true
        elementRef.current =
          document.activeElement instanceof HTMLElement &&
          document.activeElement !== document.body
            ? document.activeElement
            : null
      }
      return
    }
    if (startedRef.current === false || covered === true) {
      return
    }
    startedRef.current = false
    const element = elementRef.current
    elementRef.current = null
    // Taken whether it is used or not, so it does not outlive the work
    // it was named for
    const named = focusReturn === undefined ? null : focusReturn.take()
    // A control other than the one the work started from has the focus:
    // the user put it there meanwhile. Not one in a modal that has
    // closed and is fading out (see src/main/components/Modal.tsx) —
    // the answer that ended the work was given there (a confirmation
    // declined), and that control is about to go
    const activeElement = document.activeElement
    if (
      activeElement instanceof HTMLElement &&
      activeElement !== element &&
      activeElement.matches(focusables) === true &&
      activeElement.closest("[data-modal-closed]") === null
    ) {
      return
    }
    if (focusNamedControl(named) === true) {
      return
    }
    if (element !== null && element.isConnected === true) {
      element.focus()
    } else if (containerRef !== undefined) {
      focusContent(containerRef.current, { outlined: true })
    }
  }, [busy, containerRef, covered, focusReturn])
}
