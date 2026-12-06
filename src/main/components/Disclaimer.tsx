import styled from "@emotion/styled"
import { Anchor, Button, FocusTrap, Space, Switch, Text } from "@mantine/core"
import { useForm } from "@mantine/form"
import { Fragment, FunctionComponent } from "react"
import { Trans, useTranslation } from "react-i18next"

import Frame from "@/src/main/components/Frame"
import Overlay from "@/src/main/components/Overlay"
import {
  acceptLaunchTerms,
  useCover,
  useLaunchTermsAccepted,
} from "@/src/main/utilities/cover"
import { layers } from "@/src/main/utilities/layers"

// The shared frame, raised above the overlay that covers the route
// behind it
const Container = styled(Frame)`
  z-index: ${layers.launchDisclaimer};
`

const Disclaimer: FunctionComponent = () => {
  const { t } = useTranslation()
  const show = useLaunchTermsAccepted() === false
  // The views behind the terms are inert while they show, and the menu
  // and drops wait for them to be accepted (see
  // src/main/utilities/cover.ts)
  useCover(show)
  const form = useForm({
    initialValues: {
      accept: false,
    },
  })
  return show === true ? (
    <Fragment>
      <Overlay zIndex={layers.launchDisclaimerOverlay} />
      {/* Tab stays among the terms’ own controls. Focus starts on nothing
          visible, so no control shows a focus ring before a key is
          pressed */}
      <FocusTrap active>
        <Container>
          <FocusTrap.InitialFocus />
          {/* At the size of every other passage of prose in the app, and
              of the switch under it */}
          <Text size="sm">
            <Trans
              i18nKey="components.disclaimer.superbackedOsRecommendation"
              components={{
                anchor: (
                  <Anchor
                    c="inherit"
                    component="button"
                    type="button"
                    onClick={() => {
                      void window.api.invoke.openExternalUrl(
                        "https://superbacked.com/superbacked-os"
                      )
                    }}
                  />
                ),
                bold: <Text fw="bold" variant="signatureGradient" span />,
              }}
            />
          </Text>
          <Space h="lg" />
          <Text size="sm">
            <Trans
              i18nKey="components.disclaimer.limitationOfLiability"
              components={{
                bold: <Text fw="bold" variant="signatureGradient" span />,
              }}
            />
          </Text>
          <Space h="lg" />
          <form noValidate>
            <Switch
              checked={form.values.accept}
              label={t("components.disclaimer.agree")}
              withThumbIndicator={false}
              {...form.getInputProps("accept", { withFocus: false })}
            />
            <Space h="xl" />
            <Button
              disabled={!form.values.accept}
              fullWidth
              size="sm"
              variant="signatureGradient"
              onClick={acceptLaunchTerms}
            >
              {t("components.disclaimer.useSuperbacked")}
            </Button>
          </form>
        </Container>
      </FocusTrap>
    </Fragment>
  ) : null
}

export default Disclaimer
