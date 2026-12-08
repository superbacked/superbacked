import { useEffect, useState } from "react"

/**
 * Tell whether a YubiKey is awaiting touch for work under way — the
 * hardware reports it as the key starts blinking (see onTouchRequired
 * in src/utilities/yubikey/otp.ts), so the touch step shows at that
 * exact moment and slots that answer without a touch show none.
 *
 * The report reaches every listener of the window, whichever work asked
 * the key — so it only counts while this work runs, and is forgotten as
 * the work starts and as it ends: a report left from another run never
 * shows the step
 * @param busy work that may ask the key is under way
 * @returns `true` while the key awaits touch for that work
 */
export const useYubiKeyTouchAwaited = (busy: boolean): boolean => {
  const [touchAwaited, setTouchAwaited] = useState(false)
  const [wasBusy, setWasBusy] = useState(busy)
  // Adjusted while rendering rather than in an effect — React’s pattern
  // for state that follows props, so a stale report cannot render
  if (busy !== wasBusy) {
    setWasBusy(busy)
    setTouchAwaited(false)
  }
  useEffect(() => {
    return window.api.events.yubikeyTouchRequired(() => {
      setTouchAwaited(true)
    })
  }, [])
  return touchAwaited === true && busy === true
}
