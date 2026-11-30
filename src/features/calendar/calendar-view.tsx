import {
  startOfWeek,
  addDays,
  addWeeks,
  format,
  isToday,
  parseISO,
} from 'date-fns'
import { useState, useRef, useEffect, useCallback, useMemo, memo } from 'react'
import type { Task } from '@/features/tasks/use-tasks'
import {
  useConnectedCalendars,
  useToggleCalendarVisibility,
  useToggleCalendarGroupVisibility,
  getPillGroups,
  getEventDateBounds,
  isUsHolidayCalendar,
  isUsHolidayEvent,
  type CalendarEvent,
  type ConnectedCalendar,
  type PillGroup,
  type EventDateBounds,
} from './use-calendar'
import { useEventColorRules, applyColorRules, type EventColorRule } from '@/features/settings/use-event-color-rules'
import { useTheme } from '@/features/settings/theme-context'
import { EventForm } from './event-form'
import { TimeGridView } from './time-grid-view'

export type CalendarMode = 'month' | '3week' | 'week'

interface CalendarViewProps {
  tasks?: Task[]
  events?: CalendarEvent[]
  anchorDate?: Date
  mode?: CalendarMode
  onModeChange?: (mode: CalendarMode) => void
  headerRight?: React.ReactNode
  onRefresh?: () => void
  isRefreshing?: boolean
  onSyncRange?: (timeMin: Date, timeMax: Date) => void
  onSelectTask?: (task: Task) => void
}

// Render 60 weeks: 8 back + 52 forward (~1 year forward)
const WEEKS_BEFORE = 8
const WEEKS_AFTER = 52
const TOTAL_WEEKS = WEEKS_BEFORE + WEEKS_AFTER

