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

// Above the view it floats over: a hint may hold links (see
// src/main/components/ChooseHint.tsx), and a full-window layer of the
// view painted over the badge would take their clicks — the frame that
// follows it (see src/main/components/Frame.tsx) or the scanner’s
// centered start button (see src/main/components/Scanner.tsx)
const FloatingActionBadgeContainer = styled(InlineActionBadgeContainer)`
  position: absolute;
  right: 0;
  bottom: 30px;
  left: 0;
  z-index: 1;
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
      {/* A sentence, so it is set like one: sentence case at the xs text
          size rather than Mantine’s tiny capitals, which suit a
          one-word tag. The lg badge gives the pill the height for it.
          In the text color, like the hints set as plain text elsewhere
          — the signature gradient is kept for titles and calls to
          action. Neither the pill nor its label clips: a hint may hold
          links (see src/main/components/ChooseHint.tsx), whose focus
          ring reaches past the line of text */}
      <Badge
        c="var(--mantine-color-text)"
        color={props.color ?? "dark.7"}
        fz="xs"
        size="lg"
        styles={{ label: { overflow: "visible" } }}
        sx={{ overflow: "visible" }}
        tt="none"
      >
        {props.children}
      </Badge>
    </Container>
  )
}

export default ActionBadge
