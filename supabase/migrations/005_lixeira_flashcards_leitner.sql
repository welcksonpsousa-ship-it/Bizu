-- Bizu do Concurseiro X — 005: Lixeira com restauração + Flashcards em caixas de Leitner.
-- Estrutura inspirada no Bizu Delta (apenas o mecanismo; nenhum conteúdo é copiado).
-- Idempotente: pode ser aplicada de novo sem duplicar nada.

-- =====================================================================
-- 1) LIXEIRA: todo registro apagado das tabelas de conteúdo vira uma cópia aqui.
--    O gatilho roda no banco, então vale para qualquer caminho de exclusão
--    (rotas /admin/*, importação que substitui material, exclusão em cascata, SQL manual).
-- =====================================================================
create table if not exists public.cx_lixeira (
  id            bigint generated always as identity primary key,
  tabela        text        not null,
  registro_id   text        not null,
  dados         jsonb       not null,
  apagado_em    timestamptz not null default now(),
  apagado_por   text        not null default current_user,
  restaurado_em timestamptz
);
create index if not exists cx_lixeira_pendentes_idx on public.cx_lixeira (apagado_em desc) where restaurado_em is null;
create index if not exists cx_lixeira_registro_idx on public.cx_lixeira (tabela, registro_id);
alter table public.cx_lixeira enable row level security;  -- sem políticas: só a API (service role) acessa
comment on table public.cx_lixeira is 'Cópia de todo conteúdo apagado. Restaurar com public.cx_restaurar(id) ou pelo Admin → Lixeira.';

create or replace function public.cx_lixeira_captura() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.cx_lixeira (tabela, registro_id, dados) values (tg_table_name, old.id::text, to_jsonb(old));
  return old;
end $$;
revoke all on function public.cx_lixeira_captura() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['cx_materiais','cx_questoes','cx_questoes_comentarios','cx_simulados_drive','cx_videos','cx_noticias','cx_redacao_temas'] loop
    execute format('drop trigger if exists cx_lixeira_%1$s on public.%1$I', t);
    execute format('create trigger cx_lixeira_%1$s before delete on public.%1$I for each row execute function public.cx_lixeira_captura()', t);
  end loop;
end $$;

-- Restaura um item da lixeira (lista fechada de tabelas). Falha com mensagem clara se o assunto/pai já não existir.
create or replace function public.cx_restaurar(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.cx_lixeira%rowtype; n int;
begin
  select * into r from public.cx_lixeira where id = p_id for update;
  if not found then raise exception 'Item não encontrado na lixeira'; end if;
  if r.restaurado_em is not null then raise exception 'Este item já foi restaurado'; end if;
  if r.tabela not in ('cx_materiais','cx_questoes','cx_questoes_comentarios','cx_simulados_drive','cx_videos','cx_noticias','cx_redacao_temas') then
    raise exception 'Tabela não restaurável: %', r.tabela;
  end if;
  begin
    execute format('insert into public.%1$I select * from jsonb_populate_record(null::public.%1$I, $1) on conflict do nothing', r.tabela) using r.dados;
    get diagnostics n = row_count;
  exception when foreign_key_violation then
    raise exception 'Não foi possível restaurar: o assunto ou item ao qual ele pertencia já não existe';
  end;
  if n = 0 then raise exception 'Já existe um registro com o mesmo identificador (ou duplicado); nada foi restaurado'; end if;
  update public.cx_lixeira set restaurado_em = now() where id = p_id;
  return jsonb_build_object('ok', true, 'tabela', r.tabela, 'registro_id', r.registro_id);
end $$;
revoke all on function public.cx_restaurar(bigint) from public, anon, authenticated;
grant execute on function public.cx_restaurar(bigint) to service_role;

-- =====================================================================
-- 2) FLASHCARDS — CAIXAS DE LEITNER (1 a 5; intervalos de 1, 3, 7, 14 e 30 dias).
--    Usa os flashcards que já existem em cx_materiais (tipo = 'flashcard'); não cria conteúdo.
--    Gravado pela API (/flash/marcar). Cada aluno só tem o próprio progresso.
-- =====================================================================
create table if not exists public.cx_flashcard_srs (
  user_id       uuid        not null,
  material_id   uuid        not null references public.cx_materiais(id) on delete cascade,
  caixa         smallint    not null default 1 check (caixa between 1 and 5),
  proxima       date        not null,
  lembrei       integer     not null default 0,
  nao_lembrei   integer     not null default 0,
  atualizado_em timestamptz not null default now(),
  primary key (user_id, material_id)
);
create index if not exists cx_flashcard_srs_vencimento_idx on public.cx_flashcard_srs (user_id, proxima);
alter table public.cx_flashcard_srs enable row level security;  -- sem políticas: só a API (service role) acessa
comment on table public.cx_flashcard_srs is 'Caixas de Leitner (1 a 5; intervalos de 1, 3, 7, 14 e 30 dias). Gravado pela API cx-api (/flash/marcar).';
