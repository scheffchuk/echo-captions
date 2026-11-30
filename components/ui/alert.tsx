import type * as React from "react"

import { cn } from "@/lib/utils"

type Tone = "neutral" | "info" | "success" | "warning" | "danger"

function Alert({
  tone = "info",
  title,
  action,
  className,
  children,
}: {
  tone?: Tone
  title: string
  action?: React.ReactNode
  className?: string
  children?: React.ReactNode
}) {
  return (
    <div
      data-kit="alert"
      data-tone={tone}
      role={tone === "danger" ? "alert" : "status"}
      className={cn(className)}
    >
      <div data-kit="legend">
        <span data-kit="alert-led" aria-hidden />
        <strong data-kit="alert-title">{title}</strong>
      </div>
      {children ? <p data-kit="alert-description">{children}</p> : null}
      {action ? (
        <div className="flex flex-wrap items-center justify-center gap-2 px-1.5">
          {action}
        </div>
      ) : null}
    </div>
  )
}

export { Alert }
export type { Tone as AlertTone }
