import { Anchor, Text } from "@mantine/core"
import { FunctionComponent, ReactNode } from "react"

interface HintLinkProps {
  children?: ReactNode
  onClick?: () => void
}

// A link inside a hint — set like the link in the launch terms (see
// src/main/components/Disclaimer.tsx): bold, in the signature gradient
// and underlined on hover, at the size of the hint it is part of. A
// click leaves the focus where it is (it is often beside a field being
// typed in), like the buttons beside the create form
const HintLink: FunctionComponent<HintLinkProps> = (props) => {
  return (
    <Anchor
      c="inherit"
      component="button"
      fz="inherit"
      onClick={props.onClick}
      onMouseDown={(event) => {
        event.preventDefault()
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
