import { join } from "path"

import { writeFile } from "fs-extra"
import { t } from "i18next"

import { getBlockHashesFilename } from "@/src/handlers/blockHashes"
import chooseDirectory from "@/src/handlers/chooseDirectory"
import { BlockHash, encodeBlockHashes } from "@/src/shared/blockHashes"

// The most files of hashes saved under one name in one folder, each
// numbered after the first
const maxBlockHashesFiles = 1000

// Save the hashes of blocks as a JSON file (see
// src/shared/blockHashes.ts). A file saved before is never replaced —
// it may be the hashes of another backup, saved to the same folder
// under the same label or with none, and the one thing its blocks are
// verified against. A save that was cancelled is told from one that
// failed, which the view says
export default async (
  blockHashes: BlockHash[],
  label: null | string
): Promise<{
  success: boolean
  canceled?: boolean
  directoryPath?: string
}> => {
  if (blockHashes.length === 0) {
    return { success: false }
  }
  try {
    const saveDialogReturnValue = await chooseDirectory(
      t("handlers.saveBlockHashes.chooseWhereToSaveHash", {
        count: blockHashes.length,
      })
    )
    if (saveDialogReturnValue.canceled === true) {
      return { success: false, canceled: true }
    }
    const selectedPath = saveDialogReturnValue.filePath
    const text = `${encodeBlockHashes(blockHashes, label)}\n`
    // The write itself refuses a name that is taken, so nothing comes
    // between looking for a free name and writing under it. The next
    // number is tried then, up to a count no folder is expected to hold
    for (let number = 1; number <= maxBlockHashesFiles; number++) {
      try {
        await writeFile(
          join(
            selectedPath,
            getBlockHashesFilename(blockHashes, label, number)
          ),
          text,
          { flag: "wx" }
        )
        return { success: true, directoryPath: selectedPath }
      } catch (error) {
        if (
          error instanceof Error === false ||
          "code" in error === false ||
          error.code !== "EEXIST"
        ) {
          throw error
        }
      }
    }
    return { success: false }
  } catch {
    return { success: false }
  }
}
