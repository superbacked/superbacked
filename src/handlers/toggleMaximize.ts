import { getMainWindow } from "@/src/index"
import { getSenderWindow } from "@/src/utilities/ipc/handleContext"

export default function toggleMaximize(): void {
  const window = getSenderWindow() ?? getMainWindow()
  if (window !== null) {
    if (window.isMaximized() === true) {
      window.unmaximize()
    } else {
      window.maximize()
    }
  }
}
