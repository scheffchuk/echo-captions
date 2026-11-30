import {
  Select,
  SelectContent as UiSelectContent,
  SelectGroup as UiSelectGroup,
  SelectGroupLabel as UiSelectGroupLabel,
  SelectItem as UiSelectItem,
  SelectItemIndicator as UiSelectItemIndicator,
  SelectSeparator as UiSelectSeparator,
  SelectTrigger as UiSelectTrigger,
  SelectValue as UiSelectValue,
} from "@ui-sdk/react/select"
import type * as React from "react"

import { Icon } from "@/components/ui/icon"
import { chosenItem } from "@/lib/chosen-item"
import { cn } from "@/lib/utils"

function SelectValue({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiSelectValue>, "className"> & {
  className?: string
}) {
  return (
    <UiSelectValue
      className={cn(
        "line-clamp-1 flex items-center gap-1.5 data-placeholder:opacity-55",
        className
      )}
      {...props}
    />
  )
}

function SelectTrigger({
  className,
  children,
  ...props
}: Omit<
  React.ComponentProps<typeof UiSelectTrigger>,
  "className" | "children"
> & {
  className?: string
  children?: React.ReactNode
}) {
  return (
    <UiSelectTrigger
      data-kit="select-trigger"
      className={cn(
        "inline-flex w-fit items-center justify-between gap-2 whitespace-nowrap outline-none select-none disabled:cursor-not-allowed disabled:opacity-50 data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className
      )}
      {...props}
    >
      {children}
      <Icon name="chevron-down" size={14} />
    </UiSelectTrigger>
  )
}

function SelectContent({
  className,
  align = "start",
  sideOffset = 10,
  children,
  ...props
}: Omit<React.ComponentProps<typeof UiSelectContent>, "className"> & {
  className?: string
}) {
  return (
    <UiSelectContent
      data-kit="popup"
      align={align}
      sideOffset={sideOffset}
      className={cn(
        "z-60 max-h-(--available-height) min-w-(--anchor-width) overflow-x-hidden overflow-y-auto outline-none",
        className
      )}
      {...props}
    >
      {children}
    </UiSelectContent>
  )
}

function SelectItem({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof UiSelectItem>, "className" | "children"> & {
  className?: string
  children?: React.ReactNode
}) {
  return (
    <UiSelectItem
      data-kit="option"
      {...chosenItem}
      className={cn(
        "justify-between data-disabled:pointer-events-none data-disabled:opacity-50",
        className
      )}
      {...props}
    >
      <span className="truncate">{children}</span>
      <UiSelectItemIndicator className="inline-flex shrink-0 items-center">
        <Icon name="check" size={14} />
      </UiSelectItemIndicator>
    </UiSelectItem>
  )
}

function SelectGroup({
  ...props
}: React.ComponentProps<typeof UiSelectGroup>) {
  return <UiSelectGroup {...props} />
}

function SelectGroupLabel({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiSelectGroupLabel>, "className"> & {
  className?: string
}) {
  return (
    <UiSelectGroupLabel
      data-kit="label"
      className={cn("px-2.5 py-1 text-[10px] opacity-60", className)}
      {...props}
    />
  )
}

function SelectSeparator({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiSelectSeparator>, "className"> & {
  className?: string
}) {
  return (
    <UiSelectSeparator
      data-kit="separator"
      className={cn("my-1 opacity-40", className)}
      {...props}
    />
  )
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
}
