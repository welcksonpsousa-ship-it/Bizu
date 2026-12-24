-- Pré-lançamento (vendas): pedidos, eventos do gateway, aceite dos Termos e registro de e-mails.
-- Só ACRESCENTA tabelas e uma função; não altera nada que já existe.
-- Toda leitura/escrita passa pela Edge Function (service role); RLS ligado e sem políticas = ninguém de fora lê.

create table if not exists public.cx_vendas_pedidos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  nome text not null,
  email text not null,
  cpf text not null,
  telefone text not null,
  plano text not null,                       -- 'prelancamento-anual'
  valor_centavos integer not null,           -- total cobrado
  parcelas integer not null default 1,
  metodo text not null check (metodo in ('pix','cartao','link')),
  status text not null default 'pendente' check (status in ('pendente','pago','recusado','expirado','reembolso_solicitado','reembolsado','contestado','cancelado')),
  gateway text not null check (gateway in ('asaas','link','simulado','manual')),
  gateway_cliente text,
  gateway_ref text,                          -- id da cobrança (ou do parcelamento) no gateway
  invoice_url text,
  pix_copia_cola text,
  pix_qr_base64 text,
  pix_expira_em timestamptz,
  teste boolean not null default false,      -- pedido criado no ambiente de teste
  aceite_termos_em timestamptz not null,
  aceite_versao text not null,
  ip text,
  user_agent text,
  acesso_inicio timestamptz,
  acesso_fim timestamptz,
  acesso_anterior jsonb,                     -- cópia do acesso que já existia (aluno beta), para devolver no reembolso
  protocolo text,                            -- protocolo de cancelamento/arrependimento
  reembolso_solicitado_em timestamptz,
  reembolsado_em timestamptz,
  liberacao_email_em timestamptz,
  criado_em timestamptz not null default now(),
  pago_em timestamptz,
  historico jsonb not null default '[]'::jsonb
);
create index if not exists cx_vendas_pedidos_user on public.cx_vendas_pedidos(user_id);
create index if not exists cx_vendas_pedidos_email on public.cx_vendas_pedidos(lower(email));
create index if not exists cx_vendas_pedidos_ref on public.cx_vendas_pedidos(gateway_ref);
alter table public.cx_vendas_pedidos enable row level security;

create table if not exists public.cx_vendas_eventos (
  id bigserial primary key,
  gateway text not null,
  evento_id text not null,
  tipo text not null,                        -- tipo original do gateway (ex.: PAYMENT_CONFIRMED)
  classe text,                               -- pago | recusado | expirado | reembolsado | contestado | outro
  pedido_id uuid,
  payload jsonb,
  recebido_em timestamptz not null default now(),
  resultado text,
  unique (gateway, evento_id)
);
alter table public.cx_vendas_eventos enable row level security;

create table if not exists public.cx_emails_log (
  id bigserial primary key,
  para text not null,
  assunto text not null,
  modelo text not null,
  pedido_id uuid,
  status text not null,                      -- enviado | sem_provedor | erro
  erro text,
  provedor_id text,
  criado_em timestamptz not null default now()
);
alter table public.cx_emails_log enable row level security;

