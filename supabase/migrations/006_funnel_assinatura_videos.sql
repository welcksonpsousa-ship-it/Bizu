-- 07/12/2026 — correções dos 18 prompts: funil, assinatura e vídeos.
-- Aplicar no Supabase (esta migração NÃO foi aplicada: o trabalho aqui foi
-- só no código; o banco não foi tocado). Depois de aplicar, os endpoints
-- novos em supabase/functions/cx-api/index.ts passam a funcionar.

-- Lista de espera (prompt 2): nome + e-mail de quem quer ser avisado
-- quando as vendas abrirem. Um e-mail só entra uma vez.
create table if not exists public.cx_lista_espera (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  email text not null,
  curso_id text,
  criado_em timestamptz not null default now(),
  avisado_em timestamptz,
  unique (email)
);
alter table public.cx_lista_espera enable row level security;

-- Assinatura (prompt 7): plano e cancelamento solicitado pelo aluno em
-- "Minha conta → Assinatura". O cancelamento não apaga o acesso: registra
-- a solicitação e o acesso continua até o fim do período já pago.
alter table public.cx_acessos
  add column if not exists plano text,
  add column if not exists cancelamento_solicitado_em timestamptz,
  add column if not exists cancelamento_motivo text;

-- Vídeos (prompt 8): registro das trocas automáticas — qual aula, qual
-- vídeo falhou, qual entrou no lugar, e se a troca veio do aluno abrindo
-- a aula ou da verificação diária.
create table if not exists public.cx_videos_trocas (
  id uuid primary key default gen_random_uuid(),
  assunto_id uuid,
  video_falhou text not null,
  video_escolhido text,
  origem text not null default 'aluno' check (origem in ('aluno', 'verificacao_diaria')),
  criado_em timestamptz not null default now()
);
alter table public.cx_videos_trocas enable row level security;
create index if not exists cx_videos_trocas_assunto on public.cx_videos_trocas (assunto_id, criado_em desc);

-- Vídeos (prompt 8): estado da última verificação de cada vídeo.
-- Para marcar um vídeo como próprio do Bizu (e não "externo recomendado"),
-- o admin grava origem = 'proprio' na linha do vídeo.
alter table public.cx_videos
  add column if not exists status text not null default 'ok' check (status in ('ok', 'quebrado')),
  add column if not exists ultima_verificacao timestamptz;
