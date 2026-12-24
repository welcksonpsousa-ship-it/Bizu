// Bizu do Concurseiro X — PRÉ-LANÇAMENTO (vendas).
// Oferta, checkout (Asaas; plano B: link de pagamento), webhook idempotente, liberação de acesso,
// arrependimento/reembolso e e-mails transacionais. Tudo de negócio fica em VENDA, num só lugar.
//
// Segredos (Supabase → Edge Functions → Secrets; nunca no código nem no navegador):
//   ASAAS_API_KEY, ASAAS_AMBIENTE ('sandbox' | 'producao'), ASAAS_WEBHOOK_TOKEN,
//   LINK_PAGAMENTO (opcional, plano B), RESEND_API_KEY (e-mails).

// ============================ CONFIGURAÇÃO ÚNICA ============================
export const VENDA = {
  // false: comprador do pré-lançamento só acessa em 01/01/2027. true: libera na confirmação do pagamento.
  ACESSO_ANTECIPADO: false,
  // Janela do pré-lançamento (horário de Brasília, UTC−3, sem horário de verão).
  inicio: '2026-12-26T03:00:00Z',          // 26/12/2026 00:00
  fim: '2027-01-01T02:59:59Z',             // 31/12/2026 23:59:59
  // Acesso do plano: começa 01/01/2027 e dura 12 meses a partir do início [DECIDIR: do início ou da compra].
  acessoInicio: '2027-01-01T03:00:00Z',    // 01/01/2027 00:00
  acessoFim: '2028-01-01T02:59:59Z',       // 31/12/2027 23:59:59
  arrependimentoDias: 7,                   // art. 49 do CDC, contados da liberação do acesso
  plano: {
    id: 'prelancamento-anual',
    nome: 'Plano anual PM SP Soldado + GCM SP (pré-lançamento)',
    parcelas: 12,
    parcelaCentavos: 1999,                 // 12× R$ 19,99
    totalCentavos: 23988,                  // R$ 239,88
    pixCentavos: 23988,                    // [DECIDIR] desconto no Pix? hoje: mesmo valor
  },
  depois: { mensalCentavos: 2990, aPartirDe: '2027-01-01' }, // âncora: R$ 29,90/mês
  // Fornecedor (Decreto 7.962/2013). Enquanto faltar algo, o checkout REAL fica fechado.
  fornecedor: {
    nome: '',        // [DECIDIR] nome completo ou razão social
    documento: '',   // [DECIDIR] CPF ou CNPJ
    endereco: '',    // [DECIDIR] endereço físico
  },
  descritorFatura: 'BIZUCONCURSEIRO',      // conferir o limite de caracteres no painel do Asaas
  termosVersao: '2026-12-26',
  emails: {
    remetente: 'Bizu do Concurseiro X <nao-responda@bizudoconcurseirox.com.br>',
    respostas: 'suporte@bizudoconcurseirox.com.br',
    suporte: 'suporte@bizudoconcurseirox.com.br',
    financeiro: 'financeiro@bizudoconcurseirox.com.br',
    privacidade: 'privacidade@bizudoconcurseirox.com.br',
  },
  site: 'https://www.bizudoconcurseirox.com.br',
};
// ===========================================================================

