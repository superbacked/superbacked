import styled from "@emotion/styled"
import { Badge, DefaultMantineColor } from "@mantine/core"
import { FunctionComponent, ReactNode } from "react"

const InlineActionBadgeContainer = styled.div`
  width: 100%;
  display: flex;
  align-items: center;
  flex-direction: column;
  justify-content: center;
`

const FloatingActionBadgeContainer = styled(InlineActionBadgeContainer)`
  position: absolute;
  right: 0;
  bottom: 30px;
  left: 0;
`

type ActionBadgeProps = {
  children: ReactNode
  color?: DefaultMantineColor
  // In the flow of its parent rather than floating over its bottom edge
  // — for content the badge must not cover (see
  // src/main/components/QrCodeModal.tsx)
  inline?: boolean
}

const ActionBadge: FunctionComponent<ActionBadgeProps> = (props) => {
  const Container =
    props.inline === true
      ? InlineActionBadgeContainer
      : FloatingActionBadgeContainer
  return (
    <Container>
      <Badge
        color={props.color ?? "dark.7"}
        size="sm"
        styles={{
          label: {
            backgroundImage: "var(--sb-gradient)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            backgroundClip: "text",
          },
        }}
        sx={{ overflow: "visible" }}
      >
        {props.children}
      </Badge>
    </Container>
  )
}

export default ActionBadge
