import styled from "@emotion/styled"
import { Badge, DefaultMantineColor } from "@mantine/core"
import { FunctionComponent, ReactNode } from "react"

import {
  notificationHeight,
  notificationOffset,
} from "@/src/main/utilities/notificationSlot"

const InlineActionBadgeContainer = styled.div`
  width: 100%;
  display: flex;
  align-items: center;
  flex-direction: column;
  justify-content: center;
`

// How tall the floating badge is (Mantine’s lg badge) and where it
// sits above the window’s bottom edge, in pixels — centered on the
// notifications, which show beside it at the bottom of the window: a
// hint and a notification are often on screen together (the scanner’s,
// while a blockset is restored), and read as one row
const floatingActionBadgeHeight = 26
const floatingActionBadgeOffset =
  notificationOffset + (notificationHeight - floatingActionBadgeHeight) / 2

// What a view that scrolls leaves clear above and below its content, in
// pixels, so nothing ends behind the floating badge at the bottom of the
// page — the badge and a gap above it. Both sides, so content that fits
// the window stays centered
export const floatingActionBadgeClearance =
  floatingActionBadgeOffset + floatingActionBadgeHeight + 16

// Fixed to the window, so it stays in place while a view taller than
// the window scrolls under it. Above the view it floats over: a hint
// may hold links (see src/main/components/ChooseHint.tsx), and a
// full-window layer of the view painted over the badge would take
// their clicks — the frame that follows it (see
// src/main/components/Frame.tsx) or the scanner’s centered start
// button (see src/main/components/Scanner.tsx). Only the badge takes
// clicks: the row it is centered in spans the window, and would
// otherwise keep them from what scrolls under it beside the badge
const FloatingActionBadgeContainer = styled(InlineActionBadgeContainer)`
  position: fixed;
  right: 0;
  bottom: ${floatingActionBadgeOffset}px;
  left: 0;
  z-index: 1;
  pointer-events: none;

  & > * {
    pointer-events: auto;
  }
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
