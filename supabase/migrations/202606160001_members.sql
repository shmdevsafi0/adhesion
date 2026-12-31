create table if not exists public.member_categories (
  code smallint primary key check (code between 0 and 5),
  name text not null,
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$')
);

insert into public.member_categories (code, name, color) values
  (0, 'Bara''im', '#E0B400'),
  (1, 'Ashbal wa Zaharat', '#1E5FAD'),
  (2, 'Kshafa wa Morshidat', '#006d00'),
  (3, 'Kshaf Mutaqaddim wa Morshida Mutaqaddima', '#C62828'),
  (4, 'Jouala ou Dalilate', '#fdd892'),
  (5, 'Al-Qada (encadrants/leaders)', '#b6b4af')
on conflict (code) do update set name = excluded.name, color = excluded.color;

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  last_name text not null check (char_length(trim(last_name)) between 1 and 120),
  first_name text not null check (char_length(trim(first_name)) between 1 and 120),
  birth_date date not null,
  category_code smallint not null references public.member_categories(code),
  status text not null check (status in ('ancien', 'nouveau')),
  gender text not null check (gender in ('garçon', 'fille')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists members_category_code_idx on public.members(category_code);
create index if not exists members_last_name_first_name_idx on public.members(last_name, first_name);
alter table public.member_categories enable row level security;
alter table public.members enable row level security;
