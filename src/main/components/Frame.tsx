import styled from "@emotion/styled"

// The frame’s padding, in pixels — exported for content that fills the
// window from outside the frame’s flow and has to keep the same inset
// (see the source settings in src/main/components/Scanner.tsx)
export const framePadding = 40

// The frame every full-window view lays its content in — the padding is
// the only side inset, so every view shares one content width and none
// insets its content further. Content is centered vertically and
// stretches to the frame’s width
const Frame = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  width: 100vw;
  height: 100vh;
  padding: ${framePadding}px;
  z-index: 0;
`

export default Frame
