// Release notes shown in the app (Settings → About → What's new).
//
// Written for non-technical readers: plain language, minimal detail.
// Ordered newest → oldest so the latest changes are on top.
// A fix or change is listed only once — the most recent instance.
//
// ONE VERSION PER DAY RULE:
// Exactly one version ships per calendar date. If several updates land
// on the same day, they all roll up under that day's single version.
// The panel groups entries by date, so even past multi-version days
// render as one release card.

export interface ReleaseNote {
  version: string
  date: string
  /** One-line summary shown on the collapsed release card. */
  headline: string
  /** Details revealed when the card is tapped open. Keep each one short. */
  notes: string[]
}

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: 'v1.3.4',
    date: 'Jan 1, 2027',
    headline: 'Staying signed in, fixed.',
    notes: [
      'The app was writing a usage note every minute, forever — over 111,000 of them piled up until the database slowed down enough that sign-in checks timed out and the kitchen display dropped to the login screen. Old notes are cleaned out, new ones are written every 15 minutes, and anything older than a month is removed automatically.',
    ],
  },
  {
    version: 'v1.3.3',
    date: 'Dec 30, 2026',
    headline: 'This week is always the top week.',
    notes: [
      'In the 3-week and month views, the current week now sits at the top instead of second — so what you see first is this week and what’s coming next, not last week.',
    ],
  },
  {
    version: 'v1.3.2',
    date: 'Nov 30, 2026',
    headline: 'Add a trip right from Trips.',
    notes: [
      'Trips has an Add trip button — give it a name, dates, and a place and it goes on the calendar as an all-day event, ready to show up in the list.',
      'Fixed the end date on all-day events: the last day was coming out one day short, because Google counts the end date as the day after the last day.',
    ],
  },
  {
    version: 'v1.3.1',
    date: 'Nov 30, 2026',
    headline: 'Trips only shows real trips now.',
    notes: [
      'Trips no longer lists short events that just happen to cross midnight — Gigi Swim runs 11:30 PM to midnight, so every Thursday swim was showing up as a “trip”. A trip now has to span at least a full day.',
    ],
  },
  {
    version: 'v1.3.0',
    date: 'Nov 29, 2026',
    headline: 'Trips at a glance, plus a calmer calendar.',
    notes: [
      'New: tap Trips in the calendar header to see every upcoming overnight trip — in date order, with dates, how many nights, and whose calendar it’s on. Trips are the multi-day events already on your calendar, for either or both of you.',
      'US holidays no longer show a color dot in the legend or a color bar on the calendar — the holiday names are still there, just quieter.',
      'In Settings → Calendars, every calendar now says whose it is (Zac, Emilia…) right next to its name, so two calendars both called “Personal” can finally be told apart. The ⋯ menu’s calendar list shows the owner too.',
      'The MJI group pill just says “MJI” now — no more “· 2 calendars”.',
      'Today no longer has a box around it. The whole column has a soft warm wash instead, with the “Today” label and the filled date circle, so it still reads from across the room.',
      'The floating Help button is gone — Help & support now lives only in the ⋯ menu, under More.',
    ],
  },
  {
    version: 'v1.2.9',
    date: 'Nov 12, 2026',
    headline: 'Calendar events are easier to read on the wall display.',
    notes: [
      'Event titles now wrap to two lines instead of cutting off mid-word, so you can actually read what each event is from across the room.',
      'Events that already happened are dimmed, and the next thing coming up is outlined, so today reads at a glance.',
      'Today’s column is highlighted and labelled “Today” — no more hunting for the orange circle.',
      'Events are bigger and bolder, with thicker color bars and stronger colors, and all-day events like birthdays no longer shout in ALL CAPS.',
      'If the same event shows up twice on one day, it gets a ⚠ flag so duplicates are easy to spot.',
      'Busy days show “+N more” instead of hiding events — tap it to expand the day.',
      'A color legend under the calendar shows which color belongs to which calendar, and group pills now say how many calendars they cover (for example, “MJI · 2 calendars”).',
      'Tasks in the bottom bar wrap to two lines with bigger tap targets, and the Help button is now a labelled pill that sits above the task bar instead of covering the calendar corner.',
    ],
  },
  {
    version: 'v1.2.8',
    date: 'Nov 2, 2026',
    headline: 'Deleting a recurring event now offers the whole series.',
    notes: [
      'When you delete an event that repeats, you can now choose “This one only” or “Whole series” — the whole-series choice removes every future occurrence for the whole family, not just the one day you tapped.',
    ],
  },
  {
    version: 'v1.2.7',
    date: 'Oct 29, 2026',
    headline: 'Calendars can now be grouped under one home pill.',
    notes: [
      'In Settings → Calendars, give calendars a pill group name — for example, put MJI and UT Incubator in a group called MJI — and they share one pill on the home screen that turns them all on or off together.',
      'Grouped calendars no longer show separate pills; the group pill replaces them.',
    ],
  },
  {
    version: 'v1.2.6',
    date: 'Oct 26, 2026',
    headline: 'Every calendar now says whose account it came from.',
    notes: [
      'In Settings → Calendars, each calendar now shows the account email it belongs to — and when two calendars share a name, it also shows the calendar ID so duplicates can be told apart.',
      'Calendar sync now stamps the account email on every calendar, not just the primary one, so the attribution stays correct.',
    ],
  },
  {
    version: 'v1.2.5',
    date: 'Oct 25, 2026',
    headline: 'The loading screen can no longer trap you.',
    notes: [
      'If the saved sign-in takes too long to read, the app now falls through to the sign-in screen after 8 seconds instead of sitting on "Loading…" forever.',
      'If the loading screen is still showing after 10 seconds, it now offers Reload and Sign in again buttons — and shows the app version, so a stuck screen can be identified at a glance.',
      'New theme in Settings → Appearance: Emilia\'s Paper — a handwritten paper calendar with ink, highlighter, and a hand-drawn grid, like the paper calendar on the kitchen counter.',
      'In Emilia\'s Paper, a multi-day event now shows as one connected highlighter strip across its days, instead of a separate block on each day.',
    ],
  },
  {
    version: 'v1.2.4',
    date: 'Oct 24, 2026',
    headline: 'The dashboard lists are back out in the open.',
    notes: [
      'The collapsed rows under the calendar are gone — tasks are back as the bar along the bottom, expanding into the sidebar, and dinner and groceries open as their own boards again.',
      'Fixed a hang where a bad saved sign-in could leave the app stuck on "Loading…" — it now falls through to the sign-in screen instead.',
    ],
  },
  {
    version: 'v1.2.3',
    date: 'Oct 11, 2026',
    headline: 'Vertical kiosk board, and a calmer main dashboard.',
    notes: [
      'Opening the app with ?view=kiosk on an upright display — like an ApoloSign rotated to portrait — now shows a vertical board: clock, today\u2019s agenda, tonight\u2019s dinner, groceries, and tasks in one flowing column, no scrolling needed.',
      'The board also asks the display to stay awake while it\u2019s showing, so an always-on screen doesn\u2019t dim mid-day.',
      'The main dashboard is now just the calendar: tasks, dinner, and groceries live as collapsed rows beneath it — each with a live summary, tap to expand in place.',
    ],
  },
  {
    version: 'v1.2.2',
    date: 'Oct 8, 2026',
    headline: 'New: a kitchen kiosk view, plus a free plan.',
    notes: [
      'Opening the app with ?view=kiosk now shows a big-type kitchen board — today\u2019s agenda, tonight\u2019s dinner, groceries, and tasks — made for an always-on display like the Echo Show.',
      'People Zac refers can now join free: they enter a referral code during signup — $0, no card required.',
      'New: sign in with an email code, not just Google — handy on screens like the Echo Show where Google sign-in shows warnings.',
    ],
  },
  {
    version: 'v1.2.1',
    date: 'Oct 6, 2026',
    headline: 'Calendar cleanup: no more double events.',
    notes: [
      'Events that showed up twice — like the same appointment appearing two times — now appear just once.',
      'Cancelled events clear out properly instead of hanging around on the calendar.',
      'Multi-day all-day events (like a trip) now stretch across the week as one banner in the 1-week view, matching the other views.',
      'Deleting an event removes it for the whole family, quietly — no more confusing “declined” emails.',
    ],
  },
  {
    version: 'v1.2.0',
    date: 'Oct 4, 2026',
    headline: 'Settings got a full spring-clean.',
    notes: [
      'Settings is now one tidy home: You, Family, Calendars, Appearance, This display, Dinner AI, Billing, About — plus a spot saved for Notifications.',
      'The two calendar managers are now one: show/hide, recolor, and home-screen shortcuts all live together under Calendars.',
      'Plain words everywhere: “Color rules” instead of “Keyword Rules”, “Show on home” instead of “Quick toggle”, and “This display” for the iPad-only settings.',
      'New under Family: see your members, manage the invite code, and edit your own profile name and avatar color under You.',
      '“What’s new” got a real door: Settings → About → What’s new — no more tapping the version number.',
      'The ⋯ menu is navigation only now: your boards up top, Help & support and Settings under More.',
      'The payment nudge now jumps straight to Settings → Billing.',
    ],
  },
  {
    version: 'v1.1.9',
    date: 'Oct 1, 2026',
    headline: 'Talk dinner through with the new dinner board.',
    notes: [
      'The dinner board got a big upgrade: tap any day and talk dinner through out loud — it opens with 3 ideas from your family’s own history.',
      '“Plan the week” talks through the whole week in one conversation and puts dinners on the board for you.',
      'Rate dinners with a thumbs up or down, and tell it how your family eats — recommendations get smarter over time.',
      'New Dinner AI setting: use Sup Fam’s cloud AI or point it at your own home AI server. Per device, your call.',
      'Adding an event is simpler: one date with start and end times by default — multi-day is a tap away when you need it.',
      'Opening an event now dims the whole screen properly.',
      'Deleting an event is reliable, with a clear message if something goes wrong.',
      'The calendar scrolls more smoothly, especially in the 3 Weeks and Month views.',
      'This What’s new screen got simpler too: one card per day — tap any release for details.',
      'The “today” marker got a fresh look: one clean spotlight on the current day in every calendar view.',
    ],
  },
  {
    version: 'v1.1.7',
    date: 'Sep 19, 2026',
    headline: 'Dinner board, support chat, and a smoother week view.',
    notes: [
      'New dinner board: plan the week’s meals, then send the grocery list to Shipt or Amazon Fresh.',
      'New in-app support chat.',
      'Swiping between weeks now follows your finger — quick flicks hop a week too.',
      'A “Today” badge marks the current day in every calendar view.',
      'A fresher calendar: calmer events, a tidier header, more room on tablets — and bigger view buttons.',
      'Simpler event editing — including moving an event to a different calendar.',
    ],
  },
  {
    version: 'v1.1.4',
    date: 'Sep 2, 2026',
    headline: 'Week view snaps into place.',
    notes: [
      'The 1-week view now runs Sunday to Saturday and snaps neatly into place.',
    ],
  },
  {
    version: 'v1.1.3',
    date: 'Sep 1, 2026',
    headline: 'A cleaner, smoother 1-week view.',
    notes: [
      'A cleaner, easier-to-scan 1-week layout.',
      'Smoother scrolling between weeks.',
    ],
  },
  {
    version: 'v1.1.1',
    date: 'Aug 31, 2026',
    headline: 'Bigger, easier-to-read events.',
    notes: [
      'Bigger, easier-to-read events in the 1-week view.',
    ],
  },
  {
    version: 'v1.0',
    date: 'August 2026',
    headline: 'Sup Fam is here.',
    notes: [
      'One shared calendar, task list, grocery list, and notes for the whole household.',
      'Google Calendar and Google Tasks sync, so everyone’s events and to-dos appear together.',
      'Invite the family with a simple code; sign in with Google.',
      'Events can color themselves automatically with keyword rules.',
      'Installs like an app on phones and tablets — and updates itself.',
    ],
  },
]
