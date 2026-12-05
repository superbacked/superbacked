import { RefObject, useEffect, useLayoutEffect, useRef } from "react"

// Where keyboard focus goes when the app moves it, so it never falls
// to nothing: to what a container marks with `data-autofocus` (the
// field typing starts in, or the primary button — the mark Mantine’s
// modals take their initial focus from), else to its first control.
// A field that already holds a value is the exception: the app cannot
// tell which field is to be edited, so the focus is parked on the
// container instead — nothing shows as focused, and Tab starts at the
// container’s first control.

// A modal’s close button is never where focus is sent (Enter would
// close the modal) — the class is the one Mantine gives it
const controls =
  'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]):not(.mantine-Modal-close), [tabindex]:not([tabindex="-1"])'

// Content kept in the page but not shown (a view hidden while another
// takes its place) has no box, and cannot take the focus
const firstShown = (
  container: HTMLElement,
  selector: string
): null | HTMLElement => {
  for (const element of Array.from(
    container.querySelectorAll<HTMLElement>(selector)
  )) {
    if (element.getClientRects().length > 0) {
      return element
    }
  }
  return null
}

// A field typing goes in (a select shows its choice in one too) that
// already holds a value — checkboxes and radios always have one, and
// are not fields in that sense
const isFilledField = (element: HTMLElement): boolean => {
  if (element instanceof HTMLTextAreaElement) {
    return element.value !== ""
  }
  if (element instanceof HTMLInputElement) {
    return (
      ["checkbox", "radio"].includes(element.type) === false &&
      element.value !== ""
    )
  }
  return false
}

// Park the focus on the container itself, so that it is not lost while
// no control shows as focused. A control of the container that still
// has the focus keeps it (a switcher being moved through with the arrow
// keys). The container can take the focus only for as long as it holds
// it — a click on its background afterwards focuses nothing, as before
const parkFocus = (container: HTMLElement): void => {
  const activeElement = document.activeElement
  if (
    activeElement !== null &&
    activeElement !== container &&
    container.contains(activeElement) === true
  ) {
    return
  }
  if (container.hasAttribute("tabindex") === false) {
    container.setAttribute("tabindex", "-1")
    container.addEventListener(
      "blur",
      () => {
        container.removeAttribute("tabindex")
      },
      { once: true }
    )
  }
  // The container is not a control — a ring around it would say it is
  container.style.outline = "none"
  container.focus()
}

/**
 * Focus a container’s marked control, or its first one — unless that
 * is a field already holding a value, in which case the focus is
 * parked on the container
 * @param container element holding the controls
 */
export const focusContent = (container: null | HTMLElement): void => {
  if (container === null) {
    return
  }
  const target =
    firstShown(container, "[data-autofocus]:not([disabled])") ??
    firstShown(container, controls)
  if (target === null) {
    return
  }
  if (isFilledField(target) === true) {
    parkFocus(container)
    return
  }
  target.focus()
}

/**
 * Focus the first field a failed validation found at fault, so the
 * caret is where the correction goes — wherever the focus was when the
 * form was submitted, the button that was clicked included.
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

/**
 * Move focus into a container whenever what it shows changes — a step,
 * a secret, the content of a modal. The control that had the focus is
 * gone with the content it was part of, and focus would otherwise fall
 * to the page. Not on arrival: a view takes no focus until asked
 * @param key names what the container shows
 * @returns ref for the container
 */
export const useFocusOnChange = <T extends HTMLElement>(
  key: string
): RefObject<null | T> => {
  const containerRef = useRef<null | T>(null)
  const keyRef = useRef(key)
  useEffect(() => {
    if (keyRef.current !== key) {
      keyRef.current = key
      focusContent(containerRef.current)
    }
  }, [key])
  return containerRef
}

/**
 * Give the focus back when work ends — a control is disabled while the
 * work it started runs, which takes the focus from it, and without
 * this a failed attempt would leave nothing focused beside the field
 * to correct. When the control is gone (the form was replaced
 * meanwhile), the container’s marked control takes the focus instead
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
