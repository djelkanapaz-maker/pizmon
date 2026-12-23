-- Activation links that don't expire.
-- Supabase Auth's own email tokens expire (≤ 24 h) and each new link cancels the previous one, so a couple
-- who opened the link a day or two later saw "the link expired". Our own token stays valid until it is used to
-- choose a password; then every open link of that user is closed (opening it again leads to the login page).
-- Only the admin-users edge function (service role) reads or writes this table.
create table public.activation_tokens (
  token_hash text primary key,                         -- sha256 (hex) of the token in the link; the token itself is never stored
  user_id uuid not null references auth.users (id) on delete cascade,
  company_id uuid references public.companies (id) on delete cascade,
  created_at timestamptz not null default now(),
  used_at timestamptz
);
create index activation_tokens_user_idx on public.activation_tokens (user_id);
alter table public.activation_tokens enable row level security;
revoke all on public.activation_tokens from anon, authenticated;
