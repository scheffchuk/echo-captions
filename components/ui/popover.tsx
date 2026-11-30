import {
  Popover as UiPopover,
  PopoverClose as UiPopoverClose,
  PopoverContent as UiPopoverContent,
  PopoverDescription as UiPopoverDescription,
  PopoverTitle as UiPopoverTitle,
  PopoverTrigger as UiPopoverTrigger,
} from "@ui-sdk/react/popover"
import type * as React from "react"

import { cn } from "@/lib/utils"

function Popover({ ...props }: React.ComponentProps<typeof UiPopover>) {
  return <UiPopover {...props} />
}

function PopoverTrigger({
  ...props
}: React.ComponentProps<typeof UiPopoverTrigger>) {
  return <UiPopoverTrigger {...props} />
}

function PopoverClose({
  ...props
}: React.ComponentProps<typeof UiPopoverClose>) {
  return <UiPopoverClose {...props} />
}

function PopoverTitle({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiPopoverTitle>, "className"> & {
  className?: string
}) {
  return (
    <UiPopoverTitle
      data-kit="label"
      className={cn("text-xs font-medium uppercase tracking-wider", className)}
      {...props}
    />
  )
}

function PopoverDescription({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiPopoverDescription>, "className"> & {
  className?: string
}) {
  return (
    <UiPopoverDescription
      className={cn("text-xs text-muted-foreground", className)}
      {...props}
    />
  )
}

function PopoverContent({
  className,
  align = "center",
  sideOffset = 10,
  children,
  ...props
}: Omit<
  React.ComponentProps<typeof UiPopoverContent>,
  "className" | "children"
> & {
  className?: string
  children?: React.ReactNode
}) {
  return (
    <UiPopoverContent
      data-kit="popover"
      align={align}
      sideOffset={sideOffset}
      className="z-55 m-0 border-0 bg-transparent p-0 outline-none"
      {...props}
    >
      <div
        data-kit="popover-surface"
        data-size="panel"
        className={cn(
          "max-h-(--available-height) overflow-y-auto",
          className
        )}
      >
        {children}
      </div>
    </UiPopoverContent>
  )
}

export {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
}
