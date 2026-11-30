import { Textarea as UiTextarea } from "@ui-sdk/react/textarea"
import type * as React from "react"

import { cn } from "@/lib/utils"

function Textarea({
  className,
  autoResize = true,
  ...props
}: Omit<React.ComponentProps<typeof UiTextarea>, "className"> & {
  className?: string
}) {
  return (
    <UiTextarea
      data-kit="input"
      data-multiline=""
      autoResize={autoResize}
      className={cn(
        "w-full outline-none disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
