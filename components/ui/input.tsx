import {
  Input as UiInput,
  InputClear as UiInputClear,
} from "@ui-sdk/react/input"
import type * as React from "react"

import { Icon } from "@/components/ui/icon"
import { cn } from "@/lib/utils"

function Input({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiInput>, "className"> & {
  className?: string
}) {
  return (
    <UiInput
      data-kit="input"
      className={cn(
        "w-full min-w-0 outline-none disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

function InputClear({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof UiInputClear>, "className"> & {
  className?: string
}) {
  return (
    <UiInputClear
      data-kit="input-addon"
      className={cn(
        "inline-flex size-7 shrink-0 items-center justify-center rounded-sm outline-none disabled:pointer-events-none disabled:opacity-40",
        className
      )}
      {...props}
    >
      {children ?? <Icon name="close" size={14} />}
    </UiInputClear>
  )
}

export { Input, InputClear }
