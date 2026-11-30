import {
  Calendar as UiCalendar,
  CalendarDay as UiCalendarDay,
  CalendarGrid as UiCalendarGrid,
  CalendarHeading as UiCalendarHeading,
  CalendarNext as UiCalendarNext,
  CalendarPrevious as UiCalendarPrevious,
  CalendarWeekday as UiCalendarWeekday,
  CalendarWeekdays as UiCalendarWeekdays,
  CalendarWeeks as UiCalendarWeeks,
} from "@ui-sdk/react/calendar"
import type * as React from "react"

import { Icon } from "@/components/ui/icon"
import { cn } from "@/lib/utils"

function dateToIsoDate(date: Date | undefined): string | null {
  if (!date || Number.isNaN(date.getTime())) return null
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")

  return `${year}-${month}-${day}`
}

function isoDateToDate(value: string | null): Date | undefined {
  if (!value) return undefined
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)

  if (!match) return undefined

  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
}

function Calendar({
  className,
  selected,
  onSelect,
  showOutsideDays = true,
  ...props
}: Omit<
  React.ComponentProps<typeof UiCalendar>,
  "className" | "mode" | "value" | "onValueChange" | "onSelect"
> & {
  className?: string
  selected?: Date
  onSelect?: (date: Date | undefined) => void
}) {
  return (
    <UiCalendar
      data-kit="calendar"
      mode="single"
      deselectable
      showOutsideDays={showOutsideDays}
      value={dateToIsoDate(selected)}
      onValueChange={(next) => {
        if (!Array.isArray(next)) {
          onSelect?.(isoDateToDate(next))
        } else {
          onSelect?.(undefined)
        }
      }}
      className={cn("w-fit p-1", className)}
      {...props}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <UiCalendarPrevious
          data-kit="calendar-nav"
          aria-label="Previous month"
        >
          <Icon name="prev" size={14} />
        </UiCalendarPrevious>
        <UiCalendarHeading
          data-kit="calendar-heading"
          className="text-xs font-medium uppercase tracking-wider select-none"
        />
        <UiCalendarNext data-kit="calendar-nav" aria-label="Next month">
          <Icon name="next" size={14} />
        </UiCalendarNext>
      </div>
      <UiCalendarGrid data-kit="calendar-grid">
        <UiCalendarWeekdays>
          {(index) => (
            <UiCalendarWeekday
              index={index}
              data-kit="calendar-weekday"
              className="select-none"
            />
          )}
        </UiCalendarWeekdays>
        <UiCalendarWeeks>
          {(cell) => (
            <UiCalendarDay
              value={cell.date}
              data-day={cell.date}
              data-kit="calendar-day"
            />
          )}
        </UiCalendarWeeks>
      </UiCalendarGrid>
    </UiCalendar>
  )
}

export { Calendar, dateToIsoDate, isoDateToDate }
