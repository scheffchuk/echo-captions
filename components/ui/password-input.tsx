import {
  PasswordInput as UiPasswordInput,
  PasswordInputControl as UiPasswordInputControl,
  PasswordInputToggle as UiPasswordInputToggle,
} from "@ui-sdk/react/password-input"
import { EyeIcon, EyeOffIcon } from "lucide-react"
import type * as React from "react"

import { cn } from "@/lib/utils"

function PasswordInput({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiPasswordInput>, "className"> & {
  className?: string
}) {
  return (
    <UiPasswordInput
      data-kit="input-group"
      className={cn(
        "min-w-0 data-disabled:pointer-events-none data-disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

function PasswordInputControl({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiPasswordInputControl>, "className"> & {
  className?: string
}) {
  return (
    <UiPasswordInputControl
      data-kit="input"
      className={cn(
        "w-full min-w-0 flex-1 outline-none disabled:cursor-not-allowed",
        className
      )}
      {...props}
    />
  )
}

function PasswordInputToggle({
  className,
  ...props
}: Omit<
  React.ComponentProps<typeof UiPasswordInputToggle>,
  "className" | "children"
> & {
  className?: string
}) {
  return (
    <UiPasswordInputToggle
      data-kit="input-addon"
      aria-label="Show password"
      className={cn(
        "mr-1.5 inline-flex size-7 shrink-0 items-center justify-center rounded-sm outline-none disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4",
        className
      )}
      {...props}
    >
      {(state) =>
        state.visible ? (
          <EyeOffIcon aria-hidden="true" />
        ) : (
          <EyeIcon aria-hidden="true" />
        )
      }
    </UiPasswordInputToggle>
  )
}

export { PasswordInput, PasswordInputControl, PasswordInputToggle }
