import confirmationSound from "@/src/main/confirmation.wav"

const audio = new Audio(confirmationSound)

// The sound of a block read — scanned, dropped or chosen, by the
// scanner or by a view that takes blocks without it (see
// src/main/components/Scanner.tsx and
// src/main/routes/VerifyBlockIntegrity.tsx)
export const playConfirmationSound = async (): Promise<void> => {
  await audio.play()
}
