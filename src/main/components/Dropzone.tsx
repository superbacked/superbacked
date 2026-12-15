import {
  Dropzone as MantineDropzone,
  DropzoneFullScreenProps as MantineDropzoneFullScreenProps,
  FileWithPath as MantineFileWithPath,
} from "@mantine/dropzone"
import { FunctionComponent, useRef } from "react"

import { isModalOpened, useModalOpened } from "@/src/main/components/Modal"
import {
  isCovered,
  useCovered,
  useLaunchTermsAccepted,
} from "@/src/main/utilities/cover"
import {
  hideRefusalNotification,
  showRefusalNotification,
} from "@/src/main/utilities/refusalNotification"

export type FileWithPath = MantineFileWithPath

// `onDrop` takes the files that pass the limits set, and `onDropAny`
// everything dropped with what was turned away and why — a host that
// says why a drop is refused needs only the second
export type DropzoneProps = Omit<
  MantineDropzoneFullScreenProps,
  "getFilesFromEvent" | "onDrop" | "onReject" | "styles" | "zIndex"
> & {
  // Takes files and no folder: a folder dropped on its own is turned
  // away here and said to be one, before the host looks into it — it
  // would find no file in it to read, and say of a folder that it is
  // not the file it takes
  filesOnly?: boolean
  onDrop?: MantineDropzoneFullScreenProps["onDrop"]
}

export const Dropzone: FunctionComponent<DropzoneProps> = (allProps) => {
  const { filesOnly, ...props } = allProps
  // Whether what was just dropped is one folder, on a drop target that
  // takes files only — read from the drop itself, which is where a
  // folder can be told from a file, and acted on once the drop is
  // handed over. Several things dropped together are left to the host,
  // which says how many it takes
  const folderRefusedRef = useRef(false)
  // Nothing is dropped before the launch terms are accepted — what a
  // drop opens would open behind them (see src/main/utilities/cover.ts)
  const launchTermsAccepted = useLaunchTermsAccepted()
  // Nor while a modal shows — what is in front is to be answered first,
  // and a drop would change what is behind it — or while work covers
  // the window (see src/main/components/Loading.tsx), when what is
  // behind is out of reach of the keyboard and the pointer too
  const modalOpened = useModalOpened()
  const covered = useCovered()
  if (launchTermsAccepted === false) {
    return null
  }
  // Asked again as files land — a modal or a cover that showed while
  // they were being dragged leaves the overlay showing, as it only
  // stops following drags once it is off
  const isDropAllowed = (): boolean => {
    return isModalOpened() === false && isCovered() === false
  }
  return (
    <MantineDropzone.FullScreen
      {...props}
      // The overlay is in the page at all times, invisible until a file
      // is dragged over the window — left to its defaults it is also a
      // tab stop, where focus vanishes and Enter opens a file dialog.
      // It is a drop target only
      activateOnKeyboard={false}
      active={
        props.active !== false && modalOpened === false && covered === false
      }
      // What a drop holds is read as it lands and before anything is
      // awaited: its items are gone once the event is over
      getFilesFromEvent={async (event) => {
        if ("dataTransfer" in event === false || event.dataTransfer === null) {
          return []
        }
        if (event.type === "drop") {
          const items = Array.from(event.dataTransfer.items)
          folderRefusedRef.current =
            filesOnly === true &&
            items.length === 1 &&
            // What the browser hands over, typed `null` when it has no
            // entry and not relied on to be — hence the optional chain
            // (see CLAUDE.md)
            items[0]?.webkitGetAsEntry()?.isDirectory === true
        }
        return Array.from(event.dataTransfer.files)
      }}
      onDrop={(files) => {
        if (
          isDropAllowed() === true &&
          folderRefusedRef.current === false &&
          props.onDrop !== undefined
        ) {
          props.onDrop(files)
        }
      }}
      // A drop leaves keyboard focus with the file manager, so a field
      // the drop handler goes on to focus would show a caret while
      // keystrokes land elsewhere — ask for the window first, on every
      // drop (accepted or rejected, the user is now working here; see
      // src/handlers/focusWindow.ts for what each platform makes of it)
      onDropAny={(files, fileRejections) => {
        void window.api.invoke.focusWindow()
        if (isDropAllowed() === true) {
          // A drop taken answers the refusal of the one before, which
          // would otherwise show on over what this one opens — called
          // before `onDrop`, so a host that refuses this one too says
          // so afterwards (see
          // src/main/utilities/refusalNotification.ts)
          hideRefusalNotification()
          if (folderRefusedRef.current === true) {
            showRefusalNotification("components.dropzone.dropFileNotFolder")
            return
          }
          if (props.onDropAny !== undefined) {
            props.onDropAny(files, fileRejections)
          }
        }
      }}
      styles={{
        fullScreen: {
          padding: 0,
        },
        root: {
          backgroundImage: "var(--sb-gradient)",
          border: "none",
        },
      }}
      zIndex={2000}
    />
  )
}

export default Dropzone