const env = (k: string) => (Deno.env.get(k) ?? '').trim();
const reais = (c: number) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
const dataBR = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const so = (s: unknown) => String(s ?? '').replace(/\D/g, '');
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function arrependimentoAte(): string {
  const base = Date.parse(VENDA.ACESSO_ANTECIPADO ? new Date().toISOString() : VENDA.acessoInicio);
  // fim do 7º dia corrido após a liberação, no horário de Brasília (01/01 → 08/01 23:59:59)
  const d = new Date(base - 3 * 3600e3); d.setUTCHours(23, 59, 59, 0); d.setUTCDate(d.getUTCDate() + VENDA.arrependimentoDias);
  return new Date(d.getTime() + 3 * 3600e3).toISOString();
}
export function fornecedorCompleto() {
  const f = VENDA.fornecedor; return !!(f.nome && f.documento && f.endereco);
}
export function fase(agora: number): 'antes' | 'prelancamento' | 'depois' {
  if (agora < Date.parse(VENDA.inicio)) return 'antes';
  if (agora <= Date.parse(VENDA.fim)) return 'prelancamento';
  return 'depois';
}
export function periodoAcesso(agora: number) {
  const inicio = VENDA.ACESSO_ANTECIPADO ? new Date(agora).toISOString() : VENDA.acessoInicio;
  return { inicio, fim: VENDA.acessoFim };
}
export function cpfValido(c: string) {
  const d = so(c); if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (const t of [9, 10]) {
    let s = 0; for (let i = 0; i < t; i++) s += +d[i] * (t + 1 - i);
    const r = ((s * 10) % 11) % 10; if (r !== +d[t]) return false;
  }
  return true;
}
export function modoPagamento(teste: boolean): 'asaas' | 'link' | 'simulado' | 'indisponivel' {
  if (teste) return 'simulado';
  if (env('ASAAS_API_KEY')) return 'asaas';
  if (env('LINK_PAGAMENTO')) return 'link';
  return 'indisponivel';
}

// ---------------- Asaas ----------------
function asaasBase() { return env('ASAAS_AMBIENTE') === 'producao' ? 'https://api.asaas.com/v3' : 'https://api-sandbox.asaas.com/v3'; }
async function asaas(metodo: string, caminho: string, corpo?: unknown) {
  const r = await fetch(asaasBase() + caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', 'access_token': env('ASAAS_API_KEY'), 'user-agent': 'bizu-concurseiro-x' },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Asaas ' + r.status + ': ' + (j?.errors?.[0]?.description ?? JSON.stringify(j).slice(0, 200)));
  return j;
}
const hojeBR = (dias = 0) => new Date(Date.now() - 3 * 3600e3 + dias * 86400e3).toISOString().slice(0, 10);

// Classe do evento do Asaas → o que fazer com o pedido.
export function classeAsaas(ev: string): string {
  if (['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED'].includes(ev)) return 'pago';
  if (['PAYMENT_REFUNDED', 'PAYMENT_PARTIALLY_REFUNDED', 'PAYMENT_RECEIVED_IN_CASH_UNDONE'].includes(ev)) return 'reembolsado';
  if (['PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_CHARGEBACK_DISPUTE'].includes(ev)) return 'contestado';
  if (['PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', 'PAYMENT_REPROVED_BY_RISK_ANALYSIS'].includes(ev)) return 'recusado';
  if (['PAYMENT_OVERDUE', 'PAYMENT_DELETED'].includes(ev)) return 'expirado';
  return 'outro';
}

// ---------------- e-mails ----------------
async function enviarEmail(db: any, para: string, assunto: string, modelo: string, html: string, pedido: string | null) {
  const key = env('RESEND_API_KEY');
  if (!key) { await db.from('cx_emails_log').insert({ para, assunto, modelo, pedido_id: pedido, status: 'sem_provedor' }); return false; }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
      body: JSON.stringify({ from: VENDA.emails.remetente, to: [para], reply_to: VENDA.emails.respostas, subject: assunto, html }),
      signal: AbortSignal.timeout(15000),
    });
    const j = await r.json().catch(() => ({}));
    await db.from('cx_emails_log').insert({ para, assunto, modelo, pedido_id: pedido, status: r.ok ? 'enviado' : 'erro', erro: r.ok ? null : JSON.stringify(j).slice(0, 300), provedor_id: j?.id ?? null });
    return r.ok;
  } catch (e) {
    await db.from('cx_emails_log').insert({ para, assunto, modelo, pedido_id: pedido, status: 'erro', erro: String((e as Error).message).slice(0, 300) });
    return false;
  }
}
const molde = (titulo: string, corpo: string) => `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#1d2430">
<div style="max-width:560px;margin:0 auto;padding:24px 16px"><div style="background:#fff;border-radius:12px;padding:24px;line-height:1.55;font-size:15px">
<h1 style="font-size:20px;margin:0 0 12px">${esc(titulo)}</h1>${corpo}
<p style="font-size:13px;color:#667085;margin-top:24px">Dúvidas: <a href="mailto:${VENDA.emails.suporte}">${VENDA.emails.suporte}</a> · Cobrança e reembolso: <a href="mailto:${VENDA.emails.financeiro}">${VENDA.emails.financeiro}</a><br>
<a href="${VENDA.site}/termos.html">Termos de uso e privacidade</a></p></div>
<p style="font-size:12px;color:#98a2b3;text-align:center">Bizu do Concurseiro X · este e-mail é automático; para responder, escreva para ${VENDA.emails.suporte}</p></div></body></html>`;

