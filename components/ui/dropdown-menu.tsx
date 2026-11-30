import {
  Menu as UiMenu,
  MenuCheckboxItem as UiMenuCheckboxItem,
  MenuContent as UiMenuContent,
  MenuGroup as UiMenuGroup,
  MenuGroupLabel as UiMenuGroupLabel,
  MenuItem as UiMenuItem,
  MenuItemIcon as UiMenuItemIcon,
  MenuItemIndicator as UiMenuItemIndicator,
  MenuRadioGroup as UiMenuRadioGroup,
  MenuRadioItem as UiMenuRadioItem,
  MenuSeparator as UiMenuSeparator,
  MenuTrigger as UiMenuTrigger,
} from "@ui-sdk/react/menu"
import type * as React from "react"

import { Icon } from "@/components/ui/icon"
import { chosenItem } from "@/lib/chosen-item"
import { cn } from "@/lib/utils"

function DropdownMenu({ ...props }: React.ComponentProps<typeof UiMenu>) {
  return <UiMenu {...props} />
}

function DropdownMenuTrigger({
  ...props
}: React.ComponentProps<typeof UiMenuTrigger>) {
  return <UiMenuTrigger {...props} />
}

function DropdownMenuContent({
  className,
  align = "start",
  sideOffset = 10,
  ...props
}: Omit<React.ComponentProps<typeof UiMenuContent>, "className"> & {
  className?: string
}) {
  return (
    <UiMenuContent
      data-kit="popup"
      sideOffset={sideOffset}
      align={align}
      className={cn(
        "z-60 max-h-(--available-height) overflow-x-hidden overflow-y-auto outline-none",
        className
      )}
      {...props}
    />
  )
}

function DropdownMenuItem({
  className,
  variant = "default",
  ...props
}: Omit<React.ComponentProps<typeof UiMenuItem>, "className"> & {
  className?: string
  variant?: "default" | "destructive"
}) {
  return (
    <UiMenuItem
      data-kit="option"
      destructive={variant === "destructive"}
      {...chosenItem}
      className={cn(
        "data-disabled:pointer-events-none data-disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

function DropdownMenuRadioGroup({
  ...props
}: React.ComponentProps<typeof UiMenuRadioGroup>) {
  return <UiMenuRadioGroup {...props} />
}

function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: Omit<
  React.ComponentProps<typeof UiMenuRadioItem>,
  "className" | "children"
> & {
  className?: string
  children?: React.ReactNode
}) {
  return (
    <UiMenuRadioItem
      data-kit="option"
      {...chosenItem}
      className={cn(
        "justify-between data-disabled:pointer-events-none data-disabled:opacity-50",
        className
      )}
      {...props}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <UiMenuItemIndicator className="inline-flex shrink-0 items-center">
        <Icon name="check" size={14} />
      </UiMenuItemIndicator>
    </UiMenuRadioItem>
  )
}

function DropdownMenuCheckboxItem({
  className,
  children,
  ...props
}: Omit<
  React.ComponentProps<typeof UiMenuCheckboxItem>,
  "className" | "children"
> & {
  className?: string
  children?: React.ReactNode
}) {
  return (
    <UiMenuCheckboxItem
      data-kit="option"
      {...chosenItem}
      className={cn(
        "justify-between data-disabled:pointer-events-none data-disabled:opacity-50",
        className
      )}
      {...props}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <UiMenuItemIndicator className="inline-flex shrink-0 items-center">
        <Icon name="check" size={14} />
      </UiMenuItemIndicator>
    </UiMenuCheckboxItem>
  )
}

function DropdownMenuItemIcon({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiMenuItemIcon>, "className"> & {
  className?: string
}) {
  return (
    <UiMenuItemIcon
      className={cn("inline-flex shrink-0 items-center", className)}
      {...props}
    />
  )
}

function DropdownMenuGroup({
  ...props
}: React.ComponentProps<typeof UiMenuGroup>) {
  return <UiMenuGroup {...props} />
}

function DropdownMenuGroupLabel({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiMenuGroupLabel>, "className"> & {
  className?: string
}) {
  return (
    <UiMenuGroupLabel
      data-kit="label"
      className={cn("px-2.5 py-1 text-[10px] opacity-60", className)}
      {...props}
    />
  )
}

function DropdownMenuSeparator({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiMenuSeparator>, "className"> & {
  className?: string
}) {
  return (
    <UiMenuSeparator
      data-kit="separator"
      className={cn("my-1 opacity-40", className)}
      {...props}
    />
  )
}

export {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuGroupLabel,
  DropdownMenuItem,
  DropdownMenuItemIcon,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
}
