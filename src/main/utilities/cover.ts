import { useEffect, useSyncExternalStore } from "react"

// What is behind a cover is out of sight, so it is out of reach as well:
// while anything covers the window (the launch terms, the loading
// overlay), the views are inert — no control in them takes the focus or
// a key (see the wrapper in src/main/App.tsx). Modals are not part of
// the views, so the ones that show above a cover stay usable.
//
// The launch terms are tracked on their own too, as more than the views
// waits for them: the menu’s items (see src/menu.ts) and drops (see
// src/main/components/Dropzone.tsx)

let covers = 0
let launchTermsAccepted = false
const listeners = new Set<() => void>()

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

/**
 * Cover the window while active
 * @param active cover is showing
 */
export const useCover = (active: boolean): void => {
  useEffect(() => {
    if (active === false) {
      return
    }
    covers += 1
    notify()
    return () => {
      covers -= 1
      notify()
    }
  }, [active])
}

/**
 * Tell whether anything covers the window
 * @returns `true` while a cover is showing
 */
export const useCovered = (): boolean => {
  return useSyncExternalStore(subscribe, () => {
    return covers > 0
  })
}

/**
 * Accept the launch terms, for as long as the window’s page lives
 */
export const acceptLaunchTerms = (): void => {
  launchTermsAccepted = true
  void window.api.invoke.enableModes(["ready"])
  notify()
}

/**
 * Tell whether anything covers the window right now — for an event
 * handler, which asks as the event lands rather than as it rendered
 * @returns `true` while a cover is showing
 */
export const isCovered = (): boolean => {
  return covers > 0
}

/**
 * Tell whether the launch terms are accepted
 * @returns `true` once they are
 */
export const useLaunchTermsAccepted = (): boolean => {
  return useSyncExternalStore(subscribe, () => {
    return launchTermsAccepted
  })
}
