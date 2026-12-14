import { Fragment, FunctionComponent, useRef } from "react"

import ActionBadge from "@/src/main/components/ActionBadge"
import ChooseHint from "@/src/main/components/ChooseHint"
import Dropzone from "@/src/main/components/Dropzone"
import { showRefusalNotification } from "@/src/main/utilities/refusalNotification"

interface BlockFileDropzoneProps {
  // The file dropped or chosen, whatever it is — the host looks into it
  // and says when it is not a block
  onFile: (file: File) => void
}

// Takes a block saved as a file where another block may be added to
// those already given — one at a time, like the scanner (see
// src/main/components/Scanner.tsx), which several files dropped
// together are turned away by too. The drop target covers the window
// and the hint floats at its bottom, whose “choose” opens the system’s
// dialog: the keyboard’s way to what is otherwise dropped (see
// src/main/components/ChooseHint.tsx). A view that shows it keeps its
// content clear of the hint (see floatingActionBadgeClearance in
// src/main/components/ActionBadge.tsx)
const BlockFileDropzone: FunctionComponent<BlockFileDropzoneProps> = (
  props
) => {
  const fileInputRef = useRef<HTMLInputElement>(null)
  return (
    <Fragment>
      <Dropzone
        filesOnly
        // Everything dropped, with what the drop target turned away —
        // none of several files is looked into, and one that was
        // turned away is a file all the same, for the host to say it
        // is not a block
        onDropAny={(files, fileRejections) => {
          if (files.length + fileRejections.length > 1) {
            showRefusalNotification(
              "components.blockFileDropzone.dropOneFileAtATime"
            )
            return
          }
          const file = files[0] ?? fileRejections[0]?.file
          if (file !== undefined) {
            props.onFile(file)
          }
        }}
      />
      <ActionBadge color="dark">
        <ChooseHint
          i18nKey="components.blockFileDropzone.dropOrChooseAnotherBlock"
          onChooseFile={() => {
            fileInputRef.current?.click()
          }}
        />
      </ActionBadge>
      <input
        accept=".jpg,.jpeg,.pdf,image/jpeg,application/pdf"
        hidden
        onChange={(event) => {
          const [file] = Array.from(event.currentTarget.files ?? [])
          // Emptied so that choosing the same file again is a change
          event.currentTarget.value = ""
          if (file !== undefined) {
            props.onFile(file)
          }
        }}
        ref={fileInputRef}
        type="file"
      />
    </Fragment>
  )
}

export default BlockFileDropzone
