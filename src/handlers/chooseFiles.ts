import { dialog } from "electron"
import { readFile, stat } from "fs/promises"
import { basename, extname } from "path"

import { getSenderWindow } from "@/src/utilities/ipc/handleContext"
import { getMainWindow } from "@/src/windows"

// The keyboard’s way to what is otherwise dropped on the window: the
// system’s file dialog, answering in the shape a drop is handled in, so
// what is chosen goes down the same path as what is dropped. The
// renderer is told about what the user picked in the dialog and nothing
// else — in this dialog it names no path of its own (the handlers that
// create and restore archives take the paths the window gives them,
// chosen or dropped)

// What to pick: files or folders for an archive to be made from — in
// one dialog where the system has one that takes both (macOS), apart
// elsewhere — or the one archive a restored block points at
export type ChooseFilesKind =
  "archive" | "files" | "filesAndFolders" | "folders"

// A file or folder as the file manager holds it (see
// FileWithAbsolutePath in src/main/components/FileManager.tsx)
export interface ChosenFile {
  absolutePath: string
  name: string
  size: number
  type: string
}

// A block saved as a file, read whole — the renderer decodes it like a
// dropped one (see src/main/utilities/fileToImageData.ts). A file of
// another type or over the largest size is not read, and has no data —
// not a block as the app saves them, refused as a dropped one is
export interface ChosenBlockFile {
  data: null | Uint8Array
  name: string
  type: string
}

// The largest block file read, as for a dropped one (see
// src/main/components/Scanner.tsx)
const maxBlockFileSize = 1024 ** 2

const blockFileTypes: Record<string, string> = {
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".pdf": "application/pdf",
}

const getWindow = () => {
  const window = getSenderWindow() ?? getMainWindow()
  if (window === null) {
    throw new Error("Could not get sender window")
  }
  return window
}

/**
 * Choose files or folders with the system’s dialog
 * @param kind what to pick
 * @returns what was picked, empty when the dialog was cancelled
 */
export const chooseFiles = async (
  kind: ChooseFilesKind
): Promise<ChosenFile[]> => {
  const openDialogReturnValue = await dialog.showOpenDialog(getWindow(), {
    filters:
      kind === "archive"
        ? [{ extensions: ["superbacked"], name: "Superbacked" }]
        : undefined,
    // Only the archive a block points at is one file — everything else
    // takes as many as are picked
    properties:
      kind === "archive"
        ? ["openFile"]
        : kind === "folders"
          ? ["openDirectory", "multiSelections"]
          : kind === "files"
            ? ["openFile", "multiSelections"]
            : ["openFile", "openDirectory", "multiSelections"],
  })
  if (openDialogReturnValue.canceled === true) {
    return []
  }
  const chosenFiles: ChosenFile[] = []
  for (const filePath of openDialogReturnValue.filePaths) {
    const stats = await stat(filePath)
    chosenFiles.push({
      absolutePath: filePath,
      name: basename(filePath),
      size: stats.size,
      type: "",
    })
  }
  return chosenFiles
}

/**
 * Choose a block saved as an image or a PDF with the system’s dialog,
 * and read it
 * @returns the file, or `null` when the dialog was cancelled
 */
export const chooseBlockFile = async (): Promise<null | ChosenBlockFile> => {
  const openDialogReturnValue = await dialog.showOpenDialog(getWindow(), {
    filters: [{ extensions: ["jpg", "jpeg", "pdf"], name: "Superbacked" }],
    properties: ["openFile"],
  })
  const filePath = openDialogReturnValue.filePaths[0]
  if (openDialogReturnValue.canceled === true || filePath === undefined) {
    return null
  }
  const type = blockFileTypes[extname(filePath).toLowerCase()]
  const stats = await stat(filePath)
  if (type === undefined || stats.size > maxBlockFileSize) {
    return {
      data: null,
      name: basename(filePath),
      type: type ?? "",
    }
  }
  return {
    data: await readFile(filePath),
    name: basename(filePath),
    type: type,
  }
}