function resumoCompra(p: any) {
  const parc = p.metodo === 'cartao' ? `${VENDA.plano.parcelas}× de ${reais(VENDA.plano.parcelaCentavos)} no cartão (total ${reais(p.valor_centavos)})` : `${reais(p.valor_centavos)} à vista no Pix`;
  return `<p><strong>Plano:</strong> ${esc(VENDA.plano.nome)}<br><strong>Valor:</strong> ${parc}<br><strong>Pedido:</strong> ${esc(String(p.id).slice(0, 8).toUpperCase())}</p>`;
}
export async function emailCompra(db: any, p: any) {
  const lib = VENDA.ACESSO_ANTECIPADO ? 'Seu acesso já está liberado.' : `Seu acesso será liberado em <strong>${dataBR(VENDA.acessoInicio)}</strong>, com o mesmo e-mail e senha do cadastro.`;
  const corpo = `<p>Olá, ${esc(String(p.nome).split(' ')[0])}! Recebemos o seu pagamento.</p>${resumoCompra(p)}<p>${lib} O acesso vale até <strong>${dataBR(VENDA.acessoFim)}</strong>.</p>
<p><strong>Direito de arrependimento:</strong> você pode desistir em até 7 dias corridos da liberação do acesso, ou seja, até <strong>${dataBR(arrependimentoAte())}</strong>, sem justificar. Escreva para <a href="mailto:${VENDA.emails.financeiro}">${VENDA.emails.financeiro}</a> ou use “Desistir da compra” em Minha conta. Devolvemos integralmente o valor pago.</p>
<p><a href="${VENDA.site}/" style="display:inline-block;background:#1f6feb;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px">Entrar no Bizu do Concurseiro X</a></p>`;
  return enviarEmail(db, p.email, 'Compra confirmada — Bizu do Concurseiro X', 'compra', molde('Compra confirmada', corpo), p.id);
}
export async function emailLiberacao(db: any, p: any) {
  const corpo = `<p>Olá, ${esc(String(p.nome).split(' ')[0])}! Seu acesso ao Bizu do Concurseiro X está liberado a partir de hoje.</p>
<p>Entre com o e-mail <strong>${esc(p.email)}</strong> e a senha que você criou na compra. Esqueceu? Use “Esqueci minha senha” na tela de entrada.</p>
<p>O acesso vale até <strong>${dataBR(p.acesso_fim ?? VENDA.acessoFim)}</strong>. Lembrete: o prazo para desistir com reembolso integral vai até <strong>${dataBR(arrependimentoAte())}</strong>.</p>
<p><a href="${VENDA.site}/" style="display:inline-block;background:#1f6feb;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px">Começar a estudar</a></p>`;
  return enviarEmail(db, p.email, 'Seu acesso está liberado — Bizu do Concurseiro X', 'liberacao', molde('Bem-vindo(a)! Seu acesso está liberado', corpo), p.id);
}
export async function emailReembolso(db: any, p: any) {
  const meio = p.metodo === 'pix' ? 'No Pix, a devolução é feita pelo mesmo meio, para a conta que pagou.' : 'No cartão, o estorno total é feito pela administradora e aparece na fatura conforme o fechamento do seu cartão.';
  const corpo = `<p>Olá, ${esc(String(p.nome).split(' ')[0])}. Confirmamos o cancelamento da sua compra.</p>${resumoCompra(p)}
<p><strong>Protocolo:</strong> ${esc(p.protocolo ?? '—')}<br>Valor devolvido: <strong>${reais(p.valor_centavos)}</strong>, integral, sem multa e sem desconto de taxas. ${meio}</p>
<p>O acesso à plataforma foi encerrado.</p>`;
  return enviarEmail(db, p.email, 'Cancelamento confirmado — Bizu do Concurseiro X', 'reembolso', molde('Cancelamento confirmado', corpo), p.id);
}

