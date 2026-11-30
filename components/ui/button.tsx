import { Button as SdkButton } from "@ui-sdk/react/button"
import type * as React from "react"

type Tone = "primary" | "secondary" | "danger" | "ghost" | "link"
type Size = "default" | "sm" | "lg" | "icon" | "icon-sm"

function Button({
  tone = "secondary",
  size,
  round,
  ...props
}: React.ComponentProps<typeof SdkButton> & {
  tone?: Tone
  size?: Size
  round?: boolean
}) {
  return (
    <SdkButton
      data-kit="button"
      data-tone={tone}
      data-size={size && size !== "default" ? size : undefined}
      data-shape={round ? "round" : undefined}
      {...props}
    />
  )
}

export { Button }
export type { Size as ButtonSize, Tone as ButtonTone }
