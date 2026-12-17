import {
  Field as UiField,
  FieldDescription as UiFieldDescription,
  FieldError as UiFieldError,
  FieldGroup as UiFieldGroup,
  FieldLabel as UiFieldLabel,
  FieldLegend as UiFieldLegend,
  FieldSet as UiFieldSet,
} from "@ui-sdk/react/field"
import type * as React from "react"
import { useMemo } from "react"

import { cn } from "@/lib/utils"

function Field({
  className,
  orientation = "vertical",
  ...props
}: Omit<React.ComponentProps<typeof UiField>, "className"> & {
  orientation?: "vertical" | "horizontal" | "responsive"
  className?: string
}) {
  return (
    <UiField
      data-kit="field"
      data-orientation={orientation}
      className={cn(
        "group/field flex w-full gap-2",
        orientation === "horizontal" ? "flex-row items-center" : "flex-col",
        className
      )}
      {...props}
    />
  )
}

function FieldLabel({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiFieldLabel>, "className"> & {
  className?: string
}) {
  return (
    <UiFieldLabel
      data-kit="label"
      className={cn(
        "inline-flex w-fit items-center gap-1.5 select-none group-data-disabled/field:opacity-50",
        className
      )}
      {...props}
    />
  )
}

function FieldDescription({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiFieldDescription>, "className"> & {
  className?: string
}) {
  return (
    <UiFieldDescription
      className={cn("text-xs text-muted-foreground", className)}
      {...props}
    />
  )
}

function FieldError({
  className,
  children,
  errors,
  match,
  ...props
}: Omit<React.ComponentProps<typeof UiFieldError>, "className" | "children"> & {
  className?: string
  children?: React.ReactNode
  errors?: Array<{ message?: string } | undefined>
}) {
  const content = useMemo(() => {
    if (children) {
      return children
    }

    if (!errors?.length) {
      return null
    }

    const uniqueErrors = [
      ...new Map(errors.map((error) => [error?.message, error])).values(),
    ]

    if (uniqueErrors.length === 1) {
      return uniqueErrors[0]?.message
    }

    return (
      <ul className="ml-4 flex list-disc flex-col gap-1">
        {uniqueErrors.map(
          (error) =>
            error?.message && <li key={error.message}>{error.message}</li>
        )}
      </ul>
    )
  }, [children, errors])

  if (match !== undefined) {
    return (
      <UiFieldError
        match={match}
        className={cn("text-xs font-medium text-destructive", className)}
        {...props}
      >
        {content}
      </UiFieldError>
    )
  }

  if (!content) {
    return null
  }

  return (
    <UiFieldError
      match
      role="alert"
      className={cn("text-xs font-medium text-destructive", className)}
      {...props}
    >
      {content}
    </UiFieldError>
  )
}

function FieldSet({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiFieldSet>, "className"> & {
  className?: string
}) {
  return (
    <UiFieldSet
      data-kit="fieldset"
      className={cn("m-0 min-w-0 border-0 p-0", className)}
      {...props}
    />
  )
}

function FieldLegend({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiFieldLegend>, "className"> & {
  className?: string
}) {
  return (
    <UiFieldLegend
      data-kit="legend"
      className={cn(className)}
      {...props}
    />
  )
}

function FieldGroup({
  className,
  ...props
}: Omit<React.ComponentProps<typeof UiFieldGroup>, "className"> & {
  className?: string
}) {
  return (
    <UiFieldGroup
      className={cn("flex flex-col gap-4", className)}
      {...props}
    />
  )
}

export {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
}
