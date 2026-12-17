import { clearPrimarySelection } from "@/src/utilities/clipboard"

// Empties the primary selection for the window, which asks as text is
// selected in it (see src/main/utilities/primarySelection.ts)
export default (): Promise<void> => {
  clearPrimarySelection()
  return Promise.resolve()
}