// ---------------- processamento de evento (webhook, simulação e ações manuais) ----------------
export async function processarEvento(db: any, gateway: string, eventoId: string, tipo: string, classe: string, pedidoId: string | null, payload: unknown) {
  const per = periodoAcesso(Date.now());
  const { data, error } = await db.rpc('cx_venda_processar_evento', {
    p_gateway: gateway, p_evento_id: eventoId, p_tipo: tipo, p_classe: classe, p_pedido: pedidoId,
    p_payload: payload ?? null, p_inicio: per.inicio, p_fim: per.fim, p_plano_nome: 'Pré-lançamento anual',
  });
  if (error) throw new Error('processar evento: ' + error.message);
  if (data?.novo_pago || data?.revogado) {
    const { data: p } = await db.from('cx_vendas_pedidos').select('*').eq('id', pedidoId).maybeSingle();
    if (p && data.novo_pago) await emailCompra(db, p);
    if (p && data.revogado) {
      if (!p.protocolo) { p.protocolo = protocolo(); await db.from('cx_vendas_pedidos').update({ protocolo: p.protocolo }).eq('id', p.id); }
      await emailReembolso(db, p);
    }
  }
  return data;
}
export const protocolo = () => 'BZ-' + hojeBR().replace(/-/g, '') + '-' + crypto.randomUUID().slice(0, 6).toUpperCase();

// Comparação de token em tempo constante.
function iguais(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0;
}

// ---------------- reembolso no gateway ----------------
export async function reembolsarNoGateway(p: any) {
  if (p.gateway !== 'asaas') return { ok: true, manual: p.gateway === 'link' };
  if (!p.gateway_ref) throw new Error('Pedido sem referência no Asaas.');
  if (p.metodo === 'cartao') {
    // cobrança parcelada: o estorno do parcelamento devolve todas as parcelas
    const pg = await asaas('GET', '/payments/' + p.gateway_ref);
    if (pg?.installment) { await asaas('POST', `/installments/${pg.installment}/refund`); return { ok: true }; }
  }
  await asaas('POST', `/payments/${p.gateway_ref}/refund`);
  return { ok: true };
}

// ============================ ROTAS ============================
type Ctx = {
  req: Request; path: string; body: any; q: URLSearchParams; db: any; teste: boolean;
  json: (b: unknown, s?: number) => Response; fail: (m: string, s?: number) => Response;
  anon: () => any; setSession: (s: any) => void;
};
const agoraDe = (c: Ctx) => {
  // No ambiente de teste dá para simular o relógio (?agora=ISO) para testar contagem e virada de preço.
  const a = c.teste ? Date.parse(c.q.get('agora') ?? c.req.headers.get('x-relogio') ?? '') : NaN;
  return Number.isFinite(a) ? a : Date.now();
};

export function ofertaPublica(agora: number, teste: boolean) {
  const f = fase(agora), pag = modoPagamento(teste);
  return {
    fase: f, agora: new Date(agora).toISOString(), teste,
    comeca_em: VENDA.inicio, termina_em: VENDA.fim,
    plano: { ...VENDA.plano }, depois: VENDA.depois,
    acesso_antecipado: VENDA.ACESSO_ANTECIPADO, acesso_inicio: VENDA.ACESSO_ANTECIPADO ? null : VENDA.acessoInicio, acesso_fim: VENDA.acessoFim,
    arrependimento_ate: arrependimentoAte(),
    fornecedor: VENDA.fornecedor, fornecedor_completo: fornecedorCompleto(),
    // checkout só abre com fornecedor identificado e pagamento funcionando (no teste, sempre aberto)
    pagamento: pag, checkout_aberto: f === 'prelancamento' && pag !== 'indisponivel' && (teste || fornecedorCompleto()),
    emails: { suporte: VENDA.emails.suporte, financeiro: VENDA.emails.financeiro, privacidade: VENDA.emails.privacidade },
    termos_versao: VENDA.termosVersao,
  };
}

