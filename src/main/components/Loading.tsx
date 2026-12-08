import { Center, LoadingOverlay, Text } from "@mantine/core"
import { Fragment, FunctionComponent } from "react"
import { useTranslation } from "react-i18next"

import { useCover } from "@/src/main/utilities/cover"
import { layers } from "@/src/main/utilities/layers"
import { TranslationKey } from "@/src/shared/types/i18n"

interface LoadingProps {
  visible: boolean
  dialog?: TranslationKey
  count?: number
}

const Loading: FunctionComponent<LoadingProps> = (props) => {
  const { t } = useTranslation()
  // The view under the overlay is inert while it shows (see
  // src/main/utilities/cover.ts)
  useCover(props.visible)

  return (
    <Fragment>
      <LoadingOverlay
        loaderProps={{ size: "sm" }}
        overlayProps={{
          blur: 4,
          color: "dark.9",
        }}
        visible={props.visible}
        zIndex={layers.loading}
      />
      {props.dialog !== undefined && props.visible === true ? (
        <Center
          styles={{
            root: {
              inset: 0,
              position: "fixed",
              paddingTop: "80px",
              zIndex: layers.loadingLabel,
            },
          }}
        >
          <Text c="gradient.0" fw="bold" size="xs">
            {t(props.dialog, { count: props.count })}…
          </Text>
        </Center>
      ) : null}
    </Fragment>
  )
}

export default Loading
