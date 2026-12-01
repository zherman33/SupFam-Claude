import { useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useFamilyMember } from '@/features/auth/use-family-member'
import { format, parseISO, differenceInDays } from 'date-fns'

export interface CalendarEvent {
  id: string
  family_id: string
  source_calendar_id: string
  external_event_id: string | null
  title: string
  description: string | null
  location: string | null
  start_at: string
  end_at: string | null
  all_day: boolean
  color: string | null
  created_by: string
}

export interface ConnectedCalendar {
  id: string
  family_member_id: string
  provider: string
  calendar_id: string
  calendar_name: string | null
  color: string | null
  is_visible: boolean
  is_quick_toggle?: boolean
  /** User-defined pill group name — rows sharing one name share one home pill. */
  pill_group?: string | null
  is_default: boolean
  last_synced_at: string | null
  ics_url?: string | null
  account_email?: string | null
  /** Google account email, stored on the primary calendar row during sync */
  google_account_email?: string | null
  // joined
  owner?: { display_name: string; avatar_color: string | null }
}

/**
 * ICS / iCal subscriptions are synced one-way into the app — events on them
 * can't be created, edited, or deleted via the Google API, so they must not
 * be offered as save targets in the event form.
 */
export function isReadOnlyCalendar(cal: Pick<ConnectedCalendar, 'ics_url' | 'calendar_id'>): boolean {
  return !!cal.ics_url || cal.calendar_id.startsWith('ics_')
}

/**
 * The Google US-holidays calendar ("Holidays in United States",
 * en.usa#holiday@group.v.calendar.google.com). Its color indicators are
 * hidden by design — no legend dot, no color bar on its events — so the
 * calendar stays quiet. Matches by calendar ID (#holiday is Google's
 * holidays-calendar marker) or by name, so an ICS copy with a different
 * ID still matches.
 */
export function isUsHolidayCalendar(
  cal: Pick<ConnectedCalendar, 'calendar_id' | 'calendar_name'>,
): boolean {
  if (cal.calendar_id?.includes('#holiday')) return true
  return /holidays in (the )?united states/i.test(cal.calendar_name ?? '')
}

/** An event that lives on a US-holidays calendar (see isUsHolidayCalendar). */
export function isUsHolidayEvent(ev: Pick<CalendarEvent, 'source_calendar_id'>): boolean {
  return ev.source_calendar_id?.includes('#holiday') ?? false
}

export interface EventDateBounds {
  firstDay: string
  lastDay: string
  dates: string[]
  isMultiDay: boolean
}

export function getEventLocalDate(dateStr: string, allDay: boolean): string {
  if (allDay) {
    return dateStr.slice(0, 10)
  }
  return format(parseISO(dateStr), 'yyyy-MM-dd')
}

export function getEventDateBounds(ev: CalendarEvent): EventDateBounds {
  const firstDay = getEventLocalDate(ev.start_at, ev.all_day)
  if (!ev.end_at) {
    return { firstDay, lastDay: firstDay, dates: [firstDay], isMultiDay: false }
  }

  let lastDay = getEventLocalDate(ev.end_at, ev.all_day)
  const isExclusiveEnd =
    ev.all_day &&
    (ev.end_at.includes('T00:00:00') || ev.end_at.includes(' 00:00:00')) &&
    lastDay > firstDay

  if (isExclusiveEnd) {
    const d = new Date(lastDay + 'T00:00:00Z')
    d.setUTCDate(d.getUTCDate() - 1)
    lastDay = d.toISOString().slice(0, 10)
  }
  if (lastDay < firstDay) lastDay = firstDay

  const isMultiDay = lastDay !== firstDay
  const dates: string[] = []
  let cur = firstDay
  let iterations = 0
  const maxIterations = 366 // Prevent infinite loop in case of abnormal inputs

  while (cur <= lastDay && iterations < maxIterations) {
    iterations++
    dates.push(cur)
    const d = new Date(cur + 'T00:00:00Z')
    d.setUTCDate(d.getUTCDate() + 1)
    cur = d.toISOString().slice(0, 10)
  }

  return { firstDay, lastDay, dates, isMultiDay }
}

export interface UpcomingTrip {
  ev: CalendarEvent
  firstDay: string
  lastDay: string
  nights: number
  /** True when the trip is happening right now. */
  isNow: boolean
  /** Whose calendar the trip came from (Zac, Emilia…), when known. */
  ownerName?: string
  color?: string
}

