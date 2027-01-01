-- Heartbeat retention + interval-aware screen time (2027-01-01).
--
-- Why: app_heartbeat wrote one row/minute/device with no retention.
-- By 2027-01-01 product_events held 111,505 heartbeat rows (57 MB of a
-- 75 MB database), the recurring Disk IO warnings escalated, and Auth
-- could not reach Postgres for ~6 hours — the kitchen tablet's hourly
-- token refresh failed 365 times and it dropped to the login screen.
-- The client heartbeat is now every 15 minutes (tagged with
-- interval_minutes), rows older than 30 days are pruned daily, and
-- screen time sums the tagged interval instead of counting rows
-- (legacy untagged rows still count as 1 minute each).

create extension if not exists pg_cron;

-- Daily prune of heartbeat rows older than 30 days (08:17 UTC,
-- overnight US Eastern). Idempotent: replace any existing job.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'prune-app-heartbeats') then
    perform cron.unschedule('prune-app-heartbeats');
  end if;
end $$;

select cron.schedule(
  'prune-app-heartbeats',
  '17 8 * * *',
  $$delete from public.product_events
    where event = 'app_heartbeat'
      and occurred_at < now() - interval '30 days'$$
);

-- Screen time: sum each heartbeat's interval (15 for new rows,
-- 1 for legacy per-minute rows) instead of counting rows.
create or replace function public.ux_daily_screen_time(p_since timestamptz)
returns table (
  family_id uuid,
  day date,
  heartbeat_minutes bigint,
  active_hours bigint
)
language sql
security definer
set search_path = public
stable
as $$
  select
    e.family_id,
    (e.occurred_at at time zone 'America/New_York')::date as day,
    sum(coalesce(nullif(e.properties->>'interval_minutes', '')::bigint, 1))
      as heartbeat_minutes,
    count(distinct date_trunc('hour', e.occurred_at)) as active_hours
  from public.product_events e
  where public.is_staff()
    and e.event = 'app_heartbeat'
    and e.family_id is not null
    and e.occurred_at >= p_since
  group by 1, 2
$$;

grant execute on function public.ux_daily_screen_time(timestamptz) to authenticated;
