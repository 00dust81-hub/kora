-- ============================================================================
-- Kora AI — «اسأل سند» channel schema
-- Run this file ONCE in the Supabase SQL Editor (Dashboard → SQL Editor → New query).
-- شغّل هذا الملف مرة واحدة فقط في محرر SQL داخل لوحة Supabase.
--
-- Creates public.sanad_inbox: the real database inbox where signed-in users'
-- questions to Sanad are stored, and Sanad's answers are written back.
-- ينشئ جدول public.sanad_inbox: صندوق الأسئلة الحقيقي في قاعدة البيانات،
-- تُحفظ فيه أسئلة المستخدمين المسجّلين لسند، وتُكتب فيه إجابات سند.
-- ============================================================================

create table if not exists public.sanad_inbox (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users (id),
  email       text,
  question    text not null,
  answer      text,
  status      text not null default 'new',
  created_at  timestamptz not null default now(),
  answered_at timestamptz
);

comment on table public.sanad_inbox is
  'Ask-Sanad inbox — أسئلة المستخدمين لسند وإجاباته عليها';

-- Row Level Security: on. Users can only touch their own rows.
-- أمان الصفوف مفعّل: كل مستخدم يرى ويدرج صفوفه فقط.
alter table public.sanad_inbox enable row level security;

-- Insert policy: a signed-in user may insert only a row owned by himself.
-- سياسة الإدراج: المستخدم المسجّل يدرج صفًا باسمه فقط.
drop policy if exists "sanad_inbox_insert_own" on public.sanad_inbox;
create policy "sanad_inbox_insert_own"
  on public.sanad_inbox
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- Select policy: a signed-in user may read only his own rows.
-- سياسة القراءة: المستخدم المسجّل يقرأ صفوفه فقط.
drop policy if exists "sanad_inbox_select_own" on public.sanad_inbox;
create policy "sanad_inbox_select_own"
  on public.sanad_inbox
  for select
  to authenticated
  using (auth.uid() = user_id);

-- Note: the kora-proxy Edge Function reads/writes this table with the
-- service role key, which bypasses RLS by design (server-side only).
-- ملاحظة: دالة kora-proxy تقرأ وتكتب في هذا الجدول بمفتاح دور الخدمة
-- من جهة الخادم فقط، وهو يتجاوز RLS بالتصميم.
