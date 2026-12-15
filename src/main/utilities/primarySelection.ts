// On Linux, text that is selected fills the primary selection — a
// second clipboard, which a middle click pastes — with no copy made.
// Nothing clears it: the clearing that follows a copy (see
// src/main/utilities/clipboard.ts) is of the clipboard, and a secret
// only selected would stay there for whichever application takes the
// focus next. Chromium fills it for every selection and cannot be told
// not to, so the main process empties it right after (see
// clearPrimarySelection in src/utilities/clipboard.ts). What is given
// up is pasting with a middle click what was selected in the window.
// On X11, where emptying the primary selection means taking it, text
// selected in another application is given up too once something is
// selected here — and no client is kept from reading it there anyway

// How long after a selection the primary selection is emptied, in
// milliseconds — after Chromium has filled it, which it does at each
// step of a selection made with the keyboard and as the mouse button is
// let go
const clearDelay = 50

let timer: null | number = null

// Whether text was selected while the primary selection was about to be
// emptied — Chromium may fill it again after that, so it is emptied
// once more
let clearAgain = false

// Whether text is selected where the focus is: in a field, else on the
// page. A field of a type that has no selection range (an email
// address, a number) cannot say, so it counts as selected
const hasSelection = (): boolean => {
  const activeElement = document.activeElement
  if (
    activeElement instanceof HTMLInputElement ||
    activeElement instanceof HTMLTextAreaElement
  ) {
    const { selectionEnd, selectionStart } = activeElement
    if (
      selectionStart === null ||
      selectionEnd === null ||
      selectionStart !== selectionEnd
    ) {
      return true
    }
  }
  const selection = document.getSelection()
  return selection !== null && selection.isCollapsed === false
}

// A clear that fails leaves the primary selection as Chromium filled
// it, which is where things stood without this module — there is
// nothing to undo and nothing the user could act on
const clear = () => {
  window.api.invoke.clearPrimarySelection().catch(() => undefined)
}

// Selections that keep coming (an arrow key held with Shift) do not put
// the clearing off: it runs every clearDelay while they last and once
// more after the last one
const scheduleClear = () => {
  timer = window.setTimeout(() => {
    timer = null
    clear()
    if (clearAgain === true) {
      clearAgain = false
      scheduleClear()
    }
  }, clearDelay)
}

// The selection changing says most of it. The mouse button and the key
// let go say the rest: a selection held still before it is let go
// changes no more, and the mouse button let go is when Chromium fills
// the primary selection
const handleSelection = () => {
  if (hasSelection() === false) {
    return
  }
  if (timer !== null) {
    clearAgain = true
    return
  }
  scheduleClear()
}

/**
 * Keep text selected in the window out of the primary selection —
 * Linux only, as no other platform has one
 * @returns function that stops doing so
 */
export const watchSelections = (): (() => void) => {
  if (window.api.platform !== "linux") {
    return () => undefined
  }
  document.addEventListener("selectionchange", handleSelection)
  document.addEventListener("mouseup", handleSelection, true)
  document.addEventListener("keyup", handleSelection, true)
  return () => {
    document.removeEventListener("selectionchange", handleSelection)
    document.removeEventListener("mouseup", handleSelection, true)
    document.removeEventListener("keyup", handleSelection, true)
    if (timer !== null) {
      window.clearTimeout(timer)
    }
    timer = null
    clearAgain = false
  }
}
