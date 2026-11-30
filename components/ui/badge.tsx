import type * as React from "react"

import { cn } from "@/lib/utils"

type Tone = "neutral" | "info" | "success" | "warning" | "danger"

function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: Tone
  className?: string
  children: React.ReactNode
}) {
  return (
    <span data-kit="badge" data-tone={tone} className={cn(className)}>
      {children}
    </span>
  )
}

export { Badge }
export type { Tone as BadgeTone }