/**
 * Every upcoming overnight trip on the family calendar, soonest first.
 * A trip is a multi-day event (getEventDateBounds already works out the
 * inclusive first/last day, including Google's exclusive all-day end
 * date) that spans at least a full 24 hours. The duration bar matters:
 * a short event that merely crosses midnight — Gigi Swim runs 11:30 PM
 * to midnight, so every Thursday swim touches two calendar days — is
 * not a trip, and neither is an overnight flight. Trips already in
 * progress count; finished ones don't.
 */
export function useUpcomingTrips(): UpcomingTrip[] {
  const { data: events } = useCalendarEvents()
  const { data: calendars } = useConnectedCalendars()

  return useMemo(() => {
    const todayKey = format(new Date(), 'yyyy-MM-dd')
    const calById = new Map((calendars ?? []).map((c) => [c.calendar_id, c]))
    const trips: UpcomingTrip[] = []
    for (const ev of events ?? []) {
      const bounds = getEventDateBounds(ev)
      if (!bounds.isMultiDay) continue
      // A trip has to last at least a full day — a 30-minute swim that
      // crosses midnight is multi-day by the calendar, but not a trip.
      const startMs = Date.parse(ev.start_at)
      const endMs = ev.end_at ? Date.parse(ev.end_at) : startMs
      if (endMs - startMs < 24 * 60 * 60 * 1000) continue
      if (bounds.lastDay < todayKey) continue
      const cal = ev.source_calendar_id ? calById.get(ev.source_calendar_id) : undefined
      trips.push({
        ev,
        firstDay: bounds.firstDay,
        lastDay: bounds.lastDay,
        nights: differenceInDays(parseISO(bounds.lastDay), parseISO(bounds.firstDay)),
        isNow: bounds.firstDay <= todayKey && bounds.lastDay >= todayKey,
        ownerName: cal?.owner?.display_name,
        color: cal?.color ?? ev.color ?? undefined,
      })
    }
    trips.sort((a, b) => a.firstDay.localeCompare(b.firstDay))
    return trips
  }, [events, calendars])
}

// ─── Calendar events for the visible window ───────────────────────────────
export function useCalendarEvents() {
  const { data: member } = useFamilyMember()
  const { data: connectedCalendars } = useConnectedCalendars()

  const query = useQuery({
    queryKey: ['calendar-events', member?.family_id],
    enabled: !!member?.family_id,
    staleTime: 1000 * 60 * 2,
    refetchInterval: 1000 * 60 * 5,
    queryFn: async () => {
      // Fetch events covering the entire grid range (-90 days to +400 days to cover scrolled weeks + 3-week sync buffers)
      const now = new Date()
      const from = new Date(now)
      from.setDate(now.getDate() - 90)  // 90 days back
      const to = new Date(now)
      to.setDate(now.getDate() + 400)   // 400 days forward

      const { data, error } = await supabase
        .from('calendar_events')
        .select('*')
        .eq('family_id', member!.family_id)
        .lte('start_at', to.toISOString())
        .or(`end_at.gte.${from.toISOString()},and(end_at.is.null,start_at.gte.${from.toISOString()})`)
        .order('start_at', { ascending: true })

      if (error) throw error
      return data as CalendarEvent[]
    },
  })

  const visibleCalendarIds = useMemo(() => {
    return new Set(
      (connectedCalendars ?? [])
        .filter((c) => c.is_visible)
        .map((c) => c.calendar_id)
    )
  }, [connectedCalendars])

  const knownCalendarIds = useMemo(() => {
    return new Set((connectedCalendars ?? []).map((c) => c.calendar_id))
  }, [connectedCalendars])

  const filteredData = useMemo(() => {
    if (!query.data) return undefined
    
    // Filter by visibility first
    const visibleEvents = query.data.filter((ev) => {
      if (!ev.source_calendar_id) return true
      if (!knownCalendarIds.has(ev.source_calendar_id)) return true
      return visibleCalendarIds.has(ev.source_calendar_id)
    })

    const seenExternalIds = new Set<string>()
    const seenOccurrenceKeys = new Set<string>()
    // Fuzzy dedup: the same real-world occurrence can arrive under two
    // different upstream IDs (e.g. an appointment created twice in Google
    // Calendar, or attendee copies on two family members' calendars). Events
    // with identical normalized title + start + end are the same occurrence —
    // keep the richest record so this can never render twice again.
    const fuzzyKeyToIndex = new Map<string, number>()
    const deduped: CalendarEvent[] = []

    const fuzzyKey = (ev: CalendarEvent) => {
      const title = ev.title.trim().toLowerCase()
      if (!title || title === '(no title)') return null
      return `${title}|${ev.start_at}|${ev.end_at ?? ''}|${ev.all_day ? '1' : '0'}`
    }
    const richness = (ev: CalendarEvent) =>
      (ev.description?.trim() ? 1 : 0) + (ev.location?.trim() ? 1 : 0)

    const pushDeduped = (ev: CalendarEvent) => {
      const key = fuzzyKey(ev)
      if (key) {
        const existingIdx = fuzzyKeyToIndex.get(key)
        if (existingIdx !== undefined) {
          // Same occurrence already kept — swap in the richer record.
          if (richness(ev) > richness(deduped[existingIdx])) {
            deduped[existingIdx] = ev
          }
          return
        }
        fuzzyKeyToIndex.set(key, deduped.length)
      }
      deduped.push(ev)
    }

    for (const ev of visibleEvents) {
      if (ev.external_event_id) {
        // Direct duplicate match
        if (seenExternalIds.has(ev.external_event_id)) {
          continue
        }
        seenExternalIds.add(ev.external_event_id)

        // Recurrence instance duplicate match (same base event ID on the same day)
        // Extract base ID (e.g., "eventId" from "eventId_20260706T120000Z")
        let baseId = ev.external_event_id
        const parts = ev.external_event_id.split('_')
        if (parts.length > 1) {
          const lastPart = parts[parts.length - 1]
          // If the last part matches a date or datetime recurrence pattern, strip it
          if (/^(\d{8}(T\d{6}Z?)?|\d{4}-\d{2}-\d{2})$/.test(lastPart)) {
            baseId = parts.slice(0, -1).join('_')
          }
        }
        const eventDate = getEventLocalDate(ev.start_at, ev.all_day)
        const occurrenceKey = `${baseId}_${eventDate}`

        if (seenOccurrenceKeys.has(occurrenceKey)) {
          continue
        }
        seenOccurrenceKeys.add(occurrenceKey)
      }
      pushDeduped(ev)
    }

    return deduped
  }, [query.data, knownCalendarIds, visibleCalendarIds])

  return {
    ...query,
    data: filteredData,
  }
}