// Rotas públicas (sem sessão). Devolve null se a rota não for de venda.
export async function rotasPublicasVenda(c: Ctx): Promise<Response | null> {
  const { path, req, body, db, json, fail } = c;
  if (!path.startsWith('/public/venda/')) return null;

  if (path === '/public/venda/oferta' && req.method === 'GET') return json(ofertaPublica(agoraDe(c), c.teste));

  if (path === '/public/venda/checkout' && req.method === 'POST') {
    const agora = agoraDe(c), of = ofertaPublica(agora, c.teste);
    if (of.fase === 'antes') return fail('O pré-lançamento começa em 26/12/2026.', 409);
    if (of.fase === 'depois') return fail('O pré-lançamento terminou em 31/12/2026, às 23h59. Entre na lista de espera para as próximas condições.', 409);
    if (!of.checkout_aberto) return fail('As compras ainda não estão abertas. Entre na lista de espera e avisamos você.', 409);
    const nome = String(body.nome ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
    const email = String(body.email ?? '').trim().toLowerCase();
    const cpf = so(body.cpf), tel = so(body.telefone), senha = String(body.senha ?? '');
    const metodo = body.metodo === 'cartao' ? 'cartao' : 'pix';
    if (nome.split(' ').length < 2) return fail('Informe o nome completo.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('E-mail inválido.');
    if (!cpfValido(cpf)) return fail('CPF inválido.');
    if (tel.length < 10 || tel.length > 11) return fail('Telefone inválido (com DDD).');
    if (body.aceite !== true) return fail('Para comprar, aceite os Termos de uso e a Política de privacidade.');
    if (c.teste && !/@bizudoconcurseirox\.com\.br$/.test(email)) return fail('Ambiente de teste: use um e-mail @bizudoconcurseirox.com.br.');
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || null;
    if (ip) {
      const { count } = await db.from('cx_vendas_pedidos').select('id', { count: 'exact', head: true }).eq('ip', ip).gte('criado_em', new Date(Date.now() - 3600e3).toISOString());
      if ((count ?? 0) >= 8) return fail('Muitas tentativas a partir desta conexão. Tente de novo em uma hora.', 429);
    }
    if (senha.length < 8) return fail('A senha deve ter no mínimo 8 caracteres.');
    // Conta: cria com e-mail e senha; se o e-mail já tem conta, a senha precisa ser a dela.
    let uid: string | null = null;
    const { data: cr, error: ce } = await db.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { full_name: nome } });
    if (!ce) {
      uid = cr.user.id;
      await db.from('cx_perfis').upsert({ user_id: uid, nome }, { onConflict: 'user_id' });
    } else if (!/already|registered|exists/i.test(ce.message)) return fail('Não foi possível criar a conta agora. Tente novamente.', 500);
    const { data: lg, error: le } = await c.anon().auth.signInWithPassword({ email, password: senha });
    if (le || !lg?.session) return fail(uid ? 'Conta criada, mas não foi possível entrar. Tente de novo.' : 'Este e-mail já tem conta no Bizu do Concurseiro X. Use a senha dessa conta (ou recupere em “Esqueci minha senha”).', uid ? 500 : 409);
    uid = lg.user.id; c.setSession(lg.session);
    // Já comprou? não deixa pagar duas vezes.
    const { data: ja } = await db.from('cx_vendas_pedidos').select('id,status').eq('user_id', uid).in('status', ['pago', 'reembolso_solicitado']).limit(1);
    if (ja?.length) return fail('Esta conta já tem o plano do pré-lançamento. Veja em Minha conta.', 409);

    const total = metodo === 'pix' ? VENDA.plano.pixCentavos : VENDA.plano.totalCentavos;
    const gateway = of.pagamento as string;
    const { data: ped, error: pe } = await db.from('cx_vendas_pedidos').insert({
      user_id: uid, nome, email, cpf, telefone: tel, plano: VENDA.plano.id, valor_centavos: total,
      parcelas: metodo === 'cartao' ? VENDA.plano.parcelas : 1, metodo: gateway === 'link' ? 'link' : metodo, gateway, teste: c.teste,
      aceite_termos_em: new Date().toISOString(), aceite_versao: VENDA.termosVersao, ip, user_agent: (req.headers.get('user-agent') ?? '').slice(0, 300),
      historico: [{ evento: 'criado', em: new Date().toISOString(), metodo }],
    }).select('*').single();
    if (pe) return fail('Não foi possível registrar o pedido: ' + pe.message, 500);

    const upd: Record<string, unknown> = {};
    try {
      if (gateway === 'simulado') {
        upd.gateway_ref = 'sim_' + ped.id; upd.invoice_url = null;
        if (metodo === 'pix') { upd.pix_copia_cola = 'PIX-SIMULADO-' + ped.id.slice(0, 8); upd.pix_expira_em = new Date(Date.now() + 86400e3).toISOString(); }
      } else if (gateway === 'link') {
        upd.invoice_url = env('LINK_PAGAMENTO');
      } else if (gateway === 'asaas') {
        const cli = await asaas('POST', '/customers', { name: nome, cpfCnpj: cpf, email, mobilePhone: tel, externalReference: uid, notificationDisabled: true });
        upd.gateway_cliente = cli.id;
        const base = { customer: cli.id, dueDate: hojeBR(1), description: VENDA.plano.nome, externalReference: ped.id };
        const pg = metodo === 'pix'
          ? await asaas('POST', '/payments', { ...base, billingType: 'PIX', value: total / 100 })
          : await asaas('POST', '/payments', { ...base, billingType: 'CREDIT_CARD', installmentCount: VENDA.plano.parcelas, installmentValue: VENDA.plano.parcelaCentavos / 100 });
        upd.gateway_ref = pg.id; upd.invoice_url = pg.invoiceUrl ?? null;
        if (metodo === 'pix') {
          const qr = await asaas('GET', `/payments/${pg.id}/pixQrCode`);
          upd.pix_copia_cola = qr.payload; upd.pix_qr_base64 = qr.encodedImage; upd.pix_expira_em = qr.expirationDate ? new Date(String(qr.expirationDate).replace(' ', 'T') + '-03:00').toISOString() : null;
        }
      }
    } catch (e) {
      await db.from('cx_vendas_pedidos').update({ status: 'recusado', historico: [...ped.historico, { evento: 'erro_gateway', em: new Date().toISOString(), erro: String((e as Error).message).slice(0, 300) }] }).eq('id', ped.id);
      console.error('checkout gateway', e);
      return fail('O meio de pagamento não respondeu. Nada foi cobrado. Tente de novo em alguns minutos.', 502);
    }
    await db.from('cx_vendas_pedidos').update(upd).eq('id', ped.id);
    return json({ ok: true, pedido: ped.id, metodo, gateway, pix: upd.pix_copia_cola ? { copia_cola: upd.pix_copia_cola, qr_base64: upd.pix_qr_base64 ?? null, expira_em: upd.pix_expira_em ?? null } : null, pagar_em: upd.invoice_url ?? null, valor_centavos: total });
  }

  // Webhook do Asaas: valida o token, registra todo evento, processa uma vez só.
  if (path === '/public/venda/webhook/asaas' && req.method === 'POST') {
    const tk = req.headers.get('asaas-access-token') ?? '';
    if (!iguais(tk, env('ASAAS_WEBHOOK_TOKEN'))) {
      await db.from('cx_vendas_eventos').insert({ gateway: 'asaas', evento_id: 'invalido-' + crypto.randomUUID(), tipo: String(body?.event ?? '?').slice(0, 60), classe: 'token_invalido', resultado: 'recusado_token' });
      return fail('não autorizado', 401);
    }
    const ev = String(body?.event ?? ''), pg = body?.payment ?? {};
    const pedido = typeof pg.externalReference === 'string' && /^[0-9a-f-]{36}$/.test(pg.externalReference) ? pg.externalReference : null;
    const id = String(body?.id ?? `${ev}:${pg.id ?? ''}`);
    try { const r = await processarEvento(db, 'asaas', id, ev, classeAsaas(ev), pedido, body); return json({ ok: true, resultado: r?.resultado }); }
    catch (e) { console.error('webhook', e); return fail('erro ao processar', 500); } // 500 = o Asaas reenvia depois
  }

  // Liberação de 01/01: manda o e-mail de boas-vindas uma vez para cada compra paga cujo acesso já começou.
  // Idempotente e sem dados na resposta: pode ser chamada pelo agendador quantas vezes for preciso.
  if (path === '/public/venda/cron/liberacao' && (req.method === 'POST' || req.method === 'GET')) {
    const agora = c.teste ? agoraDe(c) : Date.now();
    const { data: ps } = await db.from('cx_vendas_pedidos').select('*').eq('status', 'pago').is('liberacao_email_em', null).lte('acesso_inicio', new Date(agora).toISOString()).eq('teste', c.teste).limit(200);
    let n = 0;
    for (const p of ps ?? []) {
      const { data: marcado } = await db.from('cx_vendas_pedidos').update({ liberacao_email_em: new Date().toISOString() }).eq('id', p.id).is('liberacao_email_em', null).select('id');
      if (marcado?.length) { await emailLiberacao(db, p); n++; }
    }
    return json({ ok: true, enviados: n });
  }
  return fail('Rota não encontrada', 404);
}

