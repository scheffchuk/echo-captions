import type * as React from "react"

import { cn } from "@/lib/utils"

function Card({
  title,
  description,
  action,
  children,
  footer,
  className,
  id,
}: {
  title?: string
  description?: string
  action?: React.ReactNode
  children: React.ReactNode
  footer?: React.ReactNode
  className?: string
  id?: string
}) {
  return (
    <section
      id={id}
      data-kit="card"
      aria-label={title}
      className={cn(className)}
    >
      {(title || description || action) && (
        <header data-kit="card-header">
          <div className="min-w-0">
            {title && <h3 data-kit="card-title">{title}</h3>}
            {description && <p data-kit="card-description">{description}</p>}
          </div>
          {action}
        </header>
      )}
      <div data-kit="card-body">{children}</div>
      {footer && <footer data-kit="card-footer">{footer}</footer>}
    </section>
  )
}

export { Card }