// ─── Connected calendars for the whole family ─────────────────────────────
export function useConnectedCalendars() {
  const { data: member } = useFamilyMember()

  return useQuery({
    queryKey: ['connected-calendars', member?.family_id],
    enabled: !!member?.family_id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('connected_calendars')
        .select(`
          *,
          owner:family_members!connected_calendars_family_member_id_fkey(display_name, avatar_color)
        `)
        .in(
          'family_member_id',
          // get all member IDs in this family
          (await supabase
            .from('family_members')
            .select('id')
            .eq('family_id', member!.family_id)
            .then(({ data }) => data?.map((m) => m.id) ?? []))
        )
        .order('calendar_name', { ascending: true })

      if (error) throw error
      return data as unknown as ConnectedCalendar[]
    },
  })
}

// ─── Toggle a calendar's visibility ──────────────────────────────────────
export function useToggleCalendarVisibility() {
  const queryClient = useQueryClient()
  const { data: member } = useFamilyMember()

  return useMutation({
    mutationFn: async ({ id, is_visible }: { id: string; is_visible: boolean }) => {
      const { error } = await supabase
        .from('connected_calendars')
        .update({ is_visible })
        .eq('id', id)
      if (error) throw error
    },
    onMutate: async ({ id, is_visible }) => {
      await queryClient.cancelQueries({ queryKey: ['connected-calendars', member?.family_id] })
      const prev = queryClient.getQueryData<ConnectedCalendar[]>(['connected-calendars', member?.family_id])
      queryClient.setQueryData<ConnectedCalendar[]>(
        ['connected-calendars', member?.family_id],
        (old) => old?.map((c) => (c.id === id ? { ...c, is_visible } : c)) ?? []
      )
      return { prev }
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(['connected-calendars', member?.family_id], ctx.prev)
    },
    onSuccess: () => {
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['connected-calendars', member?.family_id] })
      }, 500)
    },
  })
}

