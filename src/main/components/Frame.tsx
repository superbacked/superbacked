import styled from "@emotion/styled"

// The frame’s padding, in pixels — exported for content that fills the
// window from outside the frame’s flow and has to keep the same inset
// (see the source settings in src/main/components/Scanner.tsx)
export const framePadding = 40

// The frame every full-window view lays its content in — the padding is
// the only side inset, so every view shares one content width and none
// insets its content further. Content is centered vertically and
// stretches to the frame’s width. A frame rendered with `tabIndex={-1}`
// can hold the focus while none of its controls asks for it (see
// src/main/utilities/focus.ts) — it is not a control itself, so it
// shows no focus ring
const Frame = styled.div`
  outline: none;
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
