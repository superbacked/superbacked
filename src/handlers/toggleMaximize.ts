import { getSenderWindow } from "@/src/utilities/ipc/handleContext"
import { getMainWindow } from "@/src/windows"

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
