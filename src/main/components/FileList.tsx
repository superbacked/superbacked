import { CloseButton, Group, Stack, Text, Tooltip } from "@mantine/core"
import { FunctionComponent, useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"

import { FileWithAbsolutePath } from "@/src/main/components/FileManager"

interface FileListProps {
  files: FileWithAbsolutePath[]
  onRemoveFile: (file: FileWithAbsolutePath) => void
}

const FileList: FunctionComponent<FileListProps> = (props) => {
  const { t } = useTranslation()
  // Removing a file takes its remove button with it, and the focus that
  // was on it — given to the button that takes its place (the next
  // file’s, or the last one’s), so the focus stays in the list rather
  // than fall out of it while it is still open
  const listRef = useRef<HTMLDivElement>(null)
  const removedIndexRef = useRef<null | number>(null)
  const count = props.files.length
  useEffect(() => {
    const removedIndex = removedIndexRef.current
    removedIndexRef.current = null
    if (removedIndex === null || listRef.current === null) {
      return
    }
    const buttons = listRef.current.querySelectorAll<HTMLElement>("button")
    buttons[Math.min(removedIndex, buttons.length - 1)]?.focus()
  }, [count])
  return (
    // Room around the rows for a remove button’s focus ring (2px offset
    // + 2px outline) — the list sits in a scroll area, which cuts off
    // whatever reaches past its edge
    <Stack gap="xs" p={4} ref={listRef}>
      {/* A copy is sorted — the list is the parent’s, and sorting it
          in place would reorder what the parent holds */}
      {[...props.files]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((file, index) => (
          <Tooltip
            fz="xs"
            key={file.absolutePath}
            label={file.absolutePath}
            style={{
              maxWidth: "480px",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            <Group gap="xs" justify="space-between">
              <Text
                size="xs"
                style={{
                  cursor: "default",
                  flex: 1,
                  maxWidth: "400px",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {file.name}
              </Text>
              <CloseButton
                aria-label={t("components.fileList.removeFile")}
                onClick={() => {
                  removedIndexRef.current = index
                  props.onRemoveFile(file)
                }}
                size="xs"
              />
            </Group>
          </Tooltip>
        ))}
    </Stack>
  )
}

export default FileList
