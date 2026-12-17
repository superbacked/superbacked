import styled from "@emotion/styled"
import { Fragment, FunctionComponent } from "react"

// The short hash within a hash — the characters printed on the block,
// which tell at a glance which block the hash is of
const ShortHash = styled.span`
  font-weight: bold;
  background-image: var(--sb-gradient);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
`

interface BlockHashTextProps {
  hash: string
  // Shows the short hash alone, where the hash it stands for would not
  // fit
  short?: boolean
}

// The hash of a block as text, its short hash standing out — set
// inside text that gives the font and size
const BlockHashText: FunctionComponent<BlockHashTextProps> = (props) => {
  return (
    <Fragment>
      <ShortHash>{props.hash.substring(0, 8)}</ShortHash>
      {props.short === true ? null : props.hash.substring(8)}
    </Fragment>
  )
}

export default BlockHashText
