import { join } from "path"

import { writeFile } from "fs-extra"
import { t } from "i18next"

import { isShortHash } from "@/src/handlers/blockHashes"
import chooseDirectory from "@/src/handlers/chooseDirectory"
import { Qr } from "@/src/handlers/create"

export type Format = "jpg" | "pdf"

// Save blocks as files, each named after its short hash — which the
// window sends, so one that is not a short hash fails the save before a
// folder is asked for: joined to the folder as is, a path in its place
// would write outside it. A save that was cancelled is told from one
// that failed, which the view says (as src/handlers/saveBlockHashes.ts
// does). Files written before a failure are left where they are
export default async (
  qrs: Qr[],
  formats: Format[]
): Promise<{
  success: boolean
  canceled?: boolean
  directoryPath?: string
}> => {
  if (qrs.some((qr) => isShortHash(qr.shortHash) === false)) {
    return { success: false }
  }
  try {
    const message =
      qrs.length > 1
        ? t("handlers.save.chooseWhereToSaveBlockset")
        : t("handlers.save.chooseWhereToSaveBlock")
    const saveDialogReturnValue = await chooseDirectory(message)
    if (saveDialogReturnValue.canceled === true) {
      return { success: false, canceled: true }
    }
    const selectedPath = saveDialogReturnValue.filePath
    for (const qr of qrs) {
      if (formats.includes("jpg")) {
        const jpgFile = join(selectedPath, `${qr.shortHash}.jpg`)
        await writeFile(jpgFile, qr.jpg, "base64")
      }
      if (formats.includes("pdf")) {
        const pdfFile = join(selectedPath, `${qr.shortHash}.pdf`)
        await writeFile(pdfFile, qr.pdf, "base64")
      }
    }
    return { success: true, directoryPath: selectedPath }
  } catch {
    return { success: false }
  }
}
