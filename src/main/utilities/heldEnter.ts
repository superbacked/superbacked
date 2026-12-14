// A key held down repeats, and each repeat of Enter would press
// whatever the press before it brought the focus to — a form is
// submitted, then the question it opens is answered, then the button
// behind it is pressed, none of it seen. One press of Enter is one
// action, however long it is held.
//
// The one thing left to repeat is a line break in a field of several
// lines: what the browser itself does with the key there, in the field
// the press began in. A field that takes the key for itself (a
// passphrase that submits its form) prevents that, so it does not
// repeat either

// Whether the Enter held now may repeat, and in which field
let repeatsIn: null | EventTarget = null

// Before anything else hears the key: a repeat is stopped here unless
// it is a line break going on
const handleKeyDownFirst = (event: KeyboardEvent) => {
  if (event.key !== "Enter") {
    return
  }
  if (event.repeat === false) {
    repeatsIn = null
    return
  }
  if (repeatsIn !== null && event.target === repeatsIn) {
    return
  }
  event.preventDefault()
  event.stopImmediatePropagation()
}

// After everything else heard the press: it may repeat where nothing
// took it and the browser breaks a line. A press whose propagation was
// stopped never gets here, and does not repeat
const handleKeyDownLast = (event: KeyboardEvent) => {
  if (
    event.key === "Enter" &&
    event.repeat === false &&
    event.defaultPrevented === false &&
    event.target instanceof HTMLTextAreaElement
  ) {
    repeatsIn = event.target
  }
}

/**
 * Have Enter act once per press in the window, however long it is held
 * @returns function that stops doing so
 */
export const watchHeldEnter = (): (() => void) => {
  window.addEventListener("keydown", handleKeyDownFirst, true)
  window.addEventListener("keydown", handleKeyDownLast)
  return () => {
    window.removeEventListener("keydown", handleKeyDownFirst, true)
    window.removeEventListener("keydown", handleKeyDownLast)
  }
}
