import { t } from "i18next"

import { showInNotificationSlot } from "@/src/main/utilities/notificationSlot"
import { defaultClipboardClearSeconds } from "@/src/shared/clipboardClearSeconds"

// Copy a secret and schedule its deferred clearing — the write stays in
// the renderer (navigator.clipboard needs only a focused window, no
// helper process), while the conditional clear runs in the main process
// (see src/handlers/scheduleClipboardClear.ts), where the timer
// survives navigation and window close. Scheduling precedes the write:
// when no clear can be established, its rejection lands here before
// anything is on the clipboard — the toast would otherwise announce a
// wipe that cannot happen. The pending clear is conditional on the
// clipboard still holding the text, so it stays a no-op should the
// write itself fail. The toast announces the wipe up front — same
// wording as the command-line interface’s clear flow — so the clipboard
// never clears by surprise.
export const copySecretText = async (text: string): Promise<void> => {
  await window.api.invoke.scheduleClipboardClear(text)
  await navigator.clipboard.writeText(text)
  const seconds =
    window.api.invokeSync.getConfig("clipboardClearSeconds") ??
    defaultClipboardClearSeconds
  // Copied again while the toast shows, it is said again in its place
  // — with a sign that the copy was taken, and its time anew, as the
  // clearing was scheduled anew (see
  // src/main/utilities/notificationSlot.ts)
  showInNotificationSlot("copy", {
    message: t("common.copiedToClipboard", { count: seconds }),
  })
}

// A field text is typed in, whose selection is a part of what it holds
const isTextField = (
  element: null | Element
): element is HTMLInputElement | HTMLTextAreaElement => {
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement
  )
}

// The text selected where the focus is: the part of a field that is
// selected, else what is selected on the page. `null` where the browser
// is left to it — a field that hides what it holds, which it lets
// nothing be copied from, and one with no selection to read (a kind of
// field that has none)
const getSelectedText = (): null | string => {
  const activeElement = document.activeElement
  if (isTextField(activeElement) === true) {
    if (
      activeElement instanceof HTMLInputElement &&
      activeElement.type === "password"
    ) {
      return null
    }
    const { selectionEnd, selectionStart, value } = activeElement
    if (selectionStart === null || selectionEnd === null) {
      return null
    }
    return value.substring(selectionStart, selectionEnd)
  }
  return document.getSelection()?.toString() ?? ""
}

// Text copied or cut by hand goes the way of text copied with a button:
// through copySecretText above, so it is cleared from the clipboard and
// said to be. Whatever the way — the keyboard, the Edit menu or the
// menu of a right click, which all end in one of these two events. Left
// to the browser, the text would stay on the clipboard for good and
// nothing would say it was copied: the less careful way would be the
// less protected one.
//
// The copy is taken over, not followed: the text the browser would put
// on the clipboard is not always the text read from the selection (line
// breaks between paragraphs, for one), and the clearing only runs while
// the clipboard holds the very text it was scheduled for.
//
// Everything is treated alike, a secret or not — nothing tells them
// apart in a selection, and the buttons clear what they copy too
const handleCopyOrCut = (event: ClipboardEvent) => {
  const text = getSelectedText()
  // Nothing selected, or nothing the browser lets be copied: it does
  // what it does, which is nothing
  if (text === null || text === "") {
    return
  }
  if (event.type === "cut") {
    // Only what can be changed is cut — elsewhere a cut does nothing,
    // and must not turn into a copy
    const activeElement = document.activeElement
    if (
      isTextField(activeElement) === false ||
      activeElement.readOnly === true ||
      activeElement.disabled === true
    ) {
      return
    }
    event.preventDefault()
    // Removed as the browser would have removed it: through the
    // field’s own editing, so the field says it changed and the
    // removal can be undone (see insertAtCursor in
    // src/main/utilities/selection.ts)
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    document.execCommand("delete")
  } else {
    event.preventDefault()
  }
  void copySecretText(text)
}

/**
 * Handle every copy and cut made in the window by hand like a copy made
 * with a button
 * @returns function that stops handling them
 */
export const watchCopies = (): (() => void) => {
  document.addEventListener("copy", handleCopyOrCut)
  document.addEventListener("cut", handleCopyOrCut)
  return () => {
    document.removeEventListener("copy", handleCopyOrCut)
    document.removeEventListener("cut", handleCopyOrCut)
  }
}
