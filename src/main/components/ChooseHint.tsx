import { Anchor, Text } from "@mantine/core"
import { Fragment, FunctionComponent, ReactNode } from "react"
import { Trans } from "react-i18next"

interface ChooseHintProps {
  // A sentence whose tags mark the words that open the dialog: `<file>`
  // and `<folder>` for one of each, and `<choose>` for both at once —
  // the hints are few, so they are named here
  i18nKey:
    | "components.fileManager.dropOrChooseFilesOrFolders"
    | "routes.create.dropOrChooseFileOrFolderToProvisionDetachedArchive"
    | "routes.restore.dropOrChooseArchiveToRestore"
    | "routes.restore.scanDropOrChooseBlock"
    | "routes.restore.scanDropOrChooseBlockOrPressEscToCancel"
    | "routes.restore.scanDropOrChooseNextBlock"
    | "routes.restore.scanDropOrChooseNextBlockOrPressEscToCancel"
    | "routes.startScreen.dropOrChooseFileOrFolderToCreateOrRestoreStandaloneArchive"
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

// A link inside a hint — set like the link in the launch terms (see
// src/main/components/Disclaimer.tsx): bold, in the signature gradient
// and underlined on hover, at the size of the hint it is part of. A
// click leaves the focus where it is (it is often beside a field being
// typed in), like the buttons beside the create form
const ChooseLink: FunctionComponent<ChooseWordProps> = (props) => {
  return (
    <Anchor
      c="inherit"
      component="button"
      fz="inherit"
      onClick={props.onChoose}
      onMouseDown={(event) => {
        event.preventDefault()
      }}
      type="button"
    >
      <Text fw="bold" inherit span variant="signatureGradient">
        {props.children}
      </Text>
    </Anchor>
  )
}

// A tagged word that is not a link on this platform reads as plain text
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
        choose:
          together === true ? (
            <ChooseLink onChoose={props.onChooseAny} />
          ) : (
            <ChooseWord />
          ),
        file:
          together === true ? (
            <ChooseWord />
          ) : (
            <ChooseLink onChoose={props.onChooseFile} />
          ),
        folder:
          together === true ? (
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