// ─── Toggle a calendar's quick toggle status on the main screen ──────────
export function useToggleQuickToggle() {
  const queryClient = useQueryClient()
  const { data: member } = useFamilyMember()

  return useMutation({
    mutationFn: async ({ id, is_quick_toggle }: { id: string; is_quick_toggle: boolean }) => {
      const { error } = await supabase
        .from('connected_calendars')
        .update({ is_quick_toggle })
        .eq('id', id)
      if (error) throw error
    },
    onMutate: async ({ id, is_quick_toggle }) => {
      await queryClient.cancelQueries({ queryKey: ['connected-calendars', member?.family_id] })
      const prev = queryClient.getQueryData<ConnectedCalendar[]>(['connected-calendars', member?.family_id])
      queryClient.setQueryData<ConnectedCalendar[]>(
        ['connected-calendars', member?.family_id],
        (old) => old?.map((c) => (c.id === id ? { ...c, is_quick_toggle } : c)) ?? []
      )
      return { prev }
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(['connected-calendars', member?.family_id], ctx.prev)
    },
    onSuccess: () => {
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['connected-calendars', member?.family_id] })
      }, 500)
    },
  })
}

// ─── Toggle a whole pill group's visibility at once ─────────────────────
export function useToggleCalendarGroupVisibility() {
  const queryClient = useQueryClient()
  const { data: member } = useFamilyMember()

  return useMutation({
    mutationFn: async ({ ids, is_visible }: { ids: string[]; is_visible: boolean }) => {
      if (ids.length === 0) return
      const { error } = await supabase
        .from('connected_calendars')
        .update({ is_visible })
        .in('id', ids)
      if (error) throw error
    },
    onMutate: async ({ ids, is_visible }) => {
      await queryClient.cancelQueries({ queryKey: ['connected-calendars', member?.family_id] })
      const prev = queryClient.getQueryData<ConnectedCalendar[]>(['connected-calendars', member?.family_id])
      const idSet = new Set(ids)
      queryClient.setQueryData<ConnectedCalendar[]>(
        ['connected-calendars', member?.family_id],
        (old) => old?.map((c) => (idSet.has(c.id) ? { ...c, is_visible } : c)) ?? []
      )
      return { prev }
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(['connected-calendars', member?.family_id], ctx.prev)
    },
    onSuccess: () => {
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['connected-calendars', member?.family_id] })
      }, 500)
    },
  })
}

// ─── Assign a calendar to a pill group (null = ungrouped) ────────────────
export function useUpdateCalendarGroup() {
  const queryClient = useQueryClient()
  const { data: member } = useFamilyMember()

  return useMutation({
    mutationFn: async ({ id, pill_group }: { id: string; pill_group: string | null }) => {
      const { error } = await supabase
        .from('connected_calendars')
        .update({ pill_group })
        .eq('id', id)
      if (error) throw error
    },
    onMutate: async ({ id, pill_group }) => {
      await queryClient.cancelQueries({ queryKey: ['connected-calendars', member?.family_id] })
      const prev = queryClient.getQueryData<ConnectedCalendar[]>(['connected-calendars', member?.family_id])
      queryClient.setQueryData<ConnectedCalendar[]>(
        ['connected-calendars', member?.family_id],
        (old) => old?.map((c) => (c.id === id ? { ...c, pill_group } : c)) ?? []
      )
      return { prev }
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(['connected-calendars', member?.family_id], ctx.prev)
    },
    onSuccess: () => {
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['connected-calendars', member?.family_id] })
      }, 500)
    },
  })
}

/** A user-defined pill group: every row sharing one pill_group value. */
export interface PillGroup {
  /** Display name, taken from the first row seen (preserves casing). */
  name: string
  calendars: ConnectedCalendar[]
  /** True when at least one member is pinned to the home pill row. */
  isPinned: boolean
  /** True when every member is currently visible. */
  allVisible: boolean
}

/**
 * Collect pill groups from the connected calendars. A group only gets a
 * home-screen pill when at least one of its members is pinned
 * (is_quick_toggle); grouped calendars never render individual pills, so
 * one pill always toggles the whole group together.
 */
export function getPillGroups(calendars: ConnectedCalendar[]): PillGroup[] {
  const byKey = new Map<string, PillGroup>()
  for (const cal of calendars) {
    const raw = cal.pill_group?.trim()
    if (!raw) continue
    const key = raw.toLowerCase()
    let group = byKey.get(key)
    if (!group) {
      group = { name: raw, calendars: [], isPinned: false, allVisible: true }
      byKey.set(key, group)
    }
    group.calendars.push(cal)
    if (cal.is_quick_toggle) group.isPinned = true
    if (!cal.is_visible) group.allVisible = false
  }
  return [...byKey.values()].filter((g) => g.isPinned)
}