export function CalendarView({
  tasks = [],
  events = [],
  anchorDate,
  mode = 'month',
  onModeChange,
  headerRight,
  onRefresh,
  isRefreshing = false,
  onSyncRange,
  onSelectTask,
}: CalendarViewProps) {
  const [today, setToday] = useState(() => new Date())

  useEffect(() => {
    const interval = setInterval(() => {
      const now = new Date()
      setToday((prev) => {
        if (
          prev.getDate() !== now.getDate() ||
          prev.getMonth() !== now.getMonth() ||
          prev.getFullYear() !== now.getFullYear()
        ) {
          return now
        }
        return prev
      })
    }, 60000)
    return () => clearInterval(interval)
  }, [])
  const anchor = anchorDate ?? today
  const { theme } = useTheme()
  const isPaper = theme === 'emilias-paper'
  const { data: colorRules } = useEventColorRules()
  const { data: connectedCalendars } = useConnectedCalendars()
  const toggleVisibility = useToggleCalendarVisibility()
  const toggleGroupVisibility = useToggleCalendarGroupVisibility()

  const calColorMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const c of connectedCalendars ?? []) {
      if (c.calendar_id && c.color) {
        m.set(c.calendar_id, c.color)
      }
    }
    return m
  }, [connectedCalendars])
  const ungroupedPills = (connectedCalendars ?? []).filter(
    (c) => c.is_quick_toggle && !c.pill_group?.trim()
  )
  const pillGroups = getPillGroups(connectedCalendars ?? [])
  const hasPills = ungroupedPills.length > 0 || pillGroups.length > 0

  // Event form state
  const [formDate, setFormDate] = useState<Date | null>(null)
  const [editEvent, setEditEvent] = useState<CalendarEvent | null>(null)

  // Rows visible at once per mode
  const rowsPerPage = mode === 'week' ? 1 : mode === '3week' ? 3 : 5

  // Build ALL weeks — start far enough back that month boundaries are clean
  const allWeeks = useMemo(() => {
    const baseWeekStart = startOfWeek(addWeeks(anchor, -WEEKS_BEFORE), { weekStartsOn: 0 })
    return Array.from({ length: TOTAL_WEEKS }, (_, wi) =>
      Array.from({ length: 7 }, (_, di) => addDays(baseWeekStart, wi * 7 + di))
    )
  }, [anchor])

  // Flattened array of all days for day-by-day continuous scrolling
  const allDays = useMemo(() => allWeeks.flat(), [allWeeks])

  // ── Snap row indices ────────────────────────────────────────────────────
  // Snap to every week row in all modes to allow smooth, non-skipping scrolling
  const snapRows = useMemo(() => {
    const snap = new Set<number>()
    for (let wi = 0; wi < TOTAL_WEEKS; wi++) {
      snap.add(wi)
    }
    return snap
  }, [])

  // ── Scroll state ────────────────────────────────────────────────────────
  const scrollRef = useRef<HTMLDivElement>(null)
  // In 3-week mode the current week is centered on screen: the "home" scroll
  // position shows the week before, the current week, and the week after.
  const homeTopWeek = mode === '3week' ? WEEKS_BEFORE - 1 : WEEKS_BEFORE
  const [topDayIdx, setTopDayIdx] = useState(homeTopWeek * 7)
  const topDayIdxRef = useRef(homeTopWeek * 7)
  const [isTouchDevice, setIsTouchDevice] = useState(false)

  // Keep track of the synced date ranges to avoid redundant API/DB calls
  const syncedRangesRef = useRef<{ start: Date; end: Date }[]>([])

  useEffect(() => {
    setIsTouchDevice('ontouchstart' in window || navigator.maxTouchPoints > 0)
  }, [])

  // Initialize syncedRangesRef with the initial sync range on mount
  useEffect(() => {
    const start = new Date(today)
    start.setDate(today.getDate() - 7)
    const end = new Date(today)
    end.setDate(today.getDate() + 35)
    
    syncedRangesRef.current = [{ start, end }]
  }, [today])

  // Check if we need to sync when scrolling to a new day or week
  useEffect(() => {
    if (!onSyncRange) return

    const currentDay = allDays[topDayIdx]
    if (!currentDay) return
    
    // Check if the current day is covered by any synced range
    const isCovered = syncedRangesRef.current.some(
      (range) => currentDay >= range.start && currentDay <= range.end
    )

    if (!isCovered) {
      // Trigger sync for this day and an additional 3 weeks worth (21 days)
      const syncStart = new Date(currentDay)
      const syncEnd = new Date(currentDay)
      syncEnd.setDate(currentDay.getDate() + 21)

      // Add to synced ranges first to avoid duplicate requests during transit
      syncedRangesRef.current.push({ start: syncStart, end: syncEnd })
      
      onSyncRange(syncStart, syncEnd)
    }
  }, [topDayIdx, allDays, onSyncRange, today])

  const handleManualRefresh = () => {
    const currentDay = allDays[topDayIdx] ?? today
    
    const start = new Date(currentDay)
    start.setDate(currentDay.getDate() - 7)
    const end = new Date(currentDay)
    end.setDate(currentDay.getDate() + 35)
    
    syncedRangesRef.current = [{ start, end }]
    
    if (onSyncRange) {
      onSyncRange(start, end)
    } else if (onRefresh) {
      onRefresh()
    }
  }

  // Scroll to active week on mount / mode change / today change for 3week and month views
  useEffect(() => {
    if (mode === 'week') return
    const el = scrollRef.current
    if (!el) return
    
    // Set a layout-safe timer to calculate the dimensions once the grid is laid out
    const timer = setTimeout(() => {
      const rowH = el.scrollHeight / TOTAL_WEEKS
      const scrollWeek = Math.floor(topDayIdxRef.current / 7)
      
      el.scrollTop = scrollWeek * rowH
    }, 50)

    return () => clearTimeout(timer)
  }, [mode, today])

  const handleNavigate = (direction: -1 | 1) => {
    if (mode === 'week') {
      const target = Math.max(0, Math.min(allDays.length - 7, topDayIdx + direction * 7))
      setTopDayIdx(target)
      topDayIdxRef.current = target
    } else {
      const stepWeeks = mode === 'month' ? 4 : 3
      const currentWeek = Math.floor(topDayIdx / 7)
      const targetWeek = Math.max(0, Math.min(TOTAL_WEEKS - 1, currentWeek + direction * stepWeeks))
      const targetDay = targetWeek * 7
      if (scrollRef.current) {
        const rowH = scrollRef.current.scrollHeight / TOTAL_WEEKS
        scrollRef.current.scrollTo({ top: targetWeek * rowH, behavior: 'smooth' })
      }
      setTopDayIdx(targetDay)
      topDayIdxRef.current = targetDay
    }
  }

  const handleJumpToToday = () => {
    const targetWeek = mode === '3week' ? WEEKS_BEFORE - 1 : WEEKS_BEFORE
    const target = targetWeek * 7
    if (mode === 'week') {
      setTopDayIdx(target)
      topDayIdxRef.current = target
    } else {
      if (scrollRef.current) {
        const rowH = scrollRef.current.scrollHeight / TOTAL_WEEKS
        scrollRef.current.scrollTo({ top: targetWeek * rowH, behavior: 'smooth' })
      }
      setTopDayIdx(target)
      topDayIdxRef.current = target
    }
  }

  const handleScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const rowH = el.scrollHeight / TOTAL_WEEKS
    const topRow = Math.round(el.scrollTop / rowH)
    const newDayIdx = topRow * 7
    if (topDayIdxRef.current !== newDayIdx) {
      topDayIdxRef.current = newDayIdx
      setTopDayIdx(newDayIdx)
    }
  }, [setTopDayIdx])

  // Stable callbacks for memoized week/day cells — creating these inline would
  // defeat memoization and re-render all 420 day cells on every scroll tick.
  const handleEventClick = useCallback((ev: CalendarEvent) => setEditEvent(ev), [setEditEvent])
  const handleDayClick = useCallback((day: Date) => setFormDate(day), [setFormDate])
  const handleWeekChange = useCallback((wi: number) => {
    const targetDay = wi * 7
    setTopDayIdx(targetDay)
    topDayIdxRef.current = targetDay
  }, [setTopDayIdx])

  const monthLabel = useMemo(() => {
    if (mode === 'week') {
      const ws = allDays[topDayIdx] ?? today
      const we = allDays[topDayIdx + 6] ?? today
      return format(ws, 'MMM') === format(we, 'MMM')
        ? `${format(ws, 'MMM d')}\u2013${format(we, 'd, yyyy')}`
        : `${format(ws, 'MMM d')} \u2013 ${format(we, 'MMM d')}`
    } else if (mode === '3week') {
      const topWeek = Math.floor(topDayIdx / 7)
      const ws = allWeeks[topWeek]?.[0] ?? today
      const we = allWeeks[Math.min(topWeek + 2, TOTAL_WEEKS - 1)]?.[6] ?? today
      return `${format(ws, 'MMM d')} \u2013 ${format(we, 'MMM d')}`
    } else {
      const topWeek = Math.floor(topDayIdx / 7)
      const midRow = Math.min(topWeek + Math.floor(rowsPerPage / 2), TOTAL_WEEKS - 1)
      const labelDay = allWeeks[midRow]?.[3] ?? today
      return format(labelDay, 'MMMM yyyy')
    }
  }, [allWeeks, allDays, topDayIdx, mode, rowsPerPage, today])

  // ── Index tasks ──────────────────────────────────────────────────────────
  const tasksByDate = useMemo(() => {
    const map = new Map<string, Task[]>()
    for (const task of tasks) {
      if (!task.due_date || task.is_complete) continue
      if (!map.has(task.due_date)) map.set(task.due_date, [])
      map.get(task.due_date)!.push(task)
    }
    return map
  }, [tasks])

  // ── Index events — multi-day expansion using getEventDateBounds ─────────
  const { eventsByDate, eventBoundsMap } = useMemo(() => {
    const evMap = new Map<string, CalendarEvent[]>()
    const boundsMap = new Map<string, EventDateBounds>()
    const addEvToDate = (key: string, ev: CalendarEvent) => {
      if (!evMap.has(key)) evMap.set(key, [])
      if (!evMap.get(key)!.find(e => e.id === ev.id)) {
        evMap.get(key)!.push(ev)
      }
    }
    for (const ev of events) {
      const bounds = getEventDateBounds(ev)
      boundsMap.set(ev.id, bounds)
      for (const dateKey of bounds.dates) {
        addEvToDate(dateKey, ev)
      }
    }
    for (const [, evs] of evMap) {
      evs.sort((a, b) => {
        const boundsA = boundsMap.get(a.id)!
        const boundsB = boundsMap.get(b.id)!
        const isBannerA = a.all_day || boundsA.isMultiDay
        const isBannerB = b.all_day || boundsB.isMultiDay
        if (isBannerA && !isBannerB) return -1
        if (!isBannerA && isBannerB) return 1
        if (isBannerA && isBannerB) {
          const startDiff = boundsA.firstDay.localeCompare(boundsB.firstDay)
          if (startDiff !== 0) return startDiff
          const durA = boundsA.dates.length
          const durB = boundsB.dates.length
          if (durA !== durB) return durB - durA
        }
        return a.start_at.localeCompare(b.start_at)
      })
    }
    return { eventsByDate: evMap, eventBoundsMap: boundsMap }
  }, [events])

  const DAY_HEADERS = isPaper
    ? ['Sun.', 'Mon.', 'Tues.', 'Wed.', 'Thurs.', 'Fri.', 'Sat.']
    : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const todayDow = today.getDay() // 0 = Sun … 6 = Sat

  return (
    <>
    {(formDate || editEvent) && (
      <EventForm
        initialDate={formDate ?? undefined}
        event={editEvent ?? undefined}
        onClose={() => { setFormDate(null); setEditEvent(null) }}
      />
    )}
    <div className={`flex h-full flex-col select-none overflow-hidden ${isPaper ? 'paper-calendar font-paper' : ''}`}>

      {/* ── Header ── */}
      <div className="relative flex-shrink-0 flex items-center h-9 mb-2 z-50">
        {/* Left controls — navigation only */}
        <div className="flex items-center gap-1.5 relative z-10 mr-auto max-w-[48%] overflow-x-auto no-scrollbar py-0.5">
          <button
            onClick={() => handleNavigate(-1)}
            aria-label="Previous"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-brown-700/60 hover:bg-sand-100 hover:text-brown-800 active:bg-sand-200 transition-colors flex-shrink-0"
          >
            <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none">
              <path d="M10 12L6 8L10 4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            onClick={() => handleNavigate(1)}
            aria-label="Next"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-brown-700/60 hover:bg-sand-100 hover:text-brown-800 active:bg-sand-200 transition-colors flex-shrink-0"
          >
            <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none">
              <path d="M6 4L10 8L6 12" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {topDayIdx !== homeTopWeek * 7 && (
            <button
              onClick={handleJumpToToday}
              className="rounded-md bg-sand-100 hover:bg-sand-200 px-2 py-0.5 text-[11px] font-semibold text-brown-700 active:opacity-75 transition-colors flex-shrink-0"
            >
              Today
            </button>
          )}
        </div>

        {/* Month label — absolutely centered; tapping triggers a sync refresh */}
        <div className="absolute inset-x-0 flex items-center justify-center pointer-events-none">
          <button
            className="flex items-center gap-1.5 pointer-events-auto active:opacity-60 transition-opacity disabled:cursor-default"
            onClick={handleManualRefresh}
            disabled={(!onRefresh && !onSyncRange) || isRefreshing}
          >
            <span className={`${isPaper ? 'font-paper text-2xl uppercase tracking-wide' : 'font-body text-base font-semibold tracking-tight'} text-brown-800`}>
              {monthLabel}
            </span>
            {isRefreshing && (
              <svg
                className="h-3.5 w-3.5 animate-spin text-brown-700/40"
                viewBox="0 0 24 24"
                fill="none"
              >
                <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25" />
                <path fill="currentColor" className="opacity-75" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            )}
          </button>
        </div>

        {/* Right controls — view switcher + calendar filters + ⋯ */}
        <div className="ml-auto flex items-center gap-1.5 relative z-10 max-w-[62%] overflow-x-auto no-scrollbar py-0.5">
          {onModeChange && (
            <div className="flex items-center gap-0.5 rounded-full bg-sand-100 p-0.5 flex-shrink-0">
              {(['week', '3week', 'month'] as CalendarMode[]).map(m => (
                <button
                  key={m}
                  onClick={() => onModeChange(m)}
                  className={`rounded-full h-10 px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors ${
                    mode === m
                      ? 'bg-white text-brown-800 shadow-sm'
                      : 'text-brown-700/50 hover:text-brown-800 active:text-brown-800'
                  }`}
                >
                  {m === '3week' ? '3 Weeks' : m === 'week' ? 'Week' : 'Month'}
                </button>
              ))}
            </div>
          )}
          {hasPills && (
            <span className="w-px h-5 bg-sand-200 flex-shrink-0" aria-hidden="true" />
          )}
          {ungroupedPills.map(cal => (
            <QuickTogglePill
              key={cal.id}
              cal={cal}
              onToggle={(id, is_visible) => toggleVisibility.mutate({ id, is_visible })}
            />
          ))}
          {pillGroups.map(group => (
            <GroupTogglePill
              key={group.name.toLowerCase()}
              group={group}
              onToggle={(ids, is_visible) =>
                toggleGroupVisibility.mutate({ ids, is_visible })
              }
            />
          ))}
          {headerRight}
        </div>
      </div>

      {mode === 'week' ? (
        <div className="flex-1 min-h-0">
          <TimeGridView
            weeks={allWeeks}
            activeWeekIdx={Math.floor(topDayIdx / 7)}
            onWeekChange={handleWeekChange}
            events={events}
            onEventClick={handleEventClick}
            onCellClick={handleDayClick}
          />
        </div>
      ) : (
        <>
          {/* ── Day headers ── */}
          <div className="flex-shrink-0 grid grid-cols-7 border-b border-sand-100 pb-1.5 mb-0.5">
            {DAY_HEADERS.map((d, i) => (
              <div
                key={d}
                className={`text-center uppercase tracking-widest ${
                  isPaper
                    ? 'text-[0.9375rem] text-brown-800'
                    : `font-semibold ${
                        mode === 'month' ? 'text-[0.6875rem]' : mode === '3week' ? 'text-xs' : 'text-[0.8125rem]'
                      } ${
                        i === todayDow
                          ? 'text-terracotta-500'
                          : i === 0 || i === 6 ? 'text-brown-700/35' : 'text-brown-700/60'
                      }`
                }`}
              >
                {d}
              </div>
            ))}
          </div>

          {/* ── Color legend: which color belongs to which calendar ──
              US-holiday calendars are left out on purpose: their color
              indicators are hidden everywhere (see isUsHolidayCalendar). */}
          {(connectedCalendars ?? []).filter(c => c.is_visible && !isUsHolidayCalendar(c)).length > 0 && (
            <div className="flex-shrink-0 flex items-center gap-3 overflow-x-auto no-scrollbar px-1 pb-1 pt-0.5">
              {(connectedCalendars ?? [])
                .filter(c => c.is_visible && !isUsHolidayCalendar(c))
                .map(c => (
                  <span
                    key={c.id}
                    className="flex flex-shrink-0 items-center gap-1 text-[11px] font-medium text-brown-700/60 whitespace-nowrap"
                    title={`${c.calendar_name ?? c.calendar_id}${c.account_email ? ` — ${c.account_email}` : ''}`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-sm flex-shrink-0"
                      style={{ backgroundColor: c.color ?? '#C4714F' }}
                    />
                    {c.calendar_name ?? c.calendar_id}
                  </span>
                ))}
            </div>
          )}

          {/* ── Scroll container ── */}
          {/*
            Each "page" is rowsPerPage rows tall = 100% of the container.
            scroll-snap-type: y mandatory snaps to each page.
            Each row group is a snap point.
            We render all weeks up front — no lazy loading needed for 3 months.
          */}
          {/* ── Scroll container wrapper to fix Safari % height bug ── */}
          <div className="flex-1 min-h-0 relative">
            <div
              ref={scrollRef}
              className="absolute inset-0 overflow-y-scroll calendar-scroll-container"
              style={{
                scrollSnapType: isTouchDevice ? 'y proximity' : 'none',
                WebkitOverflowScrolling: 'touch',
                scrollbarWidth: 'none',
                overflowX: 'hidden',
                overflowAnchor: 'none',
                overscrollBehavior: 'contain',
              }}
              onScroll={handleScroll}
            >
              {/* Inner: total height = (TOTAL_WEEKS / rowsPerPage) pages */}
              <div
                style={{
                  height: `${(TOTAL_WEEKS / rowsPerPage) * 100}%`,
                  display: 'grid',
                  gridTemplateRows: `repeat(${TOTAL_WEEKS}, minmax(0, 1fr))`,
                }}
              >
                {allWeeks.map((week, wi) => (
                  <WeekRow
                    key={wi}
                    week={week}
                    today={today}
                    isSnapPoint={snapRows.has(wi)}
                    mode={mode}
                    eventsByDate={eventsByDate}
                    eventBoundsMap={eventBoundsMap}
                    tasksByDate={tasksByDate}
                    colorRules={colorRules}
                    calColorMap={calColorMap}
                    onEventClick={handleEventClick}
                    onDayClick={handleDayClick}
                    onSelectTask={onSelectTask}
                  />
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
    </>
  )
}

// ── Helpers ────────────────────────────────────────────────────────────────

// ── Memoized month/3-week grid ──────────────────────────────────────────────
// The grid renders 60 weeks / 420 day cells. Scroll position updates state on
// every scroll tick, so rows and cells are memoized: a scroll-driven re-render
// of CalendarView must not re-render rows whose inputs haven't changed.

const EMPTY_EVENTS: CalendarEvent[] = []
const EMPTY_TASKS: Task[] = []

type Pill = { type: 'event'; ev: CalendarEvent } | { type: 'task'; task: Task }

interface WeekRowProps {
  week: Date[]
  today: Date
  isSnapPoint: boolean
  mode: CalendarMode
  eventsByDate: Map<string, CalendarEvent[]>
  eventBoundsMap: Map<string, EventDateBounds>
  tasksByDate: Map<string, Task[]>
  colorRules: EventColorRule[] | undefined
  calColorMap: Map<string, string>
  onEventClick: (ev: CalendarEvent) => void
  onDayClick: (day: Date) => void
  onSelectTask?: (task: Task) => void
}

const WeekRow = memo(function WeekRow({
  week,
  today,
  isSnapPoint,
  mode,
  eventsByDate,
  eventBoundsMap,
  tasksByDate,
  colorRules,
  calColorMap,
  onEventClick,
  onDayClick,
  onSelectTask,
}: WeekRowProps) {
  const weekDateKeys = week.map(d => format(d, 'yyyy-MM-dd'))

  // Multi-day / all-day banners get dedicated slots spanning the week so
  // multi-day events line up across columns.
  const weekBanners: CalendarEvent[] = []
  const seenBannerIds = new Set<string>()
  for (const dk of weekDateKeys) {
    const evs = eventsByDate.get(dk) ?? EMPTY_EVENTS
    for (const ev of evs) {
      const bounds = eventBoundsMap.get(ev.id)
      if (!isAmbientCalendarEvent(ev) && (ev.all_day || bounds?.isMultiDay)) {
        if (!seenBannerIds.has(ev.id)) {
          seenBannerIds.add(ev.id)
          weekBanners.push(ev)
        }
      }
    }
  }
  weekBanners.sort((a, b) => {
    const boundsA = eventBoundsMap.get(a.id)!
    const boundsB = eventBoundsMap.get(b.id)!
    const startDiff = boundsA.firstDay.localeCompare(boundsB.firstDay)
    if (startDiff !== 0) return startDiff
    const durA = boundsA.dates.length
    const durB = boundsB.dates.length
    if (durA !== durB) return durB - durA
    return a.start_at.localeCompare(b.start_at)
  })

  const slotOccupancies: boolean[][] = []
  const bannerSlotMap = new Map<string, number>()
  for (const ev of weekBanners) {
    const bounds = eventBoundsMap.get(ev.id)!
    let foundSlot = -1
    for (let s = 0; s < slotOccupancies.length; s++) {
      let conflict = false
      for (let d = 0; d < 7; d++) {
        if (bounds.dates.includes(weekDateKeys[d]) && slotOccupancies[s][d]) {
          conflict = true
          break
        }
      }
      if (!conflict) {
        foundSlot = s
        break
      }
    }
    if (foundSlot === -1) {
      foundSlot = slotOccupancies.length
      slotOccupancies.push(Array(7).fill(false))
    }
    for (let d = 0; d < 7; d++) {
      if (bounds.dates.includes(weekDateKeys[d])) {
        slotOccupancies[foundSlot][d] = true
      }
    }
    bannerSlotMap.set(ev.id, foundSlot)
  }
  const totalBannerSlots = slotOccupancies.length

  return (
    <div
      className="grid grid-cols-7 border-b border-sand-100 last:border-0 min-h-0"
      style={isSnapPoint ? { scrollSnapAlign: 'start' } : undefined}
    >
      {week.map((day, dayIdx) => (
        <DayCell
          key={weekDateKeys[dayIdx]}
          day={day}
          today={today}
          dateKey={weekDateKeys[dayIdx]}
          dayIdx={dayIdx}
          mode={mode}
          isCurrentDay={isToday(day)}
          isWeekend={day.getDay() === 0 || day.getDay() === 6}
          dayEvents={eventsByDate.get(weekDateKeys[dayIdx]) ?? EMPTY_EVENTS}
          dayTasks={tasksByDate.get(weekDateKeys[dayIdx]) ?? EMPTY_TASKS}
          bannerSlotMap={bannerSlotMap}
          totalBannerSlots={totalBannerSlots}
          eventBoundsMap={eventBoundsMap}
          colorRules={colorRules}
          calColorMap={calColorMap}
          onEventClick={onEventClick}
          onDayClick={onDayClick}
          onSelectTask={onSelectTask}
        />
      ))}
    </div>
  )
})

interface DayCellProps {
  day: Date
  today: Date
  dateKey: string
  dayIdx: number
  mode: CalendarMode
  isCurrentDay: boolean
  isWeekend: boolean
  dayEvents: CalendarEvent[]
  dayTasks: Task[]
  bannerSlotMap: Map<string, number>
  totalBannerSlots: number
  eventBoundsMap: Map<string, EventDateBounds>
  colorRules: EventColorRule[] | undefined
  calColorMap: Map<string, string>
  onEventClick: (ev: CalendarEvent) => void
  onDayClick: (day: Date) => void
  onSelectTask?: (task: Task) => void
}

const DayCell = memo(function DayCell({
  day,
  today,
  dateKey: key,
  dayIdx,
  mode,
  isCurrentDay,
  isWeekend,
  dayEvents,
  dayTasks,
  bannerSlotMap,
  totalBannerSlots,
  eventBoundsMap,
  colorRules,
  calColorMap,
  onEventClick,
  onDayClick,
  onSelectTask,
}: DayCellProps) {
  const handleClick = useCallback(() => onDayClick(day), [onDayClick, day])
  const { theme } = useTheme()
  const isPaper = theme === 'emilias-paper'

  const dayBannerSlots: (CalendarEvent | null)[] = Array(totalBannerSlots).fill(null)
  for (const ev of dayEvents) {
    const bounds = eventBoundsMap.get(ev.id)
    if (!isAmbientCalendarEvent(ev) && (ev.all_day || bounds?.isMultiDay)) {
      const slot = bannerSlotMap.get(ev.id)
      if (slot !== undefined) {
        dayBannerSlots[slot] = ev
      }
    }
  }

  const singleDayEvents = dayEvents.filter(ev => {
    const bounds = eventBoundsMap.get(ev.id)
    return !isAmbientCalendarEvent(ev) && !ev.all_day && !bounds?.isMultiDay
  })
  const personalPills: Pill[] = [
    ...singleDayEvents.map(ev => ({ type: 'event' as const, ev })),
    ...dayTasks.map(task => ({ type: 'task' as const, task })),
  ]
  const ambientPills: { type: 'event'; ev: CalendarEvent }[] = dayEvents
    .filter(ev => isAmbientCalendarEvent(ev))
    .map(ev => ({ type: 'event' as const, ev }))

  const lastOccupiedSlot = dayBannerSlots.map(ev => ev !== null).lastIndexOf(true)
  const renderedBannerSlots = dayBannerSlots.slice(0, lastOccupiedSlot + 1)

  // ── Readability: past / next / duplicates ──────────────────────────────
  // `today` only changes when the calendar date changes, so this stays
  // memo-friendly while still dimming this morning's events on first load.
  const [expanded, setExpanded] = useState(false)
  const now = new Date()
  const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate())
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const isPastDay = dayStart.getTime() < todayStart.getTime()
  const eventEnd = (ev: CalendarEvent) => new Date(ev.end_at ?? ev.start_at).getTime()
  const eventStart = (ev: CalendarEvent) => new Date(ev.start_at).getTime()
  const isEventPast = (ev: CalendarEvent) =>
    isPastDay || (isCurrentDay && eventEnd(ev) <= now.getTime())
  // Next upcoming event today: the earliest one that hasn't ended yet.
  const nextEventId = isCurrentDay
    ? singleDayEvents
        .filter(ev => eventEnd(ev) > now.getTime())
        .sort((a, b) => eventStart(a) - eventStart(b))[0]?.id ?? null
    : null
  // Same-day duplicates: two events with the same normalized title on one
  // day (e.g. a birthday imported from two calendars) get a ⚠ flag.
  const normTitle = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const titleCounts = new Map<string, number>()
  for (const ev of dayEvents) {
    const k = normTitle(ev.title)
    titleCounts.set(k, (titleCounts.get(k) ?? 0) + 1)
  }
  const isDuplicate = (ev: CalendarEvent) => (titleCounts.get(normTitle(ev.title)) ?? 0) > 1

  // Overflow: cap the pills shown per cell so a busy day never hides
  // events silently — "+N more" expands the day in place.
  const maxVisible = mode === 'month' ? 3 : 4
  const allPills: Pill[] = [
    ...personalPills,
    ...ambientPills.map(p => ({ type: 'event' as const, ev: p.ev })),
  ]
  const hiddenCount = allPills.length - maxVisible
  const visiblePills = expanded || hiddenCount <= 0 ? allPills : allPills.slice(0, maxVisible)

  return (
    <div
      className={`relative flex flex-col border-r border-sand-100 last:border-r-0 overflow-hidden min-h-0 cursor-pointer
        ${isPaper ? 'bg-white' : isWeekend && !isCurrentDay ? 'bg-[#faf8f5]' : 'bg-white'}
        ${!isPaper && isCurrentDay ? 'bg-terracotta-500/[0.15]' : ''}
      `}
      onClick={handleClick}
    >
      <div className={`flex flex-col h-full ${mode === 'month' ? 'p-1.5 gap-px' : 'p-1.5 gap-0.5'}`}>
        <div className={`flex-shrink-0 mb-0.5 flex items-center gap-1.5 ${isPaper ? 'justify-end' : ''}`}>
          {isCurrentDay && !isPaper && mode !== 'month' && (
            <span className="text-[0.625rem] font-bold uppercase tracking-wider text-terracotta-500">
              Today
            </span>
          )}
          {isPaper ? (
            <span className={`inline-flex items-center justify-center leading-none text-brown-800 ${
              isCurrentDay ? 'rounded-full border-2 border-brown-800 h-7 w-7 text-base' : 'text-base'
            }`}>
              {format(day, 'd')}
            </span>
          ) : isCurrentDay ? (
            <span className={`inline-flex items-center justify-center rounded-full bg-terracotta-500 text-white font-bold leading-none shadow-md ring-4 ring-terracotta-500/15 ${
              mode === 'month' ? 'h-6 w-6 text-xs' : 'h-8 w-8 text-sm'
            }`}>
              {format(day, 'd')}
            </span>
          ) : (
            <span className={`
              inline-flex items-center justify-center rounded-full font-bold leading-none
              ${mode === 'month' ? 'h-[1.125rem] w-[1.125rem] text-[0.625rem]' : 'h-[1.375rem] w-[1.375rem] text-[0.75rem]'}
              ${isWeekend ? 'text-brown-700/30' : 'text-brown-700/60'}
            `}>
              {format(day, 'd')}
            </span>
          )}
        </div>
        <div className={`flex flex-col flex-1 min-h-0 ${mode === 'month' ? 'gap-px' : 'gap-0.5'}`}>
          {renderedBannerSlots.map((ev, slotIdx) => {
            if (!ev) {
              return <MemoBannerSpacer key={`spacer-${slotIdx}-${key}`} mode={mode} />
            }
            const bounds = eventBoundsMap.get(ev.id)!
            const isRealStart = key === bounds.firstDay
            const isRealEnd = key === bounds.lastDay
            const isRowStart = dayIdx === 0
            const showTitle = isRealStart || isRowStart
            return (
              <MemoEventPill
                key={`${ev.id}-${key}`}
                ev={ev}
                mode={mode}
                colorRules={colorRules}
                calColor={calColorMap.get(ev.source_calendar_id)}
                onSelect={onEventClick}
                isBanner={true}
                isStart={isRealStart}
                isEnd={isRealEnd}
                showTitle={showTitle}
                isPast={isEventPast(ev)}
                isDuplicate={isDuplicate(ev)}
              />
            )
          })}
          {visiblePills.map((pill) => pill.type === 'event'
            ? <MemoEventPill
                key={`${pill.ev.id}-${key}`}
                ev={pill.ev}
                mode={mode}
                colorRules={colorRules}
                calColor={calColorMap.get(pill.ev.source_calendar_id)}
                onSelect={onEventClick}
                isPast={isEventPast(pill.ev)}
                isNext={pill.ev.id === nextEventId}
                isDuplicate={isDuplicate(pill.ev)}
              />
            : <MemoTaskPill
                key={pill.task.id}
                task={pill.task}
                mode={mode}
                onSelect={onSelectTask}
              />
          )}
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={e => { e.stopPropagation(); setExpanded(!expanded) }}
              className="flex-shrink-0 self-start rounded px-1.5 py-0.5 text-[0.75rem] font-bold text-terracotta-600 hover:bg-terracotta-500/10 active:bg-terracotta-500/20 transition-colors"
            >
              {expanded ? 'Show less' : `+${hiddenCount} more`}
            </button>
          )}
        </div>
      </div>
    </div>
  )
})

// ── Helpers ────────────────────────────────────────────────────────────────

// Quick-toggle calendar filter pill (lives in the header's filter cluster)
function QuickTogglePill({
  cal,
  onToggle,
}: {
  cal: ConnectedCalendar
  onToggle: (id: string, is_visible: boolean) => void
}) {
  const color = cal.color ?? '#C4714F'
  const isVisible = cal.is_visible
  return (
    <button
      type="button"
      onClick={() => onToggle(cal.id, !isVisible)}
      title={`${cal.calendar_name ?? cal.calendar_id} (${isVisible ? 'Currently visible — click to hide' : 'Currently hidden — click to show'})`}
      className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-all flex-shrink-0 ${
        isVisible
          ? 'shadow-sm active:scale-95'
          : 'bg-white border border-sand-200 text-brown-700/50 hover:bg-cream-50 hover:text-brown-700 active:scale-95'
      }`}
      style={
        isVisible
          ? {
              backgroundColor: `${color}18`,
              border: `1px solid ${color}40`,
              color: darkenForReadability(color),
            }
          : undefined
      }
    >
      <span
        className={`h-2 w-2 rounded-full flex-shrink-0 transition-opacity ${isVisible ? 'opacity-100' : 'opacity-40'}`}
        style={{ backgroundColor: color }}
      />
      <span className="truncate max-w-[120px]">
        {cal.calendar_name ?? cal.calendar_id}
      </span>
    </button>
  )
}

// Pill for a user-defined calendar group: one pill toggles every member
// calendar on or off together.
function GroupTogglePill({
  group,
  onToggle,
}: {
  group: PillGroup
  onToggle: (ids: string[], is_visible: boolean) => void
}) {
  const color = group.calendars[0]?.color ?? '#C4714F'
  const isVisible = group.allVisible
  const ids = group.calendars.map((c) => c.id)
  return (
    <button
      type="button"
      onClick={() => onToggle(ids, !isVisible)}
      title={`${group.name} (${group.calendars.length} calendars — ${isVisible ? 'currently visible — click to hide' : 'currently hidden — click to show'})`}
      className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-all flex-shrink-0 ${
        isVisible
          ? 'shadow-sm active:scale-95'
          : 'bg-white border border-sand-200 text-brown-700/50 hover:bg-cream-50 hover:text-brown-700 active:scale-95'
      }`}
      style={
        isVisible
          ? {
              backgroundColor: `${color}18`,
              border: `1px solid ${color}40`,
              color: darkenForReadability(color),
            }
          : undefined
      }
    >
      <span
        className={`h-2 w-2 rounded-full flex-shrink-0 transition-opacity ${isVisible ? 'opacity-100' : 'opacity-40'}`}
        style={{ backgroundColor: color }}
      />
      <span className="truncate max-w-[120px]">
        {group.name}
      </span>
    </button>
  )
}

// Birthday (#contacts) and holiday (#holiday) calendars are "ambient" —
// they render compact and are pinned to the bottom of the day cell.
function isAmbientCalendarEvent(ev: CalendarEvent): boolean {
  return !!(
    ev.source_calendar_id?.includes('#holiday') ||
    ev.source_calendar_id?.includes('#contacts')
  )
}

function darkenForReadability(hex: string): string {
  if (!hex || hex.length < 7) return hex
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  if (luminance <= 0.45) return hex
  const dr = Math.round(r * 0.5)
  const dg = Math.round(g * 0.5)
  const db = Math.round(b * 0.5)
  return `#${dr.toString(16).padStart(2, '0')}${dg.toString(16).padStart(2, '0')}${db.toString(16).padStart(2, '0')}`
}

function formatTimeShort(dateStr: string): string {
  return format(parseISO(dateStr), 'h:mm a').replace(':00', '')
}

// Only "repair" titles that came in all-lowercase (e.g. "kayla poole birthday"
// -> "Kayla Poole Birthday"). Anything with intentional casing ("NY",
// "Gigi Swim") is left untouched.
const TITLECASE_KEEP_LOWER = new Set([
  'a', 'an', 'and', 'as', 'at', 'but', 'for', 'in', 'nor', 'of', 'on', 'or', 'so', 'the', 'to', 'up', 'yet',
])
function smartTitleCase(s: string): string {
  if (!s || s !== s.toLowerCase()) return s
  return s
    .split(/(\s+)/)
    .map((word, i) => {
      const w = word.toLowerCase()
      if (i !== 0 && TITLECASE_KEEP_LOWER.has(w)) return w
      return w.charAt(0).toUpperCase() + w.slice(1)
    })
    .join('')
}

// Titles that arrived ALL-CAPS ("ROME'S BIRTHDAY") get normalized to title
// case so all-day events don't shout. Short words (NY, US) are left alone.
function normalizeAllCaps(s: string): string {
  if (!s || s !== s.toUpperCase()) return s
  return s
    .split(/(\s+)/)
    .map(word => {
      const letters = word.replace(/[^A-Za-z]/g, '')
      if (letters.length <= 2) return word
      const lower = word.toLowerCase()
      return lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join('')
}

function EventPill({
  ev,
  mode = 'month',
  colorRules,
  calColor,
  onSelect,
  isBanner = false,
  isStart = true,
  isEnd = true,
  showTitle = true,
  isPast = false,
  isNext = false,
  isDuplicate = false,
}: {
  ev: CalendarEvent
  mode?: CalendarMode
  colorRules?: EventColorRule[]
  calColor?: string
  onSelect?: (ev: CalendarEvent) => void
  isBanner?: boolean
  isStart?: boolean
  isEnd?: boolean
  showTitle?: boolean
  isPast?: boolean
  isNext?: boolean
  isDuplicate?: boolean
}) {
  // US-holiday events render with no color at all — no bar, no tint,
  // just a quiet line of text. The holiday itself still shows.
  const isHoliday = isUsHolidayEvent(ev)
  // Color rule overrides take priority over connected calendar color, which takes priority over event color
  const ruleColor = isHoliday ? undefined : applyColorRules(ev.title, colorRules)
  const color = ruleColor ?? calColor ?? ev.color ?? '#5B7FB5'
  const textColor = isHoliday ? 'rgba(87, 83, 78, 0.65)' : darkenForReadability(color)
  const { theme } = useTheme()
  const isPaper = theme === 'emilias-paper'

  const timeStr = !ev.all_day ? formatTimeShort(ev.start_at) : null
  const showTime = !!timeStr && (!isBanner || isStart)
  // All-day banners from Google often arrive ALL-CAPS ("ROME'S BIRTHDAY");
  // render them in normal title case like every other event.
  const displayTitle = smartTitleCase(normalizeAllCaps(ev.title))
  const fullTitle = `${ev.title}${isDuplicate ? ' — this event appears twice today, check for a duplicate' : ''}${isPast ? ' — past' : ''}${isNext ? ' — up next' : ''}`

  const barWidth = mode === 'month' ? 'w-1' : mode === '3week' ? 'w-1.5' : 'w-2'
  const padding = mode === 'month' ? 'px-1 py-px' : mode === '3week' ? 'px-1.5 py-1' : 'px-2 py-1.5'
  const textSize = isPaper
    ? mode === 'month'
      ? 'text-[0.8125rem] leading-snug'
      : mode === '3week'
      ? 'text-[0.9375rem] leading-snug'
      : 'text-[1rem] leading-snug'
    : mode === 'month'
    ? 'text-[0.75rem] font-medium leading-snug'
    : mode === '3week'
    ? 'text-[0.9375rem] font-semibold leading-snug'
    : 'text-[0.9375rem] font-semibold leading-snug'
  // Past events dim; the next upcoming event gets a ring so it stands out.
  const stateClass = `${isPast ? 'opacity-55 saturate-[0.6]' : ''} ${isNext && !isPast ? 'ring-2 ring-inset ring-terracotta-500/70' : ''}`

  // Paper theme: highlighter wash instead of a pill. Multi-day banners
  // render as ONE connected strip across the days: the negative margins
  // stretch each day's segment to its cell edges (same mechanism as the
  // normal theme), the title appears once at the start, and continuation
  // days are a blank segment of the same strip — no per-day arrows.
  if (isPaper) {
    const highlight = isHoliday
      ? 'transparent'
      : `linear-gradient(transparent 10%, ${color}66 16%, ${color}66 84%, transparent 90%)`
    const negMarginLeft = isBanner && !isStart ? (mode === 'month' ? '-7px' : '-9px') : undefined
    const negMarginRight = isBanner && !isEnd ? (mode === 'month' ? '-7px' : '-9px') : undefined
    const compPaddingLeft = isBanner && !isStart && showTitle
      ? (mode === 'month' ? '11px' : mode === '3week' ? '15px' : '17px')
      : undefined
    return (
      <div
        className={`flex items-stretch overflow-hidden flex-shrink-0 cursor-pointer active:opacity-70 transition-opacity ${stateClass}`}
        style={{ background: highlight, marginLeft: negMarginLeft, marginRight: negMarginRight }}
        title={fullTitle}
        onClick={e => { e.stopPropagation(); onSelect?.(ev) }}
      >
        <div
          className={`flex items-center ${padding} min-w-0 flex-1`}
          style={compPaddingLeft ? { paddingLeft: compPaddingLeft } : undefined}
        >
          <span className={`line-clamp-2 break-words uppercase ${textSize}`} style={{ color: isHoliday ? 'rgba(87, 83, 78, 0.65)' : '#1E1E1E' }}>
            {showTitle ? (
              <>
                {isDuplicate && <span title="Appears twice today">⚠ </span>}
                {showTime && <span>{timeStr} </span>}
                {displayTitle}
              </>
            ) : (
              '\u00A0'
            )}
          </span>
        </div>
      </div>
    )
  }

  const negMarginLeft = isBanner && !isStart ? (mode === 'month' ? '-7px' : '-9px') : undefined
  const negMarginRight = isBanner && !isEnd ? (mode === 'month' ? '-7px' : '-9px') : undefined

  const compPaddingLeft = isBanner && !isStart && showTitle
    ? (mode === 'month' ? '11px' : mode === '3week' ? '15px' : '17px')
    : undefined

  const roundedClass = !isBanner
    ? 'rounded'
    : isStart && isEnd
    ? 'rounded'
    : isStart && !isEnd
    ? 'rounded-l rounded-r-none'
    : !isStart && isEnd
    ? 'rounded-r rounded-l-none'
    : 'rounded-none'

  return (
    <div
      className={`flex items-stretch overflow-hidden flex-shrink-0 cursor-pointer hover:brightness-95 active:brightness-90 transition-[filter] ${roundedClass} ${stateClass}`}
      style={{
        backgroundColor: isHoliday ? 'transparent' : isBanner ? `${color}40` : `${color}30`,
        marginLeft: negMarginLeft,
        marginRight: negMarginRight,
      }}
      title={fullTitle}
      onClick={e => { e.stopPropagation(); onSelect?.(ev) }}
    >
      {!isHoliday && (!isBanner || isStart) && (
        <div className={`${barWidth} flex-shrink-0 ${isStart ? 'rounded-l' : ''}`} style={{ backgroundColor: color }} />
      )}
      <div
        className={`flex items-center ${padding} min-w-0 flex-1`}
        style={compPaddingLeft ? { paddingLeft: compPaddingLeft } : undefined}
      >
        <span className={`${isBanner ? 'truncate' : 'line-clamp-2 break-words'} ${textSize}`} style={{ color: textColor }}>
          {showTitle ? (
            <>
              {isDuplicate && <span title="Appears twice today">⚠ </span>}
              {showTime && <span className="font-bold">{timeStr} </span>}
              {displayTitle}
            </>
          ) : (
            '\u00A0'
          )}
        </span>
      </div>
    </div>
  )
}

function BannerSpacer({ mode = 'month' }: { mode?: CalendarMode }) {
  const padding = mode === 'month' ? 'px-1 py-px' : mode === '3week' ? 'px-1.5 py-1' : 'px-2 py-1.5'
  const textSize = mode === 'month'
    ? 'text-[0.625rem] font-medium leading-snug'
    : mode === '3week'
    ? 'text-[0.84375rem] font-semibold leading-snug'
    : 'text-[0.9375rem] font-semibold leading-snug'

  return (
    <div className="flex items-stretch overflow-hidden flex-shrink-0 opacity-0 pointer-events-none">
      <div className={`flex items-center ${padding} min-w-0 flex-1`}>
        <span className={`truncate ${textSize}`}>{"\u00A0"}</span>
      </div>
    </div>
  )
}

function TaskPill({
  task,
  mode = 'month',
  onSelect,
}: {
  task: Task
  mode?: CalendarMode
  onSelect?: (task: Task) => void
}) {
  const color = task.assigned_member?.avatar_color ?? '#C4714F'
  const { theme } = useTheme()
  const isPaper = theme === 'emilias-paper'
  const barWidth = mode === 'month' ? 'w-1' : mode === '3week' ? 'w-1.5' : 'w-2'
  const padding = mode === 'month' ? 'px-1 py-px' : mode === '3week' ? 'px-1.5 py-1' : 'px-2 py-1.5'
  const checkSize = mode === 'month' ? 'text-[0.625rem]' : mode === '3week' ? 'text-[0.75rem]' : 'text-[0.875rem]'
  const textSize = isPaper
    ? mode === 'month'
      ? 'text-[0.8125rem] leading-snug'
      : 'text-[0.9375rem] leading-snug'
    : mode === 'month'
    ? 'text-[0.75rem] font-medium leading-snug'
    : mode === '3week'
    ? 'text-[0.9375rem] font-semibold leading-snug'
    : 'text-[0.9375rem] font-semibold leading-snug'

  if (isPaper) {
    return (
      <div
        onClick={onSelect ? e => { e.stopPropagation(); onSelect(task) } : undefined}
        className={`flex items-stretch overflow-hidden flex-shrink-0 ${onSelect ? 'cursor-pointer active:opacity-70 transition-opacity' : ''}`}
        title={task.title}
      >
        <div className={`flex items-center gap-1 ${padding} min-w-0`}>
          <span className={`${checkSize} flex-shrink-0`} style={{ color }}>✓</span>
          <span className={`line-clamp-2 break-words uppercase ${textSize}`} style={{ color: '#1E1E1E' }}>
            {task.title}
          </span>
        </div>
      </div>
    )
  }

  return (
    <div
      onClick={onSelect ? e => { e.stopPropagation(); onSelect(task) } : undefined}
      className={`flex items-stretch rounded overflow-hidden flex-shrink-0 ${
        onSelect ? 'cursor-pointer hover:brightness-95 active:brightness-90 transition-[filter]' : ''
      }`}
      style={{ backgroundColor: `${color}30` }}
      title={task.title}
    >
      <div className={`${barWidth} flex-shrink-0 rounded-l opacity-40`} style={{ backgroundColor: color }} />
      <div className={`flex items-center gap-1 ${padding} min-w-0`}>
        <span className={`${checkSize} flex-shrink-0`} style={{ color, opacity: 0.6 }}>✓</span>
        <span className={`line-clamp-2 break-words ${textSize}`} style={{ color }}>
          {task.title}
        </span>
      </div>
    </div>
  )
}

const MemoEventPill = memo(EventPill)
const MemoBannerSpacer = memo(BannerSpacer)
const MemoTaskPill = memo(TaskPill)
