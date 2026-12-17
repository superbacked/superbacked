import { useCallback, useState } from "react"

import { SlotOption } from "@/src/shared/yubikeySlot"

// The default YubiKey slot — the slot last used (never its secret), like
// the selected printer — read once per mount, as invokeSync is a
// synchronous IPC round-trip that must stay out of the render path, and
// persisted only when actually used so a hidden control never overwrites
// a real choice
export const useDefaultYubiKeySlot = (): {
  defaultSlot: SlotOption
  setDefaultSlot: (slot: SlotOption) => void
} => {
  const [defaultSlot] = useState(
    () =>
      window.api.invokeSync.getConfig("yubikey")?.challengeResponseSlot ?? "2"
  )
  const setDefaultSlot = useCallback((slot: SlotOption) => {
    window.api.invokeSync.setConfig("yubikey", {
      ...window.api.invokeSync.getConfig("yubikey"),
      challengeResponseSlot: slot,
    })
  }, [])
  return { defaultSlot, setDefaultSlot }
}
