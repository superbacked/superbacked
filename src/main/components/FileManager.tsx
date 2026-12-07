import {
  Box,
  Button,
  Center,
  Group,
  Popover,
  ScrollArea,
  Space,
  Text,
} from "@mantine/core"
import { useDisclosure } from "@mantine/hooks"
import {
  Fragment,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"

import {
  CreateStandaloneArchiveResult,
  RestoreStandaloneArchiveResult,
} from "@/src/handlers/standaloneArchive"
import ActionBadge from "@/src/main/components/ActionBadge"
import ChooseHint from "@/src/main/components/ChooseHint"
import ConfirmationModal from "@/src/main/components/ConfirmationModal"
import CreateArchiveModal from "@/src/main/components/CreateArchiveModal"
import Dropzone, { FileWithPath } from "@/src/main/components/Dropzone"
import ErrorModal, { ErrorState } from "@/src/main/components/ErrorModal"
import FileList from "@/src/main/components/FileList"
import { useLeavePrompt } from "@/src/main/components/MenuEvents"
import { isModalOpened } from "@/src/main/components/Modal"
import Overlay from "@/src/main/components/Overlay"
import RestoreArchiveModal from "@/src/main/components/RestoreArchiveModal"
import { useEscape } from "@/src/main/utilities/escape"
import {
  useFocusReturnTarget,
  usePopoverFocusReturn,
} from "@/src/main/utilities/focus"
import { layers } from "@/src/main/utilities/layers"
import { showNotificationWithButton } from "@/src/main/utilities/notificationWithButton"
import { useTrapFocusOnceWindowFocused } from "@/src/main/utilities/windowFocus"
import { ValidateTranslationKeys } from "@/src/shared/types/i18n"
import CustomError from "@/src/shared/utilities/CustomError"
import { isDetachedArchiveFilename } from "@/src/shared/utilities/detachedArchiveFilename"
import {
  YubiKeyErrorMessage,
  yubikeyErrorMessage,
} from "@/src/shared/utilities/yubikeyErrorMessage"

const deduplicateFiles = (files: FileWithAbsolutePath[]) => {
  return files.filter(
    (file, index, array) =>
      array.findIndex(
        (currentFile) => currentFile.absolutePath === file.absolutePath
      ) === index
  )
}

type FileManagerErrorMessage =
  | ValidateTranslationKeys<
      | "components.fileManager.couldNotHandleDroppedFiles"
      | "components.fileManager.couldNotCreateArchive"
      | "components.fileManager.couldNotRestoreArchive"
      | "components.fileManager.restoringArchiveRequiresNewerVersion"
      | "components.fileManager.wrongPassphraseOrCorruptedArchive"
      | "components.fileManager.wrongPassphraseYubiKeyOrCorruptedArchive"
      | "components.fileManager.archiveBoundToBlockOrBlockset"
      | "components.fileManager.unsupportedLink"
    >
  | YubiKeyErrorMessage

class FileManagerError extends CustomError<FileManagerErrorMessage> {
  constructor(message: FileManagerErrorMessage) {
    super(message)
    this.name = "FileManagerError"

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, FileManagerError)
    }
  }
}

export interface FileWithAbsolutePath extends Pick<
  FileWithPath,
  "name" | "size" | "type"
> {
  absolutePath: string
}

export interface FileManagerRef {
  // Opens the system’s dialog and takes what is chosen in like a drop —
  // for the hint beside the manager that offers it (see
  // src/main/components/ChooseHint.tsx)
  chooseFiles: (kind: "files" | "filesAndFolders" | "folders") => Promise<void>
  removeFile: (file: FileWithAbsolutePath) => void
  // Drops every file — for a parent that declines the files it was
  // handed (see the detached archive disclaimer in
  // src/main/routes/Create.tsx)
  reset: () => void
}

