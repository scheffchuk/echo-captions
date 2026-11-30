import {
  Dialog as UiDialog,
  DialogBackdrop as UiDialogBackdrop,
  DialogClose as UiDialogClose,
  DialogContent as UiDialogContent,
  DialogDescription as UiDialogDescription,
  DialogTitle as UiDialogTitle,
  DialogTrigger as UiDialogTrigger,
} from "@ui-sdk/react/dialog"
import type * as React from "react"

import { Icon } from "@/components/ui/icon"
import { cn } from "@/lib/utils"

function Dialog({ ...props }: React.ComponentProps<typeof UiDialog>) {
  return <UiDialog {...props} />
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof UiDialogTrigger>) {
  return <UiDialogTrigger {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof UiDialogClose>) {
  return <UiDialogClose {...props} />
}

function DialogBackdrop({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiDialogBackdrop>, "className"> & {
  className?: string
}) {
  return (
    <UiDialogBackdrop
      data-kit="backdrop"
      className={cn(className)}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  width,
  ...props
}: Omit<
  React.ComponentProps<typeof UiDialogContent>,
  "className" | "children"
> & {
  className?: string
  children?: React.ReactNode
  showCloseButton?: boolean
  width?: "sm" | "xs"
}) {
  return (
    <>
      <DialogBackdrop />
      <UiDialogContent data-kit="dialog" {...props}>
        <div
          data-kit="dialog-surface"
          data-size="panel"
          data-width={width}
          className={cn("gap-4", className)}
        >
          {children}
          {showCloseButton && (
            <UiDialogClose
              data-kit="button"
              data-tone="ghost"
              data-size="icon-sm"
              aria-label="Close"
              className="absolute top-3 right-3"
            >
              <Icon name="close" size={14} />
              <span className="sr-only">Close</span>
            </UiDialogClose>
          )}
        </div>
      </UiDialogContent>
    </>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-1 pr-8", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      data-kit="actions"
      className={cn("mt-2 border-t border-border pt-4", className)}
      {...props}
    >
      {children}
      {showCloseButton && (
        <UiDialogClose data-kit="button" data-tone="secondary" data-size="sm">
          Close
        </UiDialogClose>
      )}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiDialogTitle>, "className"> & {
  className?: string
}) {
  return (
    <UiDialogTitle
      data-kit="dialog-title"
      className={cn(className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiDialogDescription>, "className"> & {
  className?: string
}) {
  return (
    <UiDialogDescription
      data-kit="dialog-description"
      className={cn(className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
}
