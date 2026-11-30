import { Label as UiLabel } from "@ui-sdk/react/label"
import type * as React from "react"

import { cn } from "@/lib/utils"

function Label({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiLabel>, "className"> & {
  className?: string
}) {
  return (
    <UiLabel
      data-kit="label"
      className={cn(
        "inline-flex items-center gap-1.5 select-none peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

export { Label }
