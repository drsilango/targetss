-- =====================================================================
-- TargetSS - Supabase schema
-- Run this whole file once in Supabase -> SQL Editor -> New query -> Run.
-- Then run seed.sql to load the starter content.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Profiles (one row per signed-up user; created automatically)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  full_name   text,
  phone       text,
  college     text,
  target_year int,
  is_admin    boolean not null default false,
  created_at  timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, phone)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'full_name', ''),
          coalesce(new.raw_user_meta_data->>'phone', ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin(uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = uid), false);
$$;

-- ---------------------------------------------------------------------
-- Plans and subscriptions
-- ---------------------------------------------------------------------
create table if not exists public.plans (
  id            text primary key,
  name          text not null,
  price_inr     int  not null,          -- whole rupees
  duration_days int  not null,
  features      text default '',
  active        boolean not null default true,
  sort          int not null default 0
);

create table if not exists public.subscriptions (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users(id) on delete cascade,
  plan_id              text references public.plans(id),
  starts_at            timestamptz not null default now(),
  ends_at              timestamptz not null,
  amount_inr           int default 0,
  razorpay_order_id    text,
  razorpay_payment_id  text unique,
  source               text not null default 'razorpay',   -- razorpay | admin
  created_at           timestamptz not null default now()
);
create index if not exists subscriptions_user_idx on public.subscriptions(user_id, ends_at desc);

create or replace function public.has_active_sub(uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.subscriptions
                 where user_id = uid and now() between starts_at and ends_at);
$$;

-- ---------------------------------------------------------------------
-- Content
-- ---------------------------------------------------------------------
create table if not exists public.topics (
  id      text primary key,
  name    text not null,
  section text not null default 'GI Surgery',
  sort    int not null default 0
);

