import {
  Drawer as UiDrawer,
  DrawerBackdrop as UiDrawerBackdrop,
  DrawerClose as UiDrawerClose,
  DrawerContent as UiDrawerContent,
  DrawerDescription as UiDrawerDescription,
  DrawerTitle as UiDrawerTitle,
  DrawerTrigger as UiDrawerTrigger,
} from "@ui-sdk/react/drawer"
import type * as React from "react"

import { Icon } from "@/components/ui/icon"
import { cn } from "@/lib/utils"

function Sheet({
  side = "right",
  ...props
}: React.ComponentProps<typeof UiDrawer>) {
  return <UiDrawer driver="pointer" side={side} {...props} />
}

function SheetTrigger({
  ...props
}: React.ComponentProps<typeof UiDrawerTrigger>) {
  return <UiDrawerTrigger {...props} />
}

function SheetClose({ ...props }: React.ComponentProps<typeof UiDrawerClose>) {
  return <UiDrawerClose {...props} />
}

function SheetBackdrop({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiDrawerBackdrop>, "className"> & {
  className?: string
}) {
  return (
    <UiDrawerBackdrop
      data-kit="backdrop"
      className={cn(className)}
      {...props}
    />
  )
}

function SheetContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: Omit<
  React.ComponentProps<typeof UiDrawerContent>,
  "className" | "children"
> & {
  className?: string
  children?: React.ReactNode
  showCloseButton?: boolean
}) {
  return (
    <>
      <SheetBackdrop />
      <UiDrawerContent data-kit="drawer" className={cn(className)} {...props}>
        <div data-kit="drawer-body" className="relative flex flex-col gap-4">
          {children}
          {showCloseButton && (
            <UiDrawerClose
              data-kit="button"
              data-tone="ghost"
              data-size="icon-sm"
              aria-label="Close"
              className="absolute top-3 right-3"
            >
              <Icon name="close" size={14} />
              <span className="sr-only">Close</span>
            </UiDrawerClose>
          )}
        </div>
      </UiDrawerContent>
    </>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <header
      data-kit="drawer-head"
      className={cn("flex flex-col gap-1 pr-8", className)}
      {...props}
    />
  )
}

function SheetTitle({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiDrawerTitle>, "className"> & {
  className?: string
}) {
  return (
    <UiDrawerTitle
      data-kit="dialog-title"
      className={cn("text-sm font-medium uppercase tracking-wider", className)}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiDrawerDescription>, "className"> & {
  className?: string
}) {
  return (
    <UiDrawerDescription
      data-kit="dialog-description"
      className={cn("text-xs text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetBackdrop,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
}
