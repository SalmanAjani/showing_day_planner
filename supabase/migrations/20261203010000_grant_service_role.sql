-- Grant table privileges to Supabase's trusted server-side `service_role`
-- while keeping direct `anon` / `authenticated` browser access denied by RLS.

grant select, insert, update, delete on table public.weather_cache to service_role;
grant select, insert, update, delete on table public.showings to service_role;
