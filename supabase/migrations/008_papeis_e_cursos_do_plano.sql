-- 14/12/2026 — pacote de correções (P1-1).
-- Papel explícito: admin só para quem tiver linha aqui (antes era pela lista de e-mails no código).
create table if not exists public.cx_papeis (
  user_id uuid primary key references auth.users(id) on delete cascade,
  papel text not null check (papel in ('admin')),
  concedido_em timestamptz not null default now(),
  concedido_por text
);
alter table public.cx_papeis enable row level security;
revoke all on public.cx_papeis from anon, authenticated;
insert into public.cx_papeis (user_id, papel, concedido_por)
select id, 'admin', 'migração 008 (dono da plataforma)' from auth.users where lower(email) = 'welcksonpsousa@gmail.com'
on conflict (user_id) do nothing;

-- Cursos cobertos pelo plano do aluno. NULL = todos os cursos (contas de teste e planos completos).
alter table public.cx_acessos add column if not exists cursos text[];
