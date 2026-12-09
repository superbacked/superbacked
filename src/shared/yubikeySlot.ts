import { Slot } from "@/src/utilities/yubikey/otp"

// A YubiKey slot as an option holds it — the option of a select, of the
// command line or of the settings, which is text — where the YubiKey
// code takes a number (see Slot in src/utilities/yubikey/otp.ts)
export type SlotOption = "1" | "2"

/**
 * Get the slot an option stands for
 * @param option slot as a select, the command line or the settings hold it
 * @returns slot as the YubiKey code takes it
 */
export const toSlot = (option: SlotOption): Slot => {
  return option === "1" ? 1 : 2
}