// Rotas com sessão (o comprador ainda sem acesso também usa). Devolve null se não for de venda.
export async function rotasAlunoVenda(c: Ctx & { uid: string; admin: boolean }): Promise<Response | null> {
  const { path, req, body, db, json, fail, uid } = c;
  if (path === '/venda/minhas-compras' && req.method === 'GET') {
    const { data } = await db.from('cx_vendas_pedidos').select('id,plano,valor_centavos,parcelas,metodo,status,criado_em,pago_em,acesso_inicio,acesso_fim,protocolo,reembolso_solicitado_em,reembolsado_em,pix_copia_cola,pix_qr_base64,pix_expira_em,invoice_url').eq('user_id', uid).order('criado_em', { ascending: false }).limit(10);
    return json({ compras: data ?? [], arrependimento_ate: arrependimentoAte(), plano_nome: VENDA.plano.nome, emails: VENDA.emails });
  }
  // Arrependimento (art. 49 do CDC): até 7 dias corridos da liberação. Cancela o acesso e devolve tudo.
  if (path === '/venda/arrependimento' && req.method === 'POST') {
    const { data: p } = await db.from('cx_vendas_pedidos').select('*').eq('user_id', uid).in('status', ['pago', 'reembolso_solicitado']).order('criado_em', { ascending: false }).limit(1).maybeSingle();
    if (!p) return fail('Não há compra paga para cancelar.');
    if (Date.now() > Date.parse(arrependimentoAte())) return fail(`O prazo de arrependimento terminou em ${dataBR(arrependimentoAte())}. Para outros pedidos, escreva para ${VENDA.emails.financeiro}.`, 409);
    const prot = p.protocolo ?? protocolo();
    await db.from('cx_vendas_pedidos').update({ status: 'reembolso_solicitado', protocolo: prot, reembolso_solicitado_em: new Date().toISOString(), historico: [...(p.historico ?? []), { evento: 'arrependimento_solicitado', em: new Date().toISOString(), motivo: String(body.motivo ?? '').slice(0, 300) || null }] }).eq('id', p.id);
    try {
      const r = await reembolsarNoGateway(p);
      if (r.manual) return json({ ok: true, protocolo: prot, pendente: true, mensagem: `Pedido registrado (protocolo ${prot}). O financeiro faz a devolução integral e confirma por e-mail.` });
    } catch (e) {
      console.error('reembolso', e);
      return json({ ok: true, protocolo: prot, pendente: true, mensagem: `Pedido registrado (protocolo ${prot}). A devolução será concluída pelo financeiro e confirmada por e-mail.` });
    }
    await processarEvento(db, p.gateway, 'arrependimento-' + p.id, 'ARREPENDIMENTO', 'reembolsado', p.id, { protocolo: prot });
    return json({ ok: true, protocolo: prot, pendente: false, mensagem: `Compra cancelada (protocolo ${prot}). Devolução integral de ${reais(p.valor_centavos)}; o acesso foi encerrado e você recebe a confirmação por e-mail.` });
  }
  // Só no ambiente de teste e só para administrador: simula o que o gateway mandaria.
  if (path === '/venda/teste/evento' && req.method === 'POST') {
    if (!c.teste || !c.admin) return fail('Rota não encontrada', 404);
    const classe = String(body.classe ?? ''), ev = String(body.evento_id ?? ('sim-' + crypto.randomUUID()));
    if (!['pago', 'recusado', 'expirado', 'reembolsado', 'contestado'].includes(classe)) return fail('classe inválida');
    const r = await processarEvento(db, 'simulado', ev, 'SIMULADO_' + classe.toUpperCase(), classe, body.pedido_id ?? null, { simulado: true });
    return json({ ok: true, ...r });
  }
  // Central: vendas
  if (path === '/admin/vendas' && req.method === 'GET') {
    if (!c.admin) return fail('Acesso restrito à administração', 403);
    const [{ data: ps }, { data: evs }, { data: ems }] = await Promise.all([
      db.from('cx_vendas_pedidos').select('id,nome,email,metodo,gateway,status,valor_centavos,parcelas,criado_em,pago_em,protocolo,teste').eq('teste', c.teste).order('criado_em', { ascending: false }).limit(300),
      db.from('cx_vendas_eventos').select('id,gateway,evento_id,tipo,classe,pedido_id,recebido_em,resultado').order('id', { ascending: false }).limit(50),
      db.from('cx_emails_log').select('id,para,assunto,modelo,status,criado_em').order('id', { ascending: false }).limit(50),
    ]);
    const pagos = (ps ?? []).filter((p: any) => p.status === 'pago');
    return json({ pedidos: ps ?? [], eventos: evs ?? [], emails: ems ?? [], resumo: { pedidos: ps?.length ?? 0, pagos: pagos.length, receita_centavos: pagos.reduce((s: number, p: any) => s + p.valor_centavos, 0) }, oferta: ofertaPublica(agoraDe(c), c.teste) });
  }
  if (path === '/admin/vendas/acao' && req.method === 'POST') {
    if (!c.admin) return fail('Acesso restrito à administração', 403);
    const { data: p } = await db.from('cx_vendas_pedidos').select('*').eq('id', String(body.id ?? '')).maybeSingle();
    if (!p) return fail('Pedido não encontrado.', 404);
    if (body.acao === 'marcar_pago') {
      if (p.gateway !== 'link' && p.gateway !== 'manual') return fail('Só pedidos do link de pagamento são confirmados à mão; os do Asaas confirmam sozinhos pelo webhook.');
      return json({ ok: true, ...(await processarEvento(db, 'manual', 'manual-pago-' + p.id, 'MANUAL_PAGO', 'pago', p.id, { por: 'admin' })) });
    }
    if (body.acao === 'reembolsar') {
      try { await reembolsarNoGateway(p); } catch (e) { return fail('O gateway recusou o estorno: ' + (e as Error).message, 502); }
      if (!p.protocolo) await db.from('cx_vendas_pedidos').update({ protocolo: protocolo() }).eq('id', p.id);
      return json({ ok: true, ...(await processarEvento(db, 'manual', 'manual-reembolso-' + p.id, 'MANUAL_REEMBOLSO', 'reembolsado', p.id, { por: 'admin' })) });
    }
    return fail('Ação inválida.');
  }
  return null;
}
