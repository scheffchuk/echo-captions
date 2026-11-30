import {
  AlertDialog as UiAlertDialog,
  AlertDialogBackdrop as UiAlertDialogBackdrop,
  AlertDialogClose as UiAlertDialogClose,
  AlertDialogContent as UiAlertDialogContent,
  AlertDialogDescription as UiAlertDialogDescription,
  AlertDialogTitle as UiAlertDialogTitle,
  AlertDialogTrigger as UiAlertDialogTrigger,
} from "@ui-sdk/react/alert-dialog"
import type * as React from "react"

import type { ButtonTone } from "@/components/ui/button"
import { cn } from "@/lib/utils"

function AlertDialog({
  ...props
}: React.ComponentProps<typeof UiAlertDialog>) {
  return <UiAlertDialog {...props} />
}

function AlertDialogTrigger({
  ...props
}: React.ComponentProps<typeof UiAlertDialogTrigger>) {
  return <UiAlertDialogTrigger {...props} />
}

function AlertDialogBackdrop({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiAlertDialogBackdrop>, "className"> & {
  className?: string
}) {
  return (
    <UiAlertDialogBackdrop
      data-kit="backdrop"
      className={cn(className)}
      {...props}
    />
  )
}

function AlertDialogContent({
  className,
  children,
  ...props
}: Omit<
  React.ComponentProps<typeof UiAlertDialogContent>,
  "className" | "children"
> & {
  className?: string
  children?: React.ReactNode
}) {
  return (
    <>
      <AlertDialogBackdrop />
      <UiAlertDialogContent data-kit="dialog" {...props}>
        <div data-kit="dialog-surface" className={cn(className)}>
          {children}
        </div>
      </UiAlertDialogContent>
    </>
  )
}

function AlertDialogHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-header"
      className={cn(className)}
      {...props}
    />
  )
}

function AlertDialogFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-footer"
      data-kit="actions"
      className={cn(className)}
      {...props}
    />
  )
}

function AlertDialogTitle({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiAlertDialogTitle>, "className"> & {
  className?: string
}) {
  return (
    <UiAlertDialogTitle
      data-kit="dialog-title"
      className={cn(className)}
      {...props}
    />
  )
}

function AlertDialogDescription({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiAlertDialogDescription>, "className"> & {
  className?: string
}) {
  return (
    <UiAlertDialogDescription
      data-kit="dialog-description"
      className={cn(className)}
      {...props}
    />
  )
}

function AlertDialogAction({
  className,
  tone = "primary",
  value = "confirm",
  ...props
}: Omit<React.ComponentProps<typeof UiAlertDialogClose>, "className"> & {
  tone?: ButtonTone
  className?: string
}) {
  return (
    <UiAlertDialogClose
      data-kit="button"
      data-tone={tone}
      value={value}
      className={cn(className)}
      {...props}
    />
  )
}

function AlertDialogCancel({
  className,
  tone = "secondary",
  ...props
}: Omit<React.ComponentProps<typeof UiAlertDialogClose>, "className"> & {
  tone?: ButtonTone
  className?: string
}) {
  return (
    <UiAlertDialogClose
      data-kit="button"
      data-tone={tone}
      className={cn(className)}
      {...props}
    />
  )
}

export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogBackdrop,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
}
