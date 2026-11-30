import { InputGroup as UiInputGroup } from "@ui-sdk/react/input"
import type * as React from "react"

import { cn } from "@/lib/utils"

function InputGroup({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiInputGroup>, "className"> & {
  className?: string
}) {
  return (
    <UiInputGroup
      data-kit="input-group"
      className={cn("min-w-0", className)}
      {...props}
    />
  )
}

function InputGroupAddon({
  className,
  align = "inline-start",
  ...props
}: React.ComponentProps<"span"> & {
  align?: "inline-start" | "inline-end"
}) {
  return (
    <span
      data-kit="input-addon"
      data-align={align}
      className={cn(
        "inline-flex shrink-0 items-center justify-center px-2.5 select-none",
        align === "inline-start" ? "order-first pr-0" : "order-last pl-0",
        className
      )}
      {...props}
    />
  )
}

export { InputGroup, InputGroupAddon }