type FileManagerProps = {
  mode?: "detached" | "standalone"
  handleFiles: (files: FileWithAbsolutePath[]) => void
  // Files the parent already holds, read once at mount — the selection
  // lives here, so a parent that unmounts the manager and mounts it again
  // (see the steps of src/main/routes/Create.tsx) hands the files back
  // rather than leaving the manager empty beside an archive that still
  // lists them
  initialFiles?: FileWithAbsolutePath[]
  // Told when the overlay a standalone archive is put together on shows
  // and goes — it covers the view the manager is in, which is the
  // view’s to make unreachable meanwhile
  onOverlayChange?: (opened: boolean) => void
  // Told the link that had files refused as they were dropped or
  // chosen (see takeFiles below), and `null` as the next are taken —
  // for a view with a place of its own to say so. Without it the
  // manager says so itself
  onUnsupportedLink?: (path: null | string) => void
}

const FileManager = forwardRef<FileManagerRef, FileManagerProps>(
  (props, ref) => {
    const { t } = useTranslation()

    const [overlayOpened, overlayHandlers] = useDisclosure(false)
    const [popoverOpened, popoverHandlers] = useDisclosure(false)
    const [archiveModalOpened, archiveModalHandlers] = useDisclosure(false)
    const [passphraseModalOpened, passphraseModalHandlers] =
      useDisclosure(false)
    const [disclaimerModalOpened, disclaimerModalHandlers] =
      useDisclosure(false)

    const { open: showOverlay, close: closeOverlay } = overlayHandlers
    const {
      close: closePopover,
      open: openPopover,
      toggle: togglePopover,
    } = popoverHandlers
    // The file list opens two ways: asked for, and on its own as files
    // are added, to show what the archive now holds. Either way it takes
    // the focus and keeps Tab within itself like a modal, so Escape
    // closes it — asked for, the focus goes to its first button, and on
    // its own to the list as a whole, so nothing pressed next removes a
    // file. A list opened by a drop takes the focus once the window has
    // it (see src/main/utilities/windowFocus.ts), and the focus goes
    // back to where it was as the list closes unless it has moved on
    // (see usePopoverFocusReturn in src/main/utilities/focus.ts)
    const [popoverOpenedByAdd, setPopoverOpenedByAdd] = useState(false)
    const popoverContentRef =
      usePopoverFocusReturn<HTMLDivElement>(popoverOpened)
    const popoverTrapFocus = useTrapFocusOnceWindowFocused(popoverOpened)
    // The file list goes with the overlay, so it never shows already
    // open over the next archive
    const hideOverlay = useCallback(() => {
      closeOverlay()
      closePopover()
    }, [closeOverlay, closePopover])
    const { open: openArchiveModal, close: closeArchiveModal } =
      archiveModalHandlers
    const { open: openPassphraseModal, close: closePassphraseModal } =
      passphraseModalHandlers
    const { open: openDisclaimerModal, close: closeDisclaimerModal } =
      disclaimerModalHandlers

    // Creation awaits the answer to “replace?” like it awaits the folder
    // dialog — the resolver is parked here until the modal answers. The
    // name is kept after the modal closes, so it does not vanish while
    // the modal fades
    const [replaceName, setReplaceName] = useState<null | string>(null)
    const [replaceOpened, setReplaceOpened] = useState(false)
    const replaceResolverRef = useRef<null | ((replace: boolean) => void)>(null)
    const confirmReplace = useCallback((name: string): Promise<boolean> => {
      setReplaceName(name)
      setReplaceOpened(true)
      return new Promise((resolve) => {
        replaceResolverRef.current = resolve
      })
    }, [])
    const answerReplace = useCallback((replace: boolean) => {
      setReplaceOpened(false)
      replaceResolverRef.current?.(replace)
      replaceResolverRef.current = null
    }, [])

    const [selectedFiles, setSelectedFiles] = useState<FileWithAbsolutePath[]>(
      props.initialFiles ?? []
    )
    const [isCreatingArchive, setIsCreatingArchive] = useState(false)
    const [isRestoringArchive, setIsRestoringArchive] = useState(false)

    const [archiveError, setArchiveError] =
      useState<null | FileManagerErrorMessage>(null)
    const [restoreError, setRestoreError] =
      useState<null | FileManagerErrorMessage>(null)
    const [error, setError] =
      useState<null | ErrorState<FileManagerErrorMessage>>(null)
    // The link that had files refused while the overlay shows, said in
    // red under its buttons (see takeFiles)
    const [unsupportedLink, setUnsupportedLink] = useState<null | string>(null)

    const { handleFiles } = props

    // A standalone archive being created or restored when the view is
    // left is stopped by the main process: creation leaves nothing
    // behind, restoration what it extracted (see
    // src/utilities/ipc/senderRun.ts)
    // The ref lets work that was waiting on the folder dialog when the
    // view was left see that it was, and start nothing
    const leftRef = useRef(false)
    const hasLeft = useCallback(() => {
      return leftRef.current
    }, [])
    const mode = props.mode
    useEffect(() => {
      leftRef.current = false
      return () => {
        leftRef.current = true
        // A file manager that gathers files for a block’s detached
        // archive runs no work of its own — the view it is in does, and
        // stops it (see src/main/routes/Create.tsx)
        if (mode === "standalone") {
          void window.api.invoke.cancelArchiveRun()
        }
      }
    }, [mode])
    // Leaving is asked about first in two cases, which never hold at
    // once: a restoration under way, which leaves what it extracted,
    // and a standalone archive being put together — files accepted,
    // whether or not its name and passphrase are entered yet — which
    // would be lost like the input of any form (an archive dropped to
    // be restored is neither until its restoration starts)
    useLeavePrompt(
      isRestoringArchive,
      "common.stopRestore",
      "common.stopRestoreDescription",
      "common.stop"
    )
    useLeavePrompt(
      props.mode === "standalone" &&
        overlayOpened === true &&
        passphraseModalOpened === false &&
        isRestoringArchive === false,
      "components.fileManager.discardArchive",
      "components.fileManager.discardArchiveDescription"
    )

    // The overlay is a surface of its own: the view behind it is told so
    // it can step out of reach, and focus moves to the overlay’s first
    // button — unless a modal opened along with it (an archive dropped
    // to be restored), which takes the focus itself. That modal can
    // close and leave the overlay showing (the archive is added to a
    // new one instead of restored), and names the overlay’s first
    // button as it does, so the overlay is not left with nothing focused
    const { onOverlayChange } = props
    const overlayButtonRef = useRef<HTMLButtonElement>(null)
    const archivePromptFocusReturn = useFocusReturnTarget()
    useEffect(() => {
      onOverlayChange?.(overlayOpened)
      if (overlayOpened === true && isModalOpened() === false) {
        overlayButtonRef.current?.focus()
      }
    }, [onOverlayChange, overlayOpened])

    const reset = useCallback(() => {
      setSelectedFiles([])
      setUnsupportedLink(null)
      handleFiles([])
    }, [handleFiles])

    // Escape cancels the overlay like its Cancel button, the way it
    // closes the front modal — a modal showing over the overlay takes
    // the key instead, and so does the file list while it is open: it
    // closes itself when the key is pressed inside it (which is then
    // not the overlay’s to act on, see src/main/utilities/escape.ts),
    // and is closed here otherwise
    useEscape(overlayOpened, () => {
      if (popoverOpened === true) {
        closePopover()
      } else {
        hideOverlay()
        reset()
      }
    })

    const removeFile = useCallback(
      (fileToRemove: FileWithAbsolutePath) => {
        setSelectedFiles((prev) => {
          const files = prev.filter(
            (file) => file.absolutePath !== fileToRemove.absolutePath
          )
          if (files.length === 0) {
            hideOverlay()
            closePopover()
            reset()
          } else {
            handleFiles(files)
          }
          return files
        })
      },
      [hideOverlay, closePopover, reset, handleFiles]
    )

    const createArchive = useCallback(
      async (
        filename: string,
        passphrase: string,
        slot?: 1 | 2
      ): Promise<
        void | (CreateStandaloneArchiveResult & { archivePath: string })
      > => {
        setIsCreatingArchive(true)
        const filePaths = selectedFiles.map((file) => file.absolutePath)
        try {
          const saveDialogReturnValue = await window.api.invoke.chooseDirectory(
            t(
              "handlers.createStandaloneArchive.chooseWhereToCreateStandaloneArchive",
              {
                count: 1,
              }
            )
          )
          if (saveDialogReturnValue.canceled || leftRef.current === true) {
            return
          }
          const archivePath = `${saveDialogReturnValue.filePath}/${filename}.superbacked`
          // An archive of that name in the folder would be written over
          // — asked about first, and declining returns to the form
          if (
            (await window.api.invoke.standaloneArchiveExists(archivePath)) ===
              true &&
            (await confirmReplace(`${filename}.superbacked`)) === false
          ) {
            return
          }
          // Looked at again, as the view may have been left while the
          // main process was asked whether the archive exists
          if (hasLeft() === true) {
            return
          }
          const result = await window.api.invoke.createStandaloneArchive(
            filePaths,
            archivePath,
            passphrase,
            slot
          )
          if (result?.success === false && result.error) {
            throw new FileManagerError(
              result.yubikeyErrorCode !== undefined
                ? yubikeyErrorMessage(result.yubikeyErrorCode)
                : "components.fileManager.couldNotCreateArchive"
            )
          }
          return {
            ...result,
            archivePath,
          }
        } finally {
          setIsCreatingArchive(false)
        }
      },
      [confirmReplace, hasLeft, selectedFiles, t]
    )

    const restoreArchive = useCallback(
      async (
        passphrase: string,
        slot?: 1 | 2
      ): Promise<
        void | (RestoreStandaloneArchiveResult & { outputDir: string })
      > => {
        if (
          !selectedFiles[0] ||
          selectedFiles[0].name.endsWith(".superbacked") === false
        ) {
          throw new Error("Invalid files array")
        }
        const filePath = selectedFiles[0].absolutePath

        const saveDialogReturnValue = await window.api.invoke.chooseDirectory(
          t(
            "handlers.restoreStandaloneArchive.chooseWhereToRestoreStandaloneArchive"
          )
        )
        if (saveDialogReturnValue.canceled || leftRef.current === true) {
          return
        }
        const outputDir = saveDialogReturnValue.filePath
        if (!outputDir) {
          throw new Error("Could not get output directory")
        }

        const result = await window.api.invoke.restoreStandaloneArchive(
          filePath,
          outputDir,
          passphrase,
          slot
        )
        if (result?.success === false && result.error) {
          throw new FileManagerError(
            result.yubikeyErrorCode !== undefined
              ? yubikeyErrorMessage(result.yubikeyErrorCode)
              : result.unsupportedVersion === true
                ? "components.fileManager.restoringArchiveRequiresNewerVersion"
                : result.authenticationFailed
                  ? slot === undefined
                    ? "components.fileManager.wrongPassphraseOrCorruptedArchive"
                    : "components.fileManager.wrongPassphraseYubiKeyOrCorruptedArchive"
                  : "components.fileManager.couldNotRestoreArchive"
          )
        }
        return {
          ...result,
          outputDir,
        }
      },
      [selectedFiles, t]
    )

    // Take files in, dropped or chosen alike
    const addFiles = useCallback(
      (files: FileWithAbsolutePath[]) => {
        const deduplicatedFiles = deduplicateFiles([...selectedFiles, ...files])
        // A detached archive dropped or chosen alone is rejected before
        // asking for a passphrase, as no passphrase restores it —
        // recognized by filename (see
        // src/shared/utilities/detachedArchiveFilename.ts). Alongside
        // other files, or added to files already held, it is one more
        // file to archive
        if (
          mode === "standalone" &&
          selectedFiles.length === 0 &&
          deduplicatedFiles.length === 1 &&
          isDetachedArchiveFilename(deduplicatedFiles[0]?.name ?? "") === true
        ) {
          setError({
            message: "components.fileManager.archiveBoundToBlockOrBlockset",
          })
          return
        }
        setSelectedFiles(deduplicatedFiles)
        handleFiles(deduplicatedFiles)
        if (mode === "standalone") {
          // An archive is restored only when it comes first and alone
          const isSuperbackedArchive =
            selectedFiles.length === 0 &&
            deduplicatedFiles.length === 1 &&
            deduplicatedFiles[0]?.name.endsWith(".superbacked")
          if (isSuperbackedArchive) {
            showOverlay()
            openPassphraseModal()
          } else if (overlayOpened === true) {
            // More files for the archive already being put
            // together — nothing to explain twice, and the file list
            // opens to show what the archive now holds
            showOverlay()
            if (popoverOpened === false) {
              setPopoverOpenedByAdd(true)
              openPopover()
            }
          } else {
            // The first files wait for the disclaimer that
            // explains standalone archives — the overlay opens
            // once it is answered
            openDisclaimerModal()
          }
        }
      },
      [
        handleFiles,
        mode,
        openDisclaimerModal,
        openPassphraseModal,
        openPopover,
        overlayOpened,
        popoverOpened,
        selectedFiles,
        showOverlay,
      ]
    )

    // The keyboard’s way to what is otherwise dropped: the system’s
    // dialog, whose answer is taken in like a drop (see
    // src/handlers/chooseFiles.ts)
    // Files are looked through before they are taken in: an archive
    // holds only symbolic links it can restore, so files with any other
    // are refused here, naming the link, while it can still be put
    // right — creating the archive checks again (see
    // UnsupportedLinkError in src/utilities/core/archive.ts). Looked
    // through with the files already held, as a link may point to one
    // of them. Said in red where there is a place for it (the view’s,
    // or under the overlay’s buttons), else in the manager’s modal
    const { onUnsupportedLink } = props
    const takeFiles = useCallback(
      async (files: FileWithAbsolutePath[]) => {
        setUnsupportedLink(null)
        onUnsupportedLink?.(null)
        const unsupportedLinkPath = await window.api.invoke.findUnsupportedLink(
          deduplicateFiles([...selectedFiles, ...files]).map((file) => {
            return file.absolutePath
          })
        )
        if (hasLeft() === true) {
          return
        }
        if (unsupportedLinkPath === null) {
          addFiles(files)
        } else if (onUnsupportedLink !== undefined) {
          onUnsupportedLink(unsupportedLinkPath)
        } else if (overlayOpened === true) {
          setUnsupportedLink(unsupportedLinkPath)
        } else {
          setError({
            message: "components.fileManager.unsupportedLink",
            values: { path: unsupportedLinkPath },
          })
        }
      },
      [addFiles, hasLeft, onUnsupportedLink, overlayOpened, selectedFiles]
    )

    const chooseFiles = useCallback(
      async (kind: "files" | "filesAndFolders" | "folders") => {
        try {
          const chosenFiles = await window.api.invoke.chooseFiles(kind)
          if (chosenFiles.length > 0 && hasLeft() === false) {
            await takeFiles(chosenFiles)
          }
        } catch {
          setError({
            message: "components.fileManager.couldNotHandleDroppedFiles",
          })
        }
      },
      [hasLeft, takeFiles]
    )

    useImperativeHandle(
      ref,
      () => ({
        chooseFiles: chooseFiles,
        removeFile: removeFile,
        reset: reset,
      }),
      [chooseFiles, removeFile, reset]
    )

    return (
      <Fragment>
        <Dropzone
          onDrop={(files) => {
            try {
              const droppedFiles: FileWithAbsolutePath[] = []
              for (const file of files) {
                // const totalSize = Array.from(selectedFiles).reduce(
                //   (sum, currentFile) => sum + currentFile.size,
                //   0
                // )
                // if (totalSize + file.size > 1024 * 1024 ** 2) {
                //   throw new FileManagerError(
                //     "components.fileManager.totalSizeExceeded"
                //   )
                // }
                const fileManagerFile: FileWithAbsolutePath = {
                  absolutePath: window.api.getPathForFile(file),
                  name: file.name,
                  size: file.size,
                  type: file.type,
                }
                droppedFiles.push(fileManagerFile)
              }
              void takeFiles(droppedFiles).catch(() => {
                setError({
                  message: "components.fileManager.couldNotHandleDroppedFiles",
                })
              })
            } catch (onDropError) {
              if (onDropError instanceof FileManagerError) {
                setError({ message: onDropError.message })
              } else {
                // This should never occur but handling edge case
                setError({
                  message: "components.fileManager.couldNotHandleDroppedFiles",
                })
              }
            }
          }}
        />
        {overlayOpened ? (
          <Fragment>
            <Overlay zIndex={layers.filesOverlay} />
            <Center
              styles={{
                root: {
                  inset: 0,
                  position: "fixed",
                  zIndex: layers.filesOverlayContent,
                },
              }}
            >
              <Box>
                <Button.Group>
                  <Button
                    onClick={openArchiveModal}
                    ref={overlayButtonRef}
                    variant="default"
                  >
                    {t("components.fileManager.createArchive")}
                  </Button>
                  <Button
                    onClick={() => {
                      hideOverlay()
                      reset()
                    }}
                    variant="default"
                  >
                    {t("common.cancel")}
                  </Button>
                </Button.Group>
                {unsupportedLink !== null ? (
                  <Fragment>
                    <Space h="md" />
                    <Text c="red" role="alert" size="sm" ta="center">
                      {t("components.fileManager.unsupportedLink", {
                        path: unsupportedLink,
                      })}
                    </Text>
                  </Fragment>
                ) : null}
                <Space h="xl" />
                <Group align="center" justify="center">
                  {/* The file list keeps Tab within itself while it is
                      open, like a modal — it is portaled, so left alone
                      its buttons would come last in the page’s Tab
                      order (see popoverOpenedByAdd for where the focus
                      goes as it opens and closes) */}
                  <Popover
                    onChange={closePopover}
                    opened={popoverOpened}
                    trapFocus={popoverTrapFocus}
                    width={"440px"}
                    withArrow
                  >
                    <Popover.Target>
                      <Button
                        color="dark"
                        disabled={selectedFiles.length === 0}
                        onClick={() => {
                          setPopoverOpenedByAdd(false)
                          togglePopover()
                        }}
                        size="xs"
                        styles={{
                          label: {
                            color: "var(--mantine-color-gradient-0)",
                          },
                        }}
                        variant="filled"
                      >
                        {t("components.fileManager.showFilesAndFolders")} (
                        {selectedFiles.length})
                      </Button>
                    </Popover.Target>
                    <Popover.Dropdown>
                      <div
                        data-autofocus={
                          popoverOpenedByAdd === true ? true : undefined
                        }
                        ref={popoverContentRef}
                        style={{ outline: "none" }}
                        tabIndex={-1}
                      >
                        <ScrollArea.Autosize
                          mah={150}
                          scrollHideDelay={0}
                          type="scroll"
                        >
                          <FileList
                            files={selectedFiles}
                            onRemoveFile={(file) => {
                              removeFile(file)
                            }}
                          />
                        </ScrollArea.Autosize>
                      </div>
                    </Popover.Dropdown>
                  </Popover>
                </Group>
                <ActionBadge>
                  <ChooseHint
                    i18nKey="components.fileManager.dropOrChooseFilesOrFolders"
                    onChooseAny={() => {
                      void chooseFiles("filesAndFolders")
                    }}
                    onChooseFile={() => {
                      void chooseFiles("files")
                    }}
                    onChooseFolder={() => {
                      void chooseFiles("folders")
                    }}
                  />
                </ActionBadge>
              </Box>
            </Center>
            <CreateArchiveModal
              error={archiveError}
              isLoading={isCreatingArchive}
              opened={archiveModalOpened}
              onClose={closeArchiveModal}
              onReset={() => setArchiveError(null)}
              onSubmit={async (values) => {
                setArchiveError(null)
                try {
                  const result = await createArchive(
                    values.filename,
                    values.passphrase,
                    values.yubikey === true
                      ? values.slot === "1"
                        ? 1
                        : 2
                      : undefined
                  )
                  if (result?.success) {
                    showNotificationWithButton({
                      message: t("components.fileManager.archiveCreated"),
                      buttonLabel: t("common.show"),
                      buttonOnClick: () => {
                        void window.api.invoke.openPath(result.archivePath)
                      },
                    })
                    closeArchiveModal()
                    hideOverlay()
                    reset()
                  }
                } catch (onSubmitError) {
                  if (onSubmitError instanceof FileManagerError) {
                    setArchiveError(onSubmitError.message)
                  } else {
                    setArchiveError(
                      "components.fileManager.couldNotCreateArchive"
                    )
                  }
                }
              }}
            />
            <RestoreArchiveModal
              opened={passphraseModalOpened}
              returnFocusTo={archivePromptFocusReturn}
              onAddToArchive={() => {
                archivePromptFocusReturn.set(overlayButtonRef)
                closePassphraseModal()
              }}
              onClose={() => {
                closePassphraseModal()
                hideOverlay()
                reset()
              }}
              onReset={() => setRestoreError(null)}
              onSubmit={async (passphrase, options) => {
                setRestoreError(null)
                try {
                  setIsRestoringArchive(true)
                  const result = await restoreArchive(
                    passphrase,
                    options.yubikey === true
                      ? options.slot === "1"
                        ? 1
                        : 2
                      : undefined
                  )
                  if (result?.success && result.outputDir) {
                    showNotificationWithButton({
                      message: t("components.fileManager.archiveRestored"),
                      buttonLabel: t("common.show"),
                      buttonOnClick: () => {
                        void window.api.invoke.openPath(result.outputDir)
                      },
                    })
                    closePassphraseModal()
                    hideOverlay()
                    reset()
                  }
                } catch (onSubmitError) {
                  if (onSubmitError instanceof FileManagerError) {
                    setRestoreError(onSubmitError.message)
                  } else {
                    setRestoreError(
                      "components.fileManager.couldNotRestoreArchive"
                    )
                  }
                } finally {
                  setIsRestoringArchive(false)
                }
              }}
              isUnlocking={isRestoringArchive}
              error={restoreError}
            />
          </Fragment>
        ) : null}
        {/* Explains standalone archives when files are first dropped —
            continue rather than create, as the archive is created a
            step later, once it is named and given a passphrase */}
        <ConfirmationModal
          callToAction="confirm"
          confirmLabel={t("components.fileManager.continue")}
          description={t("components.fileManager.createArchiveDescription")}
          layer="decision"
          onCancel={() => {
            // Declined — the files are let go of
            closeDisclaimerModal()
            reset()
          }}
          onConfirm={() => {
            closeDisclaimerModal()
            showOverlay()
          }}
          opened={disclaimerModalOpened}
          title={t("components.createArchiveModal.createArchive")}
        />
        <ConfirmationModal
          callToAction="cancel"
          confirmLabel={t("components.fileManager.replace")}
          description={t("components.fileManager.replaceArchiveDescription", {
            name: replaceName ?? "",
          })}
          layer="decision"
          onCancel={() => answerReplace(false)}
          onConfirm={() => answerReplace(true)}
          opened={replaceOpened}
          title={t("components.fileManager.replaceArchive")}
        />
        <ErrorModal error={error} onClose={() => setError(null)} />
      </Fragment>
    )
  }
)

FileManager.displayName = "FileManager"

export default FileManager
