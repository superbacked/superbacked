import { Center, Space, Text, Title } from "@mantine/core"
import { FunctionComponent, useEffect } from "react"
import { useTranslation } from "react-i18next"

import Modal from "@/src/main/components/Modal"
import { useUtilityModal } from "@/src/main/components/ModalLayers"
import SuperbackedIcon from "@/src/main/superbacked.svg"

const About: FunctionComponent = () => {
  const { t } = useTranslation()
  const { close, open, opened } = useUtilityModal("about")
  useEffect(() => {
    const removeListener = window.api.events.menuAbout(open)
    return () => {
      removeListener()
    }
  }, [open])
  return (
    <Modal centered layer="utility" onClose={close} opened={opened}>
      <Center>
        <SuperbackedIcon style={{ width: "25%" }} />
      </Center>
      <Space h="lg" />
      <Title ta="center" variant="signatureGradient">
        Superbacked
      </Title>
      <Space h="lg" />
      <Text fw="bold" size="sm" ta="center">
        {t("components.about.copyright")} (c) Superbacked, Inc.
      </Text>
      <Text fw="bold" size="sm" ta="center">
        {t("components.about.allRightsReserved")}
      </Text>
      <Space h="lg" />
      <Text c="dark.4" size="sm" ta="center">
        {t("components.about.version")} {window.api.invokeSync.getVersion()}
      </Text>
      <Space h="xl" />
    </Modal>
  )
}

export default About
