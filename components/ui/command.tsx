import {
  Command as UiCommand,
  CommandEmpty as UiCommandEmpty,
  CommandGroup as UiCommandGroup,
  CommandGroupLabel as UiCommandGroupLabel,
  CommandInput as UiCommandInput,
  CommandItem as UiCommandItem,
  CommandItemText as UiCommandItemText,
  CommandList as UiCommandList,
  CommandSeparator as UiCommandSeparator,
} from "@ui-sdk/react/command"
import type * as React from "react"

import { Icon } from "@/components/ui/icon"
import { chosenItem } from "@/lib/chosen-item"
import { cn } from "@/lib/utils"

function Command({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiCommand>, "className"> & {
  className?: string
}) {
  return (
    <UiCommand
      data-kit="command"
      className={cn("flex size-full flex-col gap-2 overflow-visible", className)}
      {...props}
    />
  )
}

function CommandInput({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiCommandInput>, "className"> & {
  className?: string
}) {
  return (
    <div data-kit="input-group" className="w-full">
      <span
        data-kit="input-addon"
        className="inline-flex shrink-0 items-center pl-2.5"
      >
        <Icon name="search" size={14} />
      </span>
      <UiCommandInput
        data-kit="input"
        className={cn(
          "h-9 w-full outline-none disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        {...props}
      />
    </div>
  )
}

function CommandList({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiCommandList>, "className"> & {
  className?: string
}) {
  return (
    <UiCommandList
      data-kit="command-list"
      className={cn(
        "no-scrollbar max-h-60 scroll-py-1 overflow-x-hidden overflow-y-auto outline-none",
        className
      )}
      {...props}
    />
  )
}

function CommandEmpty({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiCommandEmpty>, "className"> & {
  className?: string
}) {
  return (
    <UiCommandEmpty
      data-kit="empty"
      className={cn("py-4 text-center text-xs text-muted-foreground", className)}
      {...props}
    />
  )
}

function CommandGroup({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiCommandGroup>, "className"> & {
  className?: string
}) {
  return (
    <UiCommandGroup
      className={cn("grid gap-0.5 overflow-hidden", className)}
      {...props}
    />
  )
}

function CommandGroupLabel({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiCommandGroupLabel>, "className"> & {
  className?: string
}) {
  return (
    <UiCommandGroupLabel
      data-kit="label"
      className={cn("px-2 py-1 text-[10px] text-muted-foreground", className)}
      {...props}
    />
  )
}

function CommandItem({
  className,
  children,
  ...props
}: Omit<
  React.ComponentProps<typeof UiCommandItem>,
  "className" | "children"
> & {
  className?: string
  children?: React.ReactNode
}) {
  return (
    <UiCommandItem
      data-kit="option"
      {...chosenItem}
      className={cn(
        "group/command-item flex items-center justify-between gap-2 rounded-sm px-2.5 py-2 text-xs uppercase tracking-wider outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-primary data-highlighted:text-primary-foreground",
        className
      )}
      {...props}
    >
      {children}
      <span className="ml-auto opacity-0 group-data-[checked=true]/command-item:opacity-100">
        <Icon name="check" size={14} />
      </span>
    </UiCommandItem>
  )
}

function CommandItemText({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiCommandItemText>, "className"> & {
  className?: string
}) {
  return (
    <UiCommandItemText
      className={cn("[&_mark]:bg-transparent [&_mark]:font-semibold", className)}
      {...props}
    />
  )
}

function CommandSeparator({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiCommandSeparator>, "className"> & {
  className?: string
}) {
  return (
    <UiCommandSeparator
      data-kit="separator"
      className={cn("my-1", className)}
      {...props}
    />
  )
}

export {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandItemText,
  CommandList,
  CommandSeparator,
}
