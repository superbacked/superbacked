import {
  RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react"

// Where keyboard focus goes when the app moves it, and whether it
// shows — two questions, answered apart.
//
// Where, by what is known, most certain first:
//
// - the app names the control: the field a failed validation found at
//   fault, the control that had the focus before work disabled it, or
//   the one a modal’s outcome points to as it closes
// - the code marks it with `data-autofocus` (the mark Mantine’s modals
//   take their initial focus from): the answer where it cannot be
//   inferred — a view’s primary button, a field that takes the focus
//   whatever it holds
// - else the first field that needs attention: enabled, required and
//   empty
// - else none: the focus is parked where it shows on no control, and
//   Tab goes on to the first one
//
// Whether it shows follows how the app is being used. With the keyboard
// the focused control is outlined, as ever. With the pointer a field
// the app focused takes the caret without the outline, so nothing looks
// chosen that was not — until a key is pressed, as the keyboard then
// acts on that field and it has to show, or the field is clicked.
// Buttons need no help: the browser already outlines them for the
// keyboard only.

// Whether the last thing used was the keyboard. Keys held for a
// shortcut do not count, as they act on the app, not on a control
let keyboardUsed = false

// The field focused without its outline, if any
let quietField: null | HTMLElement = null

const showOutline = (): void => {
  if (quietField !== null) {
    quietField.removeAttribute("data-quiet-focus")
    quietField = null
  }
}

// The field is quiet for as long as it keeps the focus. Focus leaving
// the window (switching apps) is not the field losing it: the field has
// it again when the window does. The listener stays on a field once
// added (adding it again does nothing) and only acts for the quiet one
const handleFieldBlur = (event: FocusEvent): void => {
  if (event.currentTarget !== quietField || document.hasFocus() === false) {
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

window.addEventListener(
  "pointerdown",
  (event) => {
    keyboardUsed = false
    // A click on the field itself asks for it. A click elsewhere either
    // takes the focus from it, which ends the quiet too, or leaves it
    // as it is (the title bar, a button that keeps the focus in place)
    if (
      quietField !== null &&
      event.target instanceof Node &&
      quietField.contains(event.target) === true
    ) {
      showOutline()
    }
  },
  true
)

// A modal’s close button is never where focus is sent while the modal
// has anything else (Enter would close the modal) — the class is the
// one Mantine gives it
const controls =
  'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]):not(.mantine-Modal-close), [tabindex]:not([tabindex="-1"])'

// The mark, on a control that can take the focus — the element a modal
// parks the focus on carries it too (for Mantine), and is not a control
const marked = "[data-autofocus]:not([disabled]):not([data-focus-park])"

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

// Focus a control the way the app is being used: a field takes the
// caret without the outline while the pointer is in use (see
// src/main/App.tsx for the style the attribute switches)
const focusControl = (element: HTMLElement): void => {
  showOutline()
  if (keyboardUsed === false && isField(element) === true) {
    element.setAttribute("data-quiet-focus", "")
    element.addEventListener("blur", handleFieldBlur)
    quietField = element
  }
  element.focus()
}

// Park the focus where it shows on no control, so that it is not lost:
// on the container when it can take the focus (one rendered with
// `tabIndex={-1}`, see src/main/components/Frame.tsx), else on the
// element a modal holds for that (see src/main/components/Modal.tsx).
// A control of the container that still has the focus keeps it (a
// switcher being moved through with the arrow keys)
const parkFocus = (container: HTMLElement): void => {
  const activeElement = document.activeElement
  if (
    activeElement !== null &&
    activeElement !== container &&
    container.contains(activeElement) === true
  ) {
    return
  }
  if (container.hasAttribute("tabindex") === true) {
    container.focus()
    return
  }
  container.querySelector<HTMLElement>("[data-focus-park]")?.focus()
}

/**
 * Focus what a container’s content asks for: its marked control, else
 * its first required field still empty, else nothing — the focus is
 * then parked
 * @param container element holding the controls
 */
export const focusContent = (container: null | HTMLElement): void => {
  if (container === null) {
    return
  }
  const target = firstShown(container, marked) ?? firstFieldToFill(container)
  if (target === null) {
    parkFocus(container)
    return
  }
  focusControl(target)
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
    park
      .closest(".mantine-Modal-content")
      ?.querySelector<HTMLElement>(".mantine-Modal-close")
      ?.focus()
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
    getInputNode(path)?.focus()
  }
}

// The control named as where the focus goes next, by what leads there:
// a way out of a modal, for when the modal closes, or the way back from
// a view, for when the view it returns to shows again. Set before
// closing or going back, and taken (and so forgotten) as the focus is
// moved. Given as a ref when the control is not there yet — a view
// that is shown again is built again, and the ref is read once it is
export interface FocusReturnTarget {
  set: (control: null | HTMLElement | RefObject<null | HTMLElement>) => void
  take: () => null | HTMLElement
}

/**
 * Hold the control named as where the focus goes next — for a modal’s
 * `returnFocusTo` (see src/main/components/Modal.tsx) or a view’s
 * useFocusOnShow. Nothing set leaves the focus to what they do
 * otherwise
 * @returns target to hand to the modal or view and to set from what leads back
 */
export const useFocusReturnTarget = (): FocusReturnTarget => {
  const namedRef = useRef<null | HTMLElement | RefObject<null | HTMLElement>>(
    null
  )
  const set = useCallback(
    (control: null | HTMLElement | RefObject<null | HTMLElement>) => {
      namedRef.current = control
    },
    []
  )
  const take = useCallback(() => {
    const named = namedRef.current
    namedRef.current = null
    if (named === null || named instanceof HTMLElement) {
      return named
    }
    return named.current
  }, [])
  return useMemo(() => {
    return { set: set, take: take }
  }, [set, take])
}

// A field named as the place to go on from shows what it holds with the
// caret after it
const focusNamedControl = (element: HTMLElement): void => {
  if (
    element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLInputElement &&
      ["password", "text"].includes(element.type) === true)
  ) {
    element.setSelectionRange(element.value.length, element.value.length)
  }
  focusControl(element)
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
      if (named !== null && named.isConnected === true) {
        focusNamedControl(named)
      } else {
        focusContent(containerRef.current)
      }
    }
    // Arrival is decided once, as the container first shows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return containerRef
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
 * - the control a way out of the modal named, the way the app is being
 *   used (the field an action has just changed)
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
    if (named !== null && named.isConnected === true) {
      focusNamedControl(named)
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
}

/**
 * Give the focus back when work ends — a control is disabled while the
 * work it started runs, which takes the focus from it, and without
 * this a failed attempt would leave nothing focused beside the field
 * to correct. When the control is gone (the form was replaced
 * meanwhile), the container’s content takes the focus instead
 * @param busy work is under way
 * @param containerRef container to fall back on
 */
export const useRestoreFocusAfter = (
  busy: boolean,
  containerRef?: RefObject<null | HTMLElement>
): void => {
  const elementRef = useRef<null | HTMLElement>(null)
  const startedRef = useRef(false)
  // Before paint, so the focus is read before the browser takes it from
  // the control that was just disabled, and given back with the frame
  // that enables it again
  useLayoutEffect(() => {
    if (busy === true) {
      startedRef.current = true
      elementRef.current =
        document.activeElement instanceof HTMLElement &&
        document.activeElement !== document.body
          ? document.activeElement
          : null
      return
    }
    if (startedRef.current === false) {
      return
    }
    startedRef.current = false
    const element = elementRef.current
    elementRef.current = null
    if (element !== null && element.isConnected === true) {
      element.focus()
    } else if (containerRef !== undefined) {
      focusContent(containerRef.current)
    }
  }, [busy, containerRef])
}