create table if not exists public.questions (
  id          bigserial primary key,
  topic_id    text references public.topics(id) on update cascade,
  stem        text not null,
  option_1    text not null,
  option_2    text not null,
  option_3    text not null,
  option_4    text not null,
  answer      int  not null check (answer between 1 and 4),
  explanation text default '',
  image_url   text default '',
  difficulty  text default 'standard',      -- easy | standard | hard
  source      text default '',               -- e.g. "NEET SS 2024 recall", book reference
  is_free     boolean not null default false,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists questions_topic_idx on public.questions(topic_id) where active;

create table if not exists public.mocks (
  id              bigserial primary key,
  title           text not null,
  description     text default '',
  sections        int  not null default 3,
  minutes_per_section int not null default 50,
  marks_correct   numeric not null default 4,
  marks_wrong     numeric not null default -1,
  question_ids    bigint[] not null default '{}',
  is_free         boolean not null default false,
  published       boolean not null default false,
  created_at      timestamptz not null default now()
);

create table if not exists public.notes (
  id         bigserial primary key,
  topic_id   text references public.topics(id) on update cascade,
  title      text not null,
  body_html  text not null default '',
  is_free    boolean not null default false,
  published  boolean not null default true,
  sort       int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.library_items (
  id          bigserial primary key,
  topic_id    text references public.topics(id) on update cascade,
  kind        text not null default 'tool',   -- tool | podcast | video | link
  title       text not null,
  url         text not null,
  description text default '',
  is_free     boolean not null default false,
  sort        int not null default 0
);

-- ---------------------------------------------------------------------
-- Student activity
-- ---------------------------------------------------------------------
create table if not exists public.attempts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  mode       text not null,              -- practice | drill | mock
  ref        text default '',            -- topic id or mock id
  title      text default '',
  total      int  not null default 0,
  attempted  int  not null default 0,
  correct    int  not null default 0,
  score      numeric default 0,
  time_s     int  not null default 0,
  details    jsonb not null default '[]', -- [{q, topic, chosen, correct, t}]
  created_at timestamptz not null default now()
);
create index if not exists attempts_user_idx on public.attempts(user_id, created_at desc);

create table if not exists public.bookmarks (
  user_id     uuid not null references auth.users(id) on delete cascade,
  question_id bigint not null references public.questions(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, question_id)
);

-- Question counts per topic (visible to everyone, so locked counts can be shown)
create or replace function public.topic_counts()
returns table(topic_id text, total bigint, free bigint)
language sql stable security definer set search_path = public as $$
  select topic_id, count(*), count(*) filter (where is_free)
  from public.questions where active group by topic_id;
$$;

-- Mock catalogue without question ids (so locked mocks can be listed)
create or replace function public.mock_catalog()
returns table(id bigint, title text, description text, sections int,
              minutes_per_section int, n_questions int, is_free boolean)
language sql stable security definer set search_path = public as $$
  select id, title, description, sections, minutes_per_section,
         coalesce(array_length(question_ids,1),0), is_free
  from public.mocks where published order by id desc;
$$;

-- Notes catalogue without bodies (so locked notes can be listed)
create or replace function public.notes_catalog()
returns table(id bigint, topic_id text, title text, is_free boolean, sort int)
language sql stable security definer set search_path = public as $$
  select id, topic_id, title, is_free, sort from public.notes where published order by sort, id;
$$;

-- ---------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.plans         enable row level security;
alter table public.subscriptions enable row level security;
alter table public.topics        enable row level security;
alter table public.questions     enable row level security;
alter table public.mocks         enable row level security;
alter table public.notes         enable row level security;
alter table public.library_items enable row level security;
alter table public.attempts      enable row level security;
alter table public.bookmarks     enable row level security;

-- profiles: own row, admins see all. Students may edit only their contact fields.
drop policy if exists p_profiles_sel on public.profiles;
create policy p_profiles_sel on public.profiles for select
  using (id = auth.uid() or public.is_admin(auth.uid()));
drop policy if exists p_profiles_upd on public.profiles;
create policy p_profiles_upd on public.profiles for update
  using (id = auth.uid() or public.is_admin(auth.uid()));
revoke update on public.profiles from authenticated;
grant update (full_name, phone, college, target_year) on public.profiles to authenticated;

-- plans / topics: readable by all, written by admins
drop policy if exists p_plans_sel on public.plans;
create policy p_plans_sel on public.plans for select using (true);
drop policy if exists p_plans_adm on public.plans;
create policy p_plans_adm on public.plans for all
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

drop policy if exists p_topics_sel on public.topics;
create policy p_topics_sel on public.topics for select using (true);
drop policy if exists p_topics_adm on public.topics;
create policy p_topics_adm on public.topics for all
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- subscriptions: students read their own; only admins (or the payment function, which
-- uses the service role and bypasses RLS) can create them
drop policy if exists p_subs_sel on public.subscriptions;
create policy p_subs_sel on public.subscriptions for select
  using (user_id = auth.uid() or public.is_admin(auth.uid()));
drop policy if exists p_subs_adm on public.subscriptions;
create policy p_subs_adm on public.subscriptions for all
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- premium content: free items for everyone signed in; the rest needs an active plan
drop policy if exists p_q_sel on public.questions;
create policy p_q_sel on public.questions for select using (
  public.is_admin(auth.uid())
  or (active and auth.uid() is not null and (is_free or public.has_active_sub(auth.uid()))));
drop policy if exists p_q_adm on public.questions;
create policy p_q_adm on public.questions for all
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

drop policy if exists p_m_sel on public.mocks;
create policy p_m_sel on public.mocks for select using (
  public.is_admin(auth.uid())
  or (published and auth.uid() is not null and (is_free or public.has_active_sub(auth.uid()))));
drop policy if exists p_m_adm on public.mocks;
create policy p_m_adm on public.mocks for all
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

drop policy if exists p_n_sel on public.notes;
create policy p_n_sel on public.notes for select using (
  public.is_admin(auth.uid())
  or (published and auth.uid() is not null and (is_free or public.has_active_sub(auth.uid()))));
drop policy if exists p_n_adm on public.notes;
create policy p_n_adm on public.notes for all
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

drop policy if exists p_l_sel on public.library_items;
create policy p_l_sel on public.library_items for select using (
  public.is_admin(auth.uid())
  or (auth.uid() is not null and (is_free or public.has_active_sub(auth.uid()))));
drop policy if exists p_l_adm on public.library_items;
create policy p_l_adm on public.library_items for all
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Note: a free mock should contain free questions only (the admin mock builder warns you).

-- attempts / bookmarks: students own theirs; admins can read
drop policy if exists p_a_own on public.attempts;
create policy p_a_own on public.attempts for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists p_a_adm on public.attempts;
create policy p_a_adm on public.attempts for select using (public.is_admin(auth.uid()));

drop policy if exists p_b_own on public.bookmarks;
create policy p_b_own on public.bookmarks for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Table access for the API roles (row level security above still decides which rows)
grant usage on schema public to anon, authenticated;
grant select on public.topics, public.plans to anon, authenticated;
grant select, insert, update, delete on public.topics, public.plans, public.questions, public.mocks,
  public.notes, public.library_items, public.subscriptions, public.attempts, public.bookmarks to authenticated;
grant select on public.profiles to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke update on public.profiles from authenticated;
grant update (full_name, phone, college, target_year) on public.profiles to authenticated;

grant execute on function public.topic_counts() to anon, authenticated;
grant execute on function public.mock_catalog() to anon, authenticated;
grant execute on function public.notes_catalog() to anon, authenticated;
grant execute on function public.has_active_sub(uuid) to authenticated;
grant execute on function public.is_admin(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Make yourself admin AFTER you sign up once on the admin site:
--   update public.profiles set is_admin = true where email = 'you@example.com';
-- ---------------------------------------------------------------------
