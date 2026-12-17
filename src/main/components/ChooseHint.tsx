import { Fragment, FunctionComponent, ReactNode } from "react"
import { Trans } from "react-i18next"

import HintLink from "@/src/main/components/HintLink"

interface ChooseHintProps {
  // A sentence whose tags mark the words that open the dialog: `<file>`
  // and `<folder>` for one of each, and `<choose>` for both at once —
  // the hints are few, so they are named here
  i18nKey:
    | "components.blockFileDropzone.dropOrChooseAnotherBlock"
    | "components.fileManager.dropOrChooseFilesOrFolders"
    | "components.verifyIntegrity.dropOrChooseHashFileToVerifyIntegrity"
    | "routes.create.dropOrChooseFileOrFolderToCreateAndBindArchiveToBlock"
    | "routes.create.dropOrChooseFileOrFolderToCreateAndBindArchiveToBlockset"
    | "routes.restore.dropOrChooseArchiveToRestore"
    | "routes.restore.scanDropOrChooseBlock"
    | "routes.restore.scanDropOrChooseNextBlock"
    | "routes.restore.scanDropOrChooseAnotherBlockOrGoBack"
    | "routes.startScreen.dropOrChooseFileOrFolderToCreateOrRestoreArchive"
  // Leaves for the view that led here, where the hint offers to — its
  // `<back>` tag marks the word for it
  onBack?: () => void
  // Opens a dialog that takes files and folders alike — given by hints
  // that take both, and used where the system has such a dialog
  onChooseAny?: () => void
  onChooseFile?: () => void
  onChooseFolder?: () => void
  values?: Record<string, string>
}

interface ChooseWordProps {
  children?: ReactNode
  onChoose?: () => void
}

// A tagged word that opens a dialog (see
// src/main/components/HintLink.tsx)
const ChooseLink: FunctionComponent<ChooseWordProps> = (props) => {
  return <HintLink onClick={props.onChoose}>{props.children}</HintLink>
}

// A tagged word that is not a link reads as plain text — on a platform
// whose dialog another word opens, or where the hint is given nothing
// to open (a notification, which says the sentence and offers the
// action as a button, see src/main/utilities/notificationWithButton.tsx)
const ChooseWord: FunctionComponent<ChooseWordProps> = (props) => {
  return <Fragment>{props.children}</Fragment>
}

// A hint that says what can be dropped on the window and offers the
// keyboard’s way to the same: words of the hint open the system’s
// dialog. Drag and drop cannot be done from the keyboard or with most
// assistive technology, so every drop target has this beside it.
//
// Which words are links depends on the dialog the system has. macOS
// picks files and folders in one dialog, so “choose” is the link there.
// The other platforms pick one or the other, so “file” and “folder”
// each open their own
const ChooseHint: FunctionComponent<ChooseHintProps> = (props) => {
  const together =
    window.api.platform === "darwin" && props.onChooseAny !== undefined
  return (
    <Trans
      components={{
        back:
          props.onBack === undefined ? (
            <ChooseWord />
          ) : (
            <ChooseLink onChoose={props.onBack} />
          ),
        choose:
          together === true ? (
            <ChooseLink onChoose={props.onChooseAny} />
          ) : (
            <ChooseWord />
          ),
        file:
          together === true || props.onChooseFile === undefined ? (
            <ChooseWord />
          ) : (
            <ChooseLink onChoose={props.onChooseFile} />
          ),
        folder:
          together === true || props.onChooseFolder === undefined ? (
            <ChooseWord />
          ) : (
            <ChooseLink onChoose={props.onChooseFolder} />
          ),
      }}
      i18nKey={props.i18nKey}
      values={props.values}
    />
  )
}

export default ChooseHint
