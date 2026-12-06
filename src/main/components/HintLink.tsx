import { Anchor, Text } from "@mantine/core"
import { FunctionComponent, ReactNode } from "react"

interface HintLinkProps {
  children?: ReactNode
  onClick?: () => void
}

// A link inside a hint — set like the link in the launch terms (see
// src/main/components/Disclaimer.tsx): bold, in the signature gradient
// and underlined on hover, at the size of the hint it is part of.
//
// A click does not take the focus from a field (or any other input —
// a switch keeps it too, which does no harm): a hint is often beside
// one being typed in, whose caret it would take — and leaving a weak
// passphrase opens its disclaimer, in place of what the link does (see
// the buttons beside the create form in src/main/routes/Create.tsx).
// With no input to leave, the link takes the focus like any button
// that is clicked, so Enter presses it again and Tab goes on from it
const HintLink: FunctionComponent<HintLinkProps> = (props) => {
  return (
    <Anchor
      c="inherit"
      component="button"
      fz="inherit"
      onClick={props.onClick}
      onMouseDown={(event) => {
        if (
          document.activeElement instanceof HTMLInputElement ||
          document.activeElement instanceof HTMLTextAreaElement
        ) {
          event.preventDefault()
        }
      }}
      type="button"
    >
      <Text fw="bold" inherit span variant="signatureGradient">
        {props.children}
      </Text>
    </Anchor>
  )
}

export default HintLink
