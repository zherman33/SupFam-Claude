import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { useUpcomingTrips } from './use-calendar'
import { EventForm } from './event-form'

function formatTripDay(day: string, showYear: boolean): string {
  return format(parseISO(day), showYear ? 'EEE, MMM d, yyyy' : 'EEE, MMM d')
}

/** "Fri, Dec 5 – Mon, Dec 8" — the year shows only when it's not this year. */
function formatTripRange(firstDay: string, lastDay: string): string {
  const thisYear = new Date().getFullYear()
  const startYear = parseISO(firstDay).getFullYear()
  const endYear = parseISO(lastDay).getFullYear()
  return `${formatTripDay(firstDay, startYear !== thisYear)} – ${formatTripDay(lastDay, endYear !== thisYear)}`
}

/** Full-screen Trips overlay, following the DinnerBoard pattern. */
export function TripsView({ onClose }: { onClose: () => void }) {
  const trips = useUpcomingTrips()
  const [showTripForm, setShowTripForm] = useState(false)

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-cream-100">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-sand-200 bg-cream-100 px-4 py-3 sm:flex-nowrap sm:px-6">
        <button
          onClick={onClose}
          aria-label="Close trips"
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl text-brown-700/60 hover:bg-sand-100 hover:text-brown-800"
        >
          <svg className="h-5 w-5" viewBox="0 0 20 20" fill="none">
            <path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl text-brown-800">Trips</h1>
          <p className="font-handwritten text-lg leading-tight text-terracotta-500">
            {trips.length === 0
              ? 'where we’re headed next.'
              : trips.length === 1
                ? 'one trip coming up.'
                : `${trips.length} trips coming up.`}
          </p>
        </div>
        <button
          onClick={() => setShowTripForm(true)}
          className="flex-shrink-0 rounded-full bg-terracotta-500 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-terracotta-600"
        >
          + Add trip
        </button>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-2xl space-y-3 px-4 py-6">
          {trips.length === 0 ? (
            <div className="rounded-2xl bg-white px-6 py-10 text-center shadow-sm ring-1 ring-sand-200/60">
              <p className="font-display text-xl text-brown-800">No trips coming up yet</p>
              <p className="mt-1 text-sm text-brown-700/60">
                Add an event that spans at least a full day and it&apos;ll show up here.
              </p>
              <button
                onClick={() => setShowTripForm(true)}
                className="mt-4 rounded-full bg-terracotta-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-terracotta-600"
              >
                + Add trip
              </button>
            </div>
          ) : (
            trips.map((trip) => (
              <div
                key={trip.ev.id}
                className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-sand-200/60"
              >
                <div className="flex items-start gap-3">
                  <span
                    className="mt-1.5 h-3 w-3 flex-shrink-0 rounded-full ring-1 ring-black/10"
                    style={{ backgroundColor: trip.color ?? '#C4714F' }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-display text-xl leading-snug text-brown-800">
                        {trip.ev.title}
                      </h2>
                      {trip.isNow && (
                        <span className="rounded-full bg-terracotta-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                          Happening now
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-sm font-semibold text-brown-700">
                      {formatTripRange(trip.firstDay, trip.lastDay)}
                      <span className="font-normal text-brown-700/60">
                        {' · '}
                        {trip.nights === 1 ? '1 night' : `${trip.nights} nights`}
                      </span>
                    </p>
                    {trip.ev.location && (
                      <p className="mt-0.5 flex items-center gap-1 text-sm text-brown-700/60">
                        <svg className="h-3.5 w-3.5 flex-shrink-0" viewBox="0 0 16 16" fill="none">
                          <path
                            d="M8 14s5-4.5 5-8a5 5 0 1 0-10 0c0 3.5 5 8 5 8Z"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <circle cx="8" cy="6" r="1.8" stroke="currentColor" strokeWidth="1.5" />
                        </svg>
                        <span className="truncate">{trip.ev.location}</span>
                      </p>
                    )}
                    {trip.ownerName && (
                      <p className="mt-0.5 text-xs text-brown-700/50">
                        On {trip.ownerName}&apos;s calendar
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Add-trip form — prefilled as an all-day, multi-day event */}
      {showTripForm && (
        <EventForm mode="trip" onClose={() => setShowTripForm(false)} />
      )}
    </div>
  )
}
