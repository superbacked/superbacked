import { Anchor, AnchorProps, ElementProps, Text } from "@mantine/core"
import { forwardRef } from "react"

// Whatever else a button takes goes on to it — a margin, and what a
// popover sets on the link it opens from
type HintLinkProps = AnchorProps & ElementProps<"button", keyof AnchorProps>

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
const HintLink = forwardRef<HTMLButtonElement, HintLinkProps>((props, ref) => {
  const { children, ...otherProps } = props
  return (
    <Anchor
      {...otherProps}
      c="inherit"
      component="button"
      fz="inherit"
      onMouseDown={(event) => {
        if (
          document.activeElement instanceof HTMLInputElement ||
          document.activeElement instanceof HTMLTextAreaElement
        ) {
          event.preventDefault()
        }
      }}
      ref={ref}
      type="button"
    >
      <Text fw="bold" inherit span variant="signatureGradient">
        {children}
      </Text>
    </Anchor>
  )
})

HintLink.displayName = "HintLink"

export default HintLink
