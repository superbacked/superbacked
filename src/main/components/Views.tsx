import { FunctionComponent, ReactNode } from "react"

import { useCovered } from "@/src/main/utilities/cover"

interface ViewsProps {
  children?: ReactNode
}

// The window’s views — inert while anything covers them, so nothing out
// of sight takes the focus or a key (see src/main/utilities/cover.ts).
// The wrapper lays nothing out of its own, so the views sit in the
// window as if it were not there
const Views: FunctionComponent<ViewsProps> = (props) => {
  const covered = useCovered()
  return (
    <div inert={covered} style={{ display: "contents" }}>
      {props.children}
    </div>
  )
}

export default Views
