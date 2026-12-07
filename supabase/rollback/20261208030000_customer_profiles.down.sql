begin;

drop trigger if exists auth_user_sync_profile on auth.users;
drop trigger if exists user_addresses_set_updated_at on public.user_addresses;
drop trigger if exists user_profiles_set_updated_at on public.user_profiles;

drop table if exists public.user_addresses;
drop table if exists public.user_profiles;

drop function if exists private.sync_auth_user_profile();
drop function if exists private.set_updated_at();
drop function if exists private.is_staff();

commit;