-- Processa um evento de pagamento UMA vez (idempotente por gateway + evento_id), numa transação:
-- registra o evento, muda o pedido e libera/revoga o acesso. Devolve o que mudou, para a função
-- mandar e-mail só quando algo mudou de verdade (webhook repetido não duplica acesso nem e-mail).
create or replace function public.cx_venda_processar_evento(
  p_gateway text, p_evento_id text, p_tipo text, p_classe text, p_pedido uuid, p_payload jsonb,
  p_inicio timestamptz, p_fim timestamptz, p_plano_nome text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ev bigint; v_ped cx_vendas_pedidos%rowtype; v_ac cx_acessos%rowtype; v_res text := 'sem_mudanca';
  v_novo_pago boolean := false; v_revogado boolean := false; v_agora timestamptz := now();
begin
  insert into cx_vendas_eventos (gateway, evento_id, tipo, classe, pedido_id, payload)
  values (p_gateway, p_evento_id, p_tipo, p_classe, p_pedido, p_payload)
  on conflict (gateway, evento_id) do nothing returning id into v_ev;
  if v_ev is null then return jsonb_build_object('resultado', 'duplicado'); end if;

  select * into v_ped from cx_vendas_pedidos where id = p_pedido for update;
  if not found then
    update cx_vendas_eventos set resultado = 'pedido_desconhecido' where id = v_ev;
    return jsonb_build_object('resultado', 'pedido_desconhecido');
  end if;

  if p_classe = 'pago' then
    if v_ped.status in ('pendente', 'recusado', 'expirado') then
      select * into v_ac from cx_acessos where user_id = v_ped.user_id for update;
      if not found then
        insert into cx_acessos (user_id, papel, ativado_em, expira_em, situacao, trocar_senha, plano, cursos, historico)
        values (v_ped.user_id, 'aluno', p_inicio, p_fim, 'ativo', false, p_plano_nome, null,
                jsonb_build_array(jsonb_build_object('evento', 'compra', 'pedido', v_ped.id, 'em', v_agora, 'de', p_inicio, 'ate', p_fim)));
        update cx_vendas_pedidos set acesso_anterior = null where id = v_ped.id;
      else
        update cx_vendas_pedidos set acesso_anterior = to_jsonb(v_ac) where id = v_ped.id;
        update cx_acessos set
          ativado_em = case when v_ac.situacao = 'ativo' and (v_ac.expira_em is null or v_ac.expira_em > v_agora) then v_ac.ativado_em else p_inicio end,
          expira_em = case when v_ac.situacao = 'ativo' and (v_ac.expira_em is null or v_ac.expira_em > v_agora) then greatest(coalesce(v_ac.expira_em, p_fim), p_fim) else p_fim end,
          situacao = 'ativo', plano = p_plano_nome, cursos = null,
          observacao = case when v_ac.observacao = 'compra_cancelada' then null else v_ac.observacao end,
          cancelamento_solicitado_em = null, cancelamento_motivo = null,
          historico = coalesce(v_ac.historico, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('evento', 'compra', 'pedido', v_ped.id, 'em', v_agora, 'de', p_inicio, 'ate', p_fim))
        where user_id = v_ped.user_id;
      end if;
      update cx_vendas_pedidos set status = 'pago', pago_em = v_agora, acesso_inicio = p_inicio, acesso_fim = p_fim,
        historico = historico || jsonb_build_array(jsonb_build_object('evento', 'pago', 'tipo', p_tipo, 'em', v_agora))
      where id = v_ped.id;
      v_res := 'pago'; v_novo_pago := true;
    else
      v_res := 'ja_' || v_ped.status;
    end if;

  elsif p_classe in ('recusado', 'expirado') then
    if v_ped.status = 'pendente' then
      update cx_vendas_pedidos set status = p_classe,
        historico = historico || jsonb_build_array(jsonb_build_object('evento', p_classe, 'tipo', p_tipo, 'em', v_agora))
      where id = v_ped.id;
      v_res := p_classe;
    end if;

  elsif p_classe in ('reembolsado', 'contestado') then
    if v_ped.status in ('pago', 'reembolso_solicitado') then
      if v_ped.acesso_anterior is not null then
        -- aluno que já tinha acesso antes da compra: volta exatamente ao que era
        update cx_acessos set
          ativado_em = (v_ped.acesso_anterior->>'ativado_em')::timestamptz,
          expira_em = (v_ped.acesso_anterior->>'expira_em')::timestamptz,
          situacao = v_ped.acesso_anterior->>'situacao',
          plano = v_ped.acesso_anterior->>'plano',
          observacao = v_ped.acesso_anterior->>'observacao',
          historico = coalesce(historico, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('evento', p_classe, 'pedido', v_ped.id, 'em', v_agora, 'acao', 'acesso_anterior_restaurado'))
        where user_id = v_ped.user_id;
      else
        -- "cancelado" = suspenso + observação 'compra_cancelada' (a tabela só aceita ativo/suspenso/expirado)
        update cx_acessos set situacao = 'suspenso', observacao = 'compra_cancelada',
          historico = coalesce(historico, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('evento', p_classe, 'pedido', v_ped.id, 'em', v_agora, 'acao', 'acesso_cancelado'))
        where user_id = v_ped.user_id;
      end if;
      update cx_vendas_pedidos set status = p_classe, reembolsado_em = v_agora,
        historico = historico || jsonb_build_array(jsonb_build_object('evento', p_classe, 'tipo', p_tipo, 'em', v_agora))
      where id = v_ped.id;
      v_res := p_classe; v_revogado := true;
    else
      v_res := 'ja_' || v_ped.status;
    end if;
  end if;

  update cx_vendas_eventos set resultado = v_res where id = v_ev;
  return jsonb_build_object('resultado', v_res, 'pedido', v_ped.id, 'novo_pago', v_novo_pago, 'revogado', v_revogado);
end $$;
revoke all on function public.cx_venda_processar_evento(text, text, text, text, uuid, jsonb, timestamptz, timestamptz, text) from public, anon, authenticated;
