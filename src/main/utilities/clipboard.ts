import { t } from "i18next"

import { showInNotificationSlot } from "@/src/main/utilities/notificationSlot"
import { defaultClipboardClearSeconds } from "@/src/shared/clipboardClearSeconds"

// The question asked before text is copied where the clipboard cannot
// be cleared (see copySecretText below), answered by the modal mounted
// for the whole window (see
// src/main/components/CopyWithoutClearingClipboard.tsx). One is pending
// at a time: asked again while one waits, the one waiting is answered
// no
let answerPendingConfirmation: null | ((confirmed: boolean) => void) = null
const confirmationListeners = new Set<() => void>()

const setPendingConfirmation = (
  answer: null | ((confirmed: boolean) => void)
) => {
  answerPendingConfirmation = answer
  for (const listener of confirmationListeners) {
    listener()
  }
}

export const subscribeToCopyConfirmation = (
  listener: () => void
): (() => void) => {
  confirmationListeners.add(listener)
  return () => {
    confirmationListeners.delete(listener)
  }
}

export const isCopyConfirmationPending = (): boolean => {
  return answerPendingConfirmation !== null
}

export const answerCopyConfirmation = (confirmed: boolean) => {
  const answer = answerPendingConfirmation
  setPendingConfirmation(null)
  answer?.(confirmed)
}

const confirmCopyWithoutClearing = async (): Promise<boolean> => {
  answerCopyConfirmation(false)
  return new Promise((resolve) => {
    setPendingConfirmation(resolve)
  })
}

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
//
// Where the clipboard cannot be cleared at all (Wayland without
// wl-clipboard), the text would stay on it for good: that is asked
// about first, every time, so the toast that follows has no clearing
// to announce. A copy that fails is said to have failed, as text taken
// for copied is pasted from a clipboard that holds something else.
//
// Returns whether the text was copied
export const copySecretText = async (text: string): Promise<boolean> => {
  try {
    const clearing = await window.api.invoke.scheduleClipboardClear(text)
    if (clearing === false && (await confirmCopyWithoutClearing()) === false) {
      return false
    }
    await navigator.clipboard.writeText(text)
    const seconds =
      window.api.invokeSync.getConfig("clipboardClearSeconds") ??
      defaultClipboardClearSeconds
    // Copied again while the toast shows, it is said again in its place
    // — with a sign that the copy was taken, and its time anew, as the
    // clearing was scheduled anew (see
    // src/main/utilities/notificationSlot.ts)
    showInNotificationSlot("copy", {
      message:
        clearing === true
          ? t("common.copiedToClipboard", { count: seconds })
          : t("common.copiedToClipboardNotCleared"),
    })
    return true
  } catch {
    showInNotificationSlot("copy", {
      message: t("common.couldNotCopyToClipboard"),
    })
    return false
  }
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
// selected, else what is selected on the page — also where the focus is
// on an input with no selection of its own (a switch, a checkbox), which
// leaves what is selected on the page as it is. `null` where the browser
// is left to it: a field that hides what it holds, which it lets nothing
// be copied from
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
    if (selectionStart !== null && selectionEnd !== null) {
      return value.substring(selectionStart, selectionEnd)
    }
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
  if (event.type === "copy") {
    event.preventDefault()
    void copySecretText(text)
    return
  }
  // Only what can be changed is cut — elsewhere a cut does nothing, and
  // must not turn into a copy
  const field = document.activeElement
  if (
    isTextField(field) === false ||
    field.readOnly === true ||
    field.disabled === true
  ) {
    return
  }
  event.preventDefault()
  const { selectionEnd, selectionStart } = field
  void (async () => {
    // What is cut is removed once it is copied and no sooner: a copy
    // that failed, or was not gone through with, would otherwise leave
    // the text nowhere
    if ((await copySecretText(text)) === false || field.isConnected === false) {
      return
    }
    // Removed as the browser would have removed it: through the field’s
    // own editing, so the field says it changed and the removal can be
    // undone (see insertAtCursor in src/main/utilities/selection.ts).
    // The selection is put back first, as the question asked before a
    // copy takes the focus from the field
    field.focus()
    field.setSelectionRange(selectionStart, selectionEnd)
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    document.execCommand("delete")
  })()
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