// ─── Trigger a calendar sync via Edge Function ────────────────────────────
export function useSyncCalendars() {
  const queryClient = useQueryClient()
  const { data: member } = useFamilyMember()

  return useMutation({
    mutationFn: async (variables: { timeMin?: string; timeMax?: string } | void) => {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await supabase.functions.invoke('sync-calendars', {
        body: { ...variables, family_id: member?.family_id },
        headers: session?.access_token
          ? { Authorization: `Bearer ${session.access_token}` }
          : {},
      })
      if (res.error) throw res.error
      return res.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['calendar-events', member?.family_id] })
      queryClient.invalidateQueries({ queryKey: ['connected-calendars', member?.family_id] })
    },
  })
}

// ─── Update a connected calendar's default color ──────────────────────────
export function useUpdateCalendarColor() {
  const queryClient = useQueryClient()
  const { data: member } = useFamilyMember()

  return useMutation({
    mutationFn: async ({ id, color, calendar_id }: { id: string; color: string; calendar_id?: string }) => {
      const { error: calError } = await supabase
        .from('connected_calendars')
        .update({ color })
        .eq('id', id)
      if (calError) throw calError

      if (member?.family_id && calendar_id) {
        const { error: evError } = await supabase
          .from('calendar_events')
          .update({ color })
          .eq('family_id', member.family_id)
          .eq('source_calendar_id', calendar_id)
        if (evError) throw evError
      }
    },
    onMutate: async ({ id, color, calendar_id }) => {
      await queryClient.cancelQueries({ queryKey: ['connected-calendars', member?.family_id] })
      await queryClient.cancelQueries({ queryKey: ['calendar-events', member?.family_id] })

      const prevCals = queryClient.getQueryData<ConnectedCalendar[]>(['connected-calendars', member?.family_id])
      const prevEvents = queryClient.getQueryData<CalendarEvent[]>(['calendar-events', member?.family_id])

      queryClient.setQueryData<ConnectedCalendar[]>(
        ['connected-calendars', member?.family_id],
        (old) => old?.map((c) => (c.id === id ? { ...c, color } : c)) ?? []
      )

      if (calendar_id) {
        queryClient.setQueryData<CalendarEvent[]>(
          ['calendar-events', member?.family_id],
          (old) => old?.map((ev) => (ev.source_calendar_id === calendar_id ? { ...ev, color } : ev)) ?? []
        )
      }

      return { prevCals, prevEvents }
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prevCals) queryClient.setQueryData(['connected-calendars', member?.family_id], ctx.prevCals)
      if (ctx?.prevEvents) queryClient.setQueryData(['calendar-events', member?.family_id], ctx.prevEvents)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['connected-calendars', member?.family_id] })
      queryClient.invalidateQueries({ queryKey: ['calendar-events', member?.family_id] })
    },
  })
}

// ─── Add a calendar via ICS/iCal URL ──────────────────────────────────────
export function useAddIcsCalendar() {
  const queryClient = useQueryClient()
  const { data: member } = useFamilyMember()

  return useMutation({
    mutationFn: async ({
      name,
      url,
      color,
      provider = 'outlook',
    }: {
      name: string
      url: string
      color: string
      provider?: 'outlook' | 'apple' | 'ical' | 'google'
    }) => {
      if (!member?.id) throw new Error('No family member profile found')
      
      const calendarId = `ics_${crypto.randomUUID()}`
      const { error } = await supabase.from('connected_calendars').insert({
        family_member_id: member.id,
        provider,
        calendar_id: calendarId,
        calendar_name: name,
        color,
        is_visible: true,
        ics_url: url,
      })
      if (error) throw error
      return calendarId
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['connected-calendars', member?.family_id] })
    },
  })
}

// ─── Delete/Disconnect a connected calendar ───────────────────────────────
export function useDeleteConnectedCalendar() {
  const queryClient = useQueryClient()
  const { data: member } = useFamilyMember()

  return useMutation({
    mutationFn: async ({ id, calendar_id }: { id: string; calendar_id: string }) => {
      if (!member?.family_id) throw new Error('No family found')

      // 1. Delete events associated with this calendar first
      const { error: evError } = await supabase
        .from('calendar_events')
        .delete()
        .eq('family_id', member.family_id)
        .eq('source_calendar_id', calendar_id)
      if (evError) throw evError

      // 2. Delete the calendar connection
      const { error: calError } = await supabase
        .from('connected_calendars')
        .delete()
        .eq('id', id)
      if (calError) throw calError
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['connected-calendars', member?.family_id] })
      queryClient.invalidateQueries({ queryKey: ['calendar-events', member?.family_id] })
    },
  })
}
