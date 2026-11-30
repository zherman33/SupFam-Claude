import { useState, useEffect, useRef, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { queryClient } from '@/lib/query-client'
import { SettingsPanel, type SettingsGroup } from '@/features/settings/settings-panel'
import { openSettings, openSupportDialog } from '@/features/settings/settings-events'
import { useFamilyMember } from '@/features/auth/use-family-member'
import { CalendarView, type CalendarMode } from '@/features/calendar/calendar-view'
import { TaskBar } from '@/features/tasks/task-bar'
import { TaskSidebar } from '@/features/tasks/task-sidebar'
import { GroceryPanel } from '@/features/grocery/grocery-panel'
import { NotesPanel } from '@/features/notes/notes-panel'
import { DinnerBoard } from '@/features/meals/dinner-board'
import { useTasks, useSyncTasks, type Task } from '@/features/tasks/use-tasks'
import { TaskForm } from '@/features/tasks/task-form'
import { useCalendarEvents, useSyncCalendars, useConnectedCalendars, useToggleCalendarVisibility, useUpcomingTrips } from '@/features/calendar/use-calendar'
import { TripsView } from '@/features/calendar/trips-view'
import { SystemSettings } from '@/lib/system-settings'

type Drawer = 'grocery' | 'notes' | null

export function Dashboard() {
  const { data: member } = useFamilyMember()
  const { data: tasks } = useTasks()
  const { data: events, isFetching: isFetchingEvents } = useCalendarEvents()
  const { data: calendars } = useConnectedCalendars()
  const syncCalendars = useSyncCalendars()
  const syncTasks = useSyncTasks()
  const toggleVisibility = useToggleCalendarVisibility()

  const [sidebarExpanded, setSidebarExpanded] = useState(false)
  const [mode, setMode] = useState<CalendarMode>(() => {
    const saved = localStorage.getItem('family-planner-calendar-mode')
    return (saved === 'month' || saved === '3week' || saved === 'week') ? saved : '3week'
  })
  const [drawer, setDrawer] = useState<Drawer>(null)
  const [boardOpen, setBoardOpen] = useState(false)
  const [tripsOpen, setTripsOpen] = useState(false)
  const upcomingTrips = useUpcomingTrips()

  useEffect(() => {
    localStorage.setItem('family-planner-calendar-mode', mode)
  }, [mode])
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null)
  const [calPickerOpen, setCalPickerOpen] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [settingsGroup, setSettingsGroup] = useState<SettingsGroup | undefined>(undefined)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const familyName = member?.families?.name ?? 'Your Family'

  // Deep links into settings (e.g. the payment banner → Billing, or the
  // ⋯ menu's "Manage calendars" row → Calendars).
  useEffect(() => {
    const onOpenSettings = (e: Event) => {
      const group = (e as CustomEvent<{ group?: SettingsGroup }>).detail?.group
      setSettingsGroup(group)
      setAdvancedOpen(true)
      setMenuOpen(false)
    }
    window.addEventListener('supfam:open-settings', onOpenSettings)
    return () => window.removeEventListener('supfam:open-settings', onOpenSettings)
  }, [])

  // Filter events to only include those from visible calendars.
  // Memoized: CalendarView's memoized week/day cells rely on a stable array
  // identity — re-filtering every render would defeat that memoization.
  const visibleEvents = useMemo(() => events?.filter(ev => {
    if (!calendars) return true
    if (!ev.source_calendar_id) return true
    const cal = calendars.find(c =>
      c.calendar_id === ev.source_calendar_id &&
      (!ev.created_by || c.family_member_id === ev.created_by)
    )
    return cal ? cal.is_visible : true
  }), [events, calendars])

  // Apply device/ambient display settings on mount and when returning to focus
  useEffect(() => {
    async function applySavedSettings() {
      const state = await SystemSettings.getSettingsState()
      await SystemSettings.setImmersiveMode(state.immersiveMode)
      await SystemSettings.setKeepScreenOn(state.keepScreenOn)
      await SystemSettings.setBrightness(state.brightness)
    }

    applySavedSettings()

    const handleVisibilitySettings = () => {
      if (document.visibilityState === 'visible') {
        applySavedSettings()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilitySettings)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilitySettings)
    }
  }, [])

  // Auto-sync on mount, whenever the app comes back into view, and periodically every 30s while visible
  // (ensures voice-added events/tasks from Google Assistant on the Apollo display appear automatically)
  useEffect(() => {
    if (!member?.id) return
    syncCalendars.mutate(undefined)
    syncTasks.mutate(undefined)

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncCalendars.mutate(undefined)
        syncTasks.mutate(undefined)
        queryClient.invalidateQueries()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)

    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncCalendars.mutate()
        syncTasks.mutate()
      }
    }, 15 * 60 * 1000) // 15 minutes

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      clearInterval(intervalId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member?.id])

  // Close the ⋯ menu on resize/orientation change so the portaled
  // popup never ends up floating at a stale position
  useEffect(() => {
    if (!menuOpen) return
    const close = () => setMenuOpen(false)
    window.addEventListener('resize', close)
    window.addEventListener('orientationchange', close)
    return () => {
      window.removeEventListener('resize', close)
      window.removeEventListener('orientationchange', close)
    }
  }, [menuOpen])

  // The ⋯ menu — rendered inside the calendar header via headerRight prop.
  // The Trips pill sits next to it: one tap to every upcoming trip.
  const dotsMenu = (
    <div className="flex flex-shrink-0 items-center gap-1.5">
      <button
        type="button"
        onClick={() => setTripsOpen(true)}
        aria-label="Upcoming trips"
        className="flex h-10 items-center gap-1.5 rounded-full bg-terracotta-500 px-3.5 text-[13px] font-semibold text-white shadow-sm transition-all hover:bg-terracotta-600 active:scale-95"
      >
        <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none">
          <rect x="2" y="5.5" width="12" height="8.5" rx="2" stroke="currentColor" strokeWidth="1.5"/>
          <path d="M6 5.5v-1a2 2 0 0 1 2-2h0a2 2 0 0 1 2 2v1" stroke="currentColor" strokeWidth="1.5"/>
          <path d="M2 9.5h12" stroke="currentColor" strokeWidth="1.5"/>
        </svg>
        Trips
        {upcomingTrips.length > 0 && (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white/25 px-1 text-[11px] font-bold">
            {upcomingTrips.length}
          </span>
        )}
      </button>
      <div className="relative" ref={menuRef}>
      <button
        onClick={() => {
          if (!menuOpen && menuRef.current) {
            // Anchor the portaled popup below the button (the header's
            // overflow-x-auto strip would clip an absolutely-positioned one)
            const r = menuRef.current.getBoundingClientRect()
            setMenuPos({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) })
          }
          setMenuOpen(v => !v)
          setCalPickerOpen(false)
        }}
        className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
          menuOpen ? 'bg-sand-200 text-brown-800' : 'text-brown-700/40 hover:bg-sand-100 hover:text-brown-700'
        }`}
        aria-label="Menu"
      >
        <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none">
          <circle cx="3" cy="8" r="1.2" fill="currentColor"/>
          <circle cx="8" cy="8" r="1.2" fill="currentColor"/>
          <circle cx="13" cy="8" r="1.2" fill="currentColor"/>
        </svg>
      </button>

      {menuOpen && menuPos && createPortal(
        <>
          {/* Backdrop */}
          <div className="fixed inset-0 z-[55]" onClick={() => setMenuOpen(false)} />

          {/* Portaled to document.body so the header's overflow-x-auto strip
              can't clip it; anchored below the ⋯ button */}
          <div
            className="fixed z-[60] w-64 rounded-xl border border-sand-200 bg-white shadow-xl"
            style={{ top: menuPos.top, right: menuPos.right }}
          >

            {/* Sync indicator */}
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-sand-100 bg-cream-50 rounded-t-xl">
              <span className="text-xs font-semibold text-brown-700/60 uppercase tracking-widest">
                {familyName}
              </span>
              {(syncCalendars.isPending || syncTasks.isPending) && (
                <span className="flex items-center gap-1 text-[11px] text-brown-700/40">
                  <svg className="h-3 w-3 animate-spin" viewBox="0 0 14 14" fill="none">
                    <path d="M12 7A5 5 0 1 1 7 2M12 2v4H8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                  Syncing…
                </span>
              )}
            </div>

            {/* Menu items — navigation only, with section labels */}
            <div className="py-1">
              <p className="px-4 pt-2 pb-1 text-[11px] font-bold uppercase tracking-widest text-brown-700/40">
                Your boards
              </p>

              {/* Calendars — simple show/hide checklist; full management lives in Settings */}
              <div className="relative">
                <button
                  onClick={() => setCalPickerOpen(v => !v)}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-brown-700 hover:bg-cream-50 transition-colors"
                  aria-expanded={calPickerOpen}
                >
                  <svg className="h-4 w-4 text-brown-700/50" viewBox="0 0 16 16" fill="none">
                    <rect x="1.5" y="2.5" width="13" height="12" rx="2" stroke="currentColor" strokeWidth="1.5"/>
                    <path d="M5 1.5v2M11 1.5v2M1.5 7h13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                  </svg>
                  Calendars
                  <svg className={`ml-auto h-3.5 w-3.5 text-brown-700/30 transition-transform ${calPickerOpen ? 'rotate-180' : ''}`} viewBox="0 0 14 14" fill="none">
                    <path d="M3 5l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </button>
                {calPickerOpen && (
                  <div className="border-t border-sand-100 py-1">
                    {(calendars ?? []).map(cal => (
                      <button
                        key={cal.id}
                        onClick={() =>
                          toggleVisibility.mutate({ id: cal.id, is_visible: !cal.is_visible })
                        }
                        className="flex w-full items-center gap-3 px-4 py-2 text-sm text-brown-700 hover:bg-cream-50 transition-colors"
                        title={cal.is_visible ? 'Hide from dashboard' : 'Show on dashboard'}
                      >
                        <span
                          className="h-3 w-3 rounded-full flex-shrink-0 ring-1 ring-black/10"
                          style={{ backgroundColor: cal.color ?? '#C4714F' }}
                        />
                        <span className="flex-1 truncate text-left">
                          {cal.calendar_name ?? cal.calendar_id}
                          {cal.owner?.display_name && (
                            <span className="text-brown-700/40"> · {cal.owner.display_name}</span>
                          )}
                        </span>
                        <span
                          className={`flex h-[18px] w-[18px] items-center justify-center rounded-md border flex-shrink-0 ${
                            cal.is_visible
                              ? 'bg-terracotta-500 border-terracotta-500 text-white'
                              : 'border-sand-300 bg-white text-transparent'
                          }`}
                        >
                          <svg className="h-3 w-3" viewBox="0 0 12 12" fill="none">
                            <path d="M2.5 6l2.33 2.33L9.5 3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </span>
                      </button>
                    ))}
                    <button
                      onClick={() => openSettings('calendars')}
                      className="flex w-full items-center gap-1.5 px-4 py-2 text-xs font-semibold text-terracotta-600 hover:bg-cream-50 transition-colors"
                    >
                      Manage calendars
                      <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none">
                        <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                    </button>
                  </div>
                )}
              </div>

              {/* Grocery */}
              <button
                onClick={() => { setDrawer(d => d === 'grocery' ? null : 'grocery'); setMenuOpen(false) }}
                className={`flex w-full items-center gap-3 px-4 py-2.5 text-sm transition-colors ${
                  drawer === 'grocery' ? 'bg-terracotta-50 text-terracotta-600' : 'text-brown-700 hover:bg-cream-50'
                }`}
              >
                <svg className="h-4 w-4 opacity-50" viewBox="0 0 16 16" fill="none">
                  <path d="M2 2h1.5l2 8h7l1.5-5.5H5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  <circle cx="7" cy="13" r="1" fill="currentColor"/>
                  <circle cx="11" cy="13" r="1" fill="currentColor"/>
                </svg>
                Grocery list
              </button>

              {/* Notes */}
              <button
                onClick={() => { setDrawer(d => d === 'notes' ? null : 'notes'); setMenuOpen(false) }}
                className={`flex w-full items-center gap-3 px-4 py-2.5 text-sm transition-colors ${
                  drawer === 'notes' ? 'bg-terracotta-50 text-terracotta-600' : 'text-brown-700 hover:bg-cream-50'
                }`}
              >
                <svg className="h-4 w-4 opacity-50" viewBox="0 0 16 16" fill="none">
                  <path d="M4 4h8M4 7h8M4 10h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                  <rect x="1.5" y="1.5" width="13" height="13" rx="2" stroke="currentColor" strokeWidth="1.5"/>
                </svg>
                Notes
              </button>

              {/* Dinner board */}
              <button
                onClick={() => { setBoardOpen(true); setMenuOpen(false) }}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-brown-700 hover:bg-cream-50 transition-colors"
              >
                <svg className="h-4 w-4 opacity-50" viewBox="0 0 16 16" fill="none">
                  <path d="M2 5h12M2 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2M2 5v6a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                  <path d="M6 1v2M10 1v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
                Dinner board
                <span className="ml-auto rounded-full bg-terracotta-100 px-2 py-0.5 text-[10px] font-bold text-terracotta-600">
                  Pro
                </span>
              </button>

              {/* Trips */}
              <button
                onClick={() => { setTripsOpen(true); setMenuOpen(false) }}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-brown-700 hover:bg-cream-50 transition-colors"
              >
                <svg className="h-4 w-4 opacity-50" viewBox="0 0 16 16" fill="none">
                  <rect x="2" y="5.5" width="12" height="8.5" rx="2" stroke="currentColor" strokeWidth="1.5"/>
                  <path d="M6 5.5v-1a2 2 0 0 1 2-2h0a2 2 0 0 1 2 2v1" stroke="currentColor" strokeWidth="1.5"/>
                  <path d="M2 9.5h12" stroke="currentColor" strokeWidth="1.5"/>
                </svg>
                Trips
                {upcomingTrips.length > 0 && (
                  <span className="ml-auto rounded-full bg-terracotta-100 px-2 py-0.5 text-[10px] font-bold text-terracotta-600">
                    {upcomingTrips.length}
                  </span>
                )}
              </button>

              <div className="h-px bg-sand-100 my-1" />
              <p className="px-4 pt-1 pb-1 text-[11px] font-bold uppercase tracking-widest text-brown-700/40">
                More
              </p>

              {/* Help & support */}
              <button
                onClick={() => { openSupportDialog(); setMenuOpen(false) }}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-brown-700 hover:bg-cream-50 transition-colors"
              >
                <svg className="h-4 w-4 opacity-50" viewBox="0 0 16 16" fill="none">
                  <path d="M14 8a5 5 0 0 1-5 5H2.5L4 11A5 5 0 1 1 14 8Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  <circle cx="6" cy="8" r="0.8" fill="currentColor"/>
                  <circle cx="8.5" cy="8" r="0.8" fill="currentColor"/>
                  <circle cx="11" cy="8" r="0.8" fill="currentColor"/>
                </svg>
                Help & support
              </button>

              {/* Settings — one home for everything */}
              <button
                onClick={() => openSettings()}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-brown-700 hover:bg-cream-50 transition-colors"
              >
                <svg className="h-4 w-4 opacity-50" viewBox="0 0 16 16" fill="none">
                  <circle cx="8" cy="8" r="2" stroke="currentColor" strokeWidth="1.5"/>
                  <path d="M8 2v1M8 13v1M2 8h1M13 8h1M3.5 3.5l.7.7M11.8 11.8l.7.7M3.5 12.5l.7-.7M11.8 4.2l.7-.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
                Settings
              </button>
            </div>
          </div>
        </>,
        document.body
      )}
      </div>
    </div>
  )

  return (
    <div className="fixed inset-0 flex flex-col bg-cream-100 overflow-hidden pt-safe">
      {/* Settings — one home for everything */}
      {advancedOpen && (
        <SettingsPanel
          key={settingsGroup ?? 'last'}
          onClose={() => setAdvancedOpen(false)}
          initialGroup={settingsGroup}
        />
      )}

      {/* ── Main: task sidebar + calendar + optional right drawer ── */}
      <div className={`flex flex-1 min-h-0 gap-3 p-3 ${sidebarExpanded ? 'pb-safe' : 'pb-0'}`}>
        {/* Task sidebar — shown only when expanded */}
        {sidebarExpanded && (
          <div className="w-72 flex-shrink-0 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-sand-200/60">
            <TaskSidebar events={visibleEvents} onCollapse={() => setSidebarExpanded(false)} onSelectTask={setEditingTask} />
          </div>
        )}

        <div className="flex-1 min-w-0 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-sand-200/60 p-4">
          <CalendarView
            tasks={tasks}
            events={visibleEvents}
            mode={mode}
            onModeChange={setMode}
            headerRight={dotsMenu}
            onRefresh={() => {
              syncCalendars.mutate(undefined)
              syncTasks.mutate(undefined)
              queryClient.invalidateQueries({ queryKey: ['calendar-events', member?.family_id] })
            }}
            onSyncRange={(timeMin, timeMax) => {
              syncCalendars.mutate({
                timeMin: timeMin.toISOString(),
                timeMax: timeMax.toISOString()
              })
            }}
            isRefreshing={syncCalendars.isPending || syncTasks.isPending || isFetchingEvents}
            onSelectTask={setEditingTask}
          />
        </div>

        {/* Side drawer */}
        {drawer && (
          <div className="w-72 flex-shrink-0 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-sand-200/60 flex flex-col">
            <div className="flex items-center justify-between px-4 pt-3.5 pb-3 border-b border-sand-100 flex-shrink-0">
              <div className="flex gap-px rounded-lg bg-cream-100 p-0.5">
                {(['grocery', 'notes'] as const).map(panel => (
                  <button
                    key={panel}
                    onClick={() => setDrawer(panel)}
                    className={`rounded-md px-3 py-1 text-xs font-semibold capitalize transition-colors ${
                      drawer === panel ? 'bg-white text-brown-800 shadow-sm' : 'text-brown-700/50 hover:text-brown-800'
                    }`}
                  >
                    {panel}
                  </button>
                ))}
              </div>
              <button
                onClick={() => setDrawer(null)}
                className="rounded-lg p-1.5 text-brown-700/30 hover:bg-cream-100 hover:text-brown-700 transition-colors"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 14 14" fill="none">
                  <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
              </button>
            </div>
            <div className="flex-1 overflow-hidden">
              {drawer === 'grocery' ? <GroceryPanel /> : <NotesPanel />}
            </div>
          </div>
        )}
      </div>

      {/* ── Task bar — only when sidebar is collapsed ── */}
      {!sidebarExpanded && (
        <div className="mx-3 mt-3 mb-safe flex-shrink-0 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-sand-200/60">
          <TaskBar onExpand={() => setSidebarExpanded(true)} onSelectTask={setEditingTask} />
        </div>
      )}

      {editingTask && (
        <TaskForm task={editingTask} onClose={() => setEditingTask(null)} />
      )}

      {boardOpen && <DinnerBoard onClose={() => setBoardOpen(false)} />}

      {tripsOpen && <TripsView onClose={() => setTripsOpen(false)} />}
    </div>
  )
}
