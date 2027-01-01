// Bizu do Concurseiro X — PRÉ-LANÇAMENTO (vendas).
// 26/12 a 31/12/2026: RESERVA (e-mail e dados, nada é cobrado). A partir de 01/01/2027: COBRANÇA aberta —
// quem reservou paga pelo preço do pré-lançamento; os demais, pelo plano anual com o valor novo.
// Checkout no Asaas (plano B: link de pagamento), webhook idempotente, liberação de acesso,
// arrependimento/reembolso e e-mails transacionais. Tudo de negócio fica em VENDA, num só lugar.
// Reserva e compra NÃO criam conta: a conta nasce no pagamento confirmado e a senha é criada pelo link do comprovante.
//
// Segredos (Supabase → Edge Functions → Secrets; nunca no código nem no navegador):
//   produção (cx-api):      ASAAS_API_KEY, ASAAS_AMBIENTE=producao, ASAAS_WEBHOOK_TOKEN
//   cópia de teste (cx-api-teste, só sandbox): ASAAS_SANDBOX_API_KEY, ASAAS_SANDBOX_WEBHOOK_TOKEN
//   LINK_PAGAMENTO (opcional, plano B), RESEND_API_KEY (e-mails).
// TRAVA: em produção a cobrança real só abre quando cx_config.cobranca_real.liberada = true (decisão do
// administrador depois da reauditoria). Sem isso, o pagamento fica "indisponível" mesmo com as chaves.

// ============================ CONFIGURAÇÃO ÚNICA ============================
export const VENDA = {
  // false: o acesso só começa em 01/01/2027. true: libera na confirmação do pagamento.
  ACESSO_ANTECIPADO: false,
  // Reserva do pré-lançamento (horário de Brasília, UTC−3, sem horário de verão).
  inicio: '2026-12-26T03:00:00Z',          // 26/12/2026 00:00
  fim: '2027-01-01T02:59:59Z',             // 31/12/2026 23:59:59
  // Cobrança: só a partir de 01/01/2027 (antes disso, nenhum pagamento é criado).
  cobrancaInicio: '2027-01-02T03:00:00Z',  // 02/01/2027 00:00 (janela de pagamento: 02 a 10/01/2027)
  // Quem reservou paga pelo preço do pré-lançamento até esta data [DECIDIR o prazo].
  reservaPagarAte: '2027-01-11T02:59:59Z', // 10/01/2027 23:59:59
  // Acesso: começa em 01/01/2027 (ou no pagamento, se for depois) e vai até 31/12/2027 [DECIDIR].
  acessoInicio: '2027-01-01T03:00:00Z',
  acessoFim: '2028-01-11T02:59:59Z',      // referência (último pagamento possível + 12 meses)
  acessoMeses: 12,                         // o acesso vale 12 meses a partir da liberação
  arrependimentoDias: 7,                   // art. 49 do CDC, contados da liberação do acesso
  // Único plano: anual PM SP Soldado + GCM SP.
  plano: {                                 // preço do pré-lançamento (garantido para quem reservou)
    id: 'anual',
    nome: 'Plano anual PM SP Soldado + GCM SP',
    parcelas: 12,
    parcelaCentavos: 1999,                 // 12× R$ 19,99
    totalCentavos: 23988,                  // R$ 239,88
    pixCentavos: 23988,                    // [DECIDIR] desconto no Pix? hoje: mesmo valor
  },
  planoLista: {                            // lista de espera: SÓ pelo link pessoal de cada registro (nunca público)
    parcelas: 12,
    parcelaCentavos: 1290,                 // 12× R$ 12,90
    totalCentavos: 15480,                  // R$ 154,80
    pixCentavos: 15480,
  },
  planoDepois: {                           // a partir de 01/01/2027 para quem não reservou
    parcelas: 12,
    parcelaCentavos: 2990,                 // R$ 29,90/mês
    totalCentavos: 35880,
    pixCentavos: 35880,
    aPartirDe: '2027-01-01',
  },
  // Fornecedor (Decreto 7.962/2013): os dados ficam no banco (tabela privada cx_config, chave 'fornecedor'),
  // fora do código. O site público mostra a versão parcial; CPF e endereço completos vão só para quem reserva
  // ou compra (confirmação, e-mail, link pessoal e comprovante). Sem os dados, reserva e compra reais ficam fechadas.
  fornecedor: { nome: '', documento: '', endereco: '', responsavel: '', documento_publico: '', endereco_publico: '' },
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
const ms = (iso: string) => Date.parse(iso);

// Fim do 7º dia corrido após a liberação, no horário de Brasília (liberado em 01/01 → até 08/01 23:59:59).
export function arrependimentoAte(liberacaoIso?: string | null): string {
  const base = ms(liberacaoIso ?? VENDA.acessoInicio);
  const d = new Date(base - 3 * 3600e3); d.setUTCHours(23, 59, 59, 0); d.setUTCDate(d.getUTCDate() + VENDA.arrependimentoDias);
  return new Date(d.getTime() + 3 * 3600e3).toISOString();
}
// Liberação efetiva de um pedido pago: o que vier depois entre o início do acesso e o pagamento.
const liberacaoDo = (p: any) => new Date(Math.max(ms(p.acesso_inicio ?? VENDA.acessoInicio), ms(p.pago_em ?? VENDA.acessoInicio))).toISOString();
let FORN_EM = 0;
// Ambiente desta função (cx-api-teste = cópia de teste). Definido na entrada de cada rota.
let TESTE = false;
// Trava da cobrança real (produção): lida do banco, com cache curto.
let TRAVA = { liberada: false, em: 0 };
async function carregarTrava(db: any) {
  if (Date.now() - TRAVA.em < 30e3) return;
  const { data } = await db.from('cx_config').select('valor').eq('chave', 'cobranca_real').maybeSingle();
  TRAVA = { liberada: data?.valor?.liberada === true, em: Date.now() };
}
export async function carregarFornecedor(db: any) {
  if (Date.now() - FORN_EM < 300e3) return;
  const { data } = await db.from('cx_config').select('valor').eq('chave', 'fornecedor').maybeSingle();
  const v = data?.valor ?? {};
  Object.assign(VENDA.fornecedor, { nome: v.nome ?? '', documento: v.documento ?? '', endereco: v.endereco ?? '', responsavel: v.responsavel ?? '', documento_publico: v.documento_publico ?? '', endereco_publico: v.endereco_publico ?? '' });
  FORN_EM = Date.now();
}
// versão pública (qualquer visitante) e completa (quem reservou/comprou)
const fornecedorPublico = () => ({ nome: VENDA.fornecedor.nome, responsavel: VENDA.fornecedor.responsavel, documento: VENDA.fornecedor.documento_publico, endereco: VENDA.fornecedor.endereco_publico });
const fornecedorTodo = () => ({ nome: VENDA.fornecedor.nome, responsavel: VENDA.fornecedor.responsavel, documento: VENDA.fornecedor.documento, endereco: VENDA.fornecedor.endereco });
const fornecedorHtml = () => `<p style="font-size:13px;color:#667085"><strong>Fornecedor:</strong> ${esc(VENDA.fornecedor.nome)} · ${esc(VENDA.fornecedor.documento)} · ${esc(VENDA.fornecedor.endereco)} · <a href="mailto:${VENDA.emails.financeiro}">${VENDA.emails.financeiro}</a></p>`;
export function fornecedorCompleto() {
  const f = VENDA.fornecedor; return !!(f.nome && f.documento && f.endereco && f.responsavel);
}
export function fase(agora: number): 'antes' | 'prelancamento' | 'depois' {
  if (agora < ms(VENDA.inicio)) return 'antes';
  if (agora <= ms(VENDA.fim)) return 'prelancamento';
  return 'depois';
}
const cobrancaAberta = (agora: number) => agora >= ms(VENDA.cobrancaInicio);
// Acesso: começa na liberação (pagamento confirmado) e vale 12 meses a partir dela.
export function periodoAcesso(agora: number) {
  const inicio = VENDA.ACESSO_ANTECIPADO || agora >= ms(VENDA.acessoInicio) ? new Date(agora).toISOString() : VENDA.acessoInicio;
  const f = new Date(inicio); f.setUTCMonth(f.getUTCMonth() + VENDA.acessoMeses);
  return { inicio, fim: f.toISOString() };
}
const mascCpf = (c: unknown) => { const d = so(c); return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : ''; };
const mascTel = (t: unknown) => { const d = so(t); return d.length >= 10 ? `(${d.slice(0, 2)}) *****-${d.slice(-4)}` : ''; };
export function cpfValido(c: string) {
  const d = so(c); if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (const t of [9, 10]) {
    let s = 0; for (let i = 0; i < t; i++) s += +d[i] * (t + 1 - i);
    const r = ((s * 10) % 11) % 10; if (r !== +d[t]) return false;
  }
  return true;
}
export function modoPagamento(teste: boolean): 'asaas' | 'link' | 'simulado' | 'indisponivel' {
  // cópia de teste: Asaas SANDBOX se houver a chave de sandbox; senão, pagamento simulado. Nunca a chave de produção.
  if (teste) return env('ASAAS_SANDBOX_API_KEY') ? 'asaas' : 'simulado';
  // produção: nada de cobrança real antes da liberação explícita (reauditoria aprovada)
  if (!TRAVA.liberada) return 'indisponivel';
  if (env('ASAAS_API_KEY') && env('ASAAS_AMBIENTE') === 'producao') return 'asaas';
  if (env('LINK_PAGAMENTO')) return 'link';
  return 'indisponivel';
}
// Preço de um pedido, pela ORIGEM gravada no servidor (nunca pelo navegador): reserva do pré-lançamento e
// lista de espera pagam o preço especial até 10/01/2027 23h59; depois disso, e para o público, o plano novo.
function precoPara(origem: string, agora: number) {
  if (agora > ms(VENDA.reservaPagarAte)) return VENDA.planoDepois;
  return origem === 'reserva' ? VENDA.plano : origem === 'lista_espera' ? VENDA.planoLista : VENDA.planoDepois;
}

// ---------------- Asaas ----------------
function asaasBase() { return !TESTE && env('ASAAS_AMBIENTE') === 'producao' ? 'https://api.asaas.com/v3' : 'https://api-sandbox.asaas.com/v3'; }
const asaasChave = () => TESTE ? env('ASAAS_SANDBOX_API_KEY') : env('ASAAS_API_KEY');
async function asaas(metodo: string, caminho: string, corpo?: unknown) {
  const r = await fetch(asaasBase() + caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', 'access_token': asaasChave(), 'user-agent': 'bizu-concurseiro-x' },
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

// Cria a cobrança de um pedido no meio de pagamento e devolve os campos para gravar no pedido.
type Preco = { parcelas: number; parcelaCentavos: number; totalCentavos: number; pixCentavos: number };
// Cancela no Asaas a cobrança ainda aberta de um pedido (Pix ou parcelamento), antes de criar outra.
async function cancelarCobrancaAnterior(p: any) {
  if (p.gateway !== 'asaas' || !p.gateway_ref || p.status !== 'pendente') return;
  try {
    const pg = await asaas('GET', '/payments/' + p.gateway_ref);
    if (pg?.installment) await asaas('DELETE', '/installments/' + pg.installment);
    else await asaas('DELETE', '/payments/' + p.gateway_ref);
  } catch (e) { console.error('cancelar cobrança anterior', e); throw new Error('Não foi possível trocar a forma de pagamento agora. Tente de novo em instantes.'); }
}
async function criarCobranca(ped: any, metodo: "pix" | "cartao", gateway: string, preco: Preco) {
  const total = metodo === 'pix' ? preco.pixCentavos : preco.totalCentavos;
  const upd: Record<string, unknown> = { metodo: gateway === 'link' ? 'link' : metodo, gateway, valor_centavos: total, parcelas: metodo === 'cartao' ? preco.parcelas : 1, status: 'pendente', gateway_parcelamento: null, pix_copia_cola: null, pix_qr_base64: null, pix_expira_em: null, invoice_url: null };
  if (gateway === 'simulado') {
    upd.gateway_ref = 'sim_' + ped.id;
    if (metodo === 'pix') { upd.pix_copia_cola = 'PIX-SIMULADO-' + ped.id.slice(0, 8); upd.pix_expira_em = new Date(Date.now() + 86400e3).toISOString(); }
  } else if (gateway === 'link') {
    upd.invoice_url = env('LINK_PAGAMENTO');
  } else if (gateway === 'asaas') {
    let cli = ped.gateway_cliente;
    if (!cli) { const c = await asaas('POST', '/customers', { name: ped.nome, cpfCnpj: ped.cpf, email: ped.email, mobilePhone: ped.telefone, externalReference: ped.id, notificationDisabled: true }); cli = c.id; }
    upd.gateway_cliente = cli;
    const base = { customer: cli, dueDate: hojeBR(1), description: VENDA.plano.nome, externalReference: ped.id };
    const pg = metodo === 'pix'
      ? await asaas('POST', '/payments', { ...base, billingType: 'PIX', value: total / 100 })
      : await asaas('POST', '/payments', { ...base, billingType: 'CREDIT_CARD', installmentCount: preco.parcelas, installmentValue: preco.parcelaCentavos / 100 });
    upd.gateway_ref = pg.id; upd.gateway_parcelamento = pg.installment ?? null; upd.invoice_url = pg.invoiceUrl ?? null;
    if (metodo === 'pix') {
      const qr = await asaas('GET', `/payments/${pg.id}/pixQrCode`);
      upd.pix_copia_cola = qr.payload; upd.pix_qr_base64 = qr.encodedImage;
      upd.pix_expira_em = qr.expirationDate ? new Date(String(qr.expirationDate).replace(' ', 'T') + '-03:00').toISOString() : null;
    }
  }
  return upd;
}
const respostaCobranca = (pedido: string, metodo: string, gateway: string, upd: any) => ({
  ok: true, pedido, metodo, gateway, valor_centavos: upd.valor_centavos, parcelas: upd.parcelas ?? 1,
  parcela_centavos: Math.round(Number(upd.valor_centavos) / Number(upd.parcelas || 1)),
  pix: upd.pix_copia_cola ? { copia_cola: upd.pix_copia_cola, qr_base64: upd.pix_qr_base64 ?? null, expira_em: upd.pix_expira_em ?? null } : null,
  pagar_em: upd.invoice_url ?? null,
});

// ---------------- links pessoais (sem conta) ----------------
// A reserva e a compra NÃO criam conta: cada pedido tem um link secreto (token) para ver, pagar ou cancelar.
// A conta só nasce depois do pagamento confirmado, pelo link de criação de senha que vai junto com o comprovante.
const novoToken = () => (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '');
// Links pessoais: o código do link é derivado (HMAC) da chave secreta do servidor + id do pedido, então
// pode ser reenviado em vários e-mails; o banco guarda SÓ o hash (sha-256) dele, com o prefixo 'h:'.
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
let CHAVE_LINK: CryptoKey | null = null;
async function tokenDe(tipo: 'r' | 's', id: string) {
  if (!CHAVE_LINK) CHAVE_LINK = await crypto.subtle.importKey('raw', new TextEncoder().encode('bizu-links|' + env('SUPABASE_SERVICE_ROLE_KEY')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', CHAVE_LINK, new TextEncoder().encode(`${tipo}:${id}:v1`)));
}
const hashTk = async (tk: string) => 'h:' + hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tk)));
const linkPedidoTk = (tk: string) => `${VENDA.site}/venda.html?r=${tk}`;
const linkSenha = (tk: string) => `${VENDA.site}/venda.html?senha=${tk}`;
const mascEmail = (e: string) => { const [u, d] = String(e).split('@'); return (u ?? '').slice(0, 2) + '***@' + (d ?? ''); };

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
<p style="font-size:12px;color:#98a2b3;text-align:center">Bizu do Concurseiro X · este e-mail é automático; para responder, escreva para ${VENDA.emails.suporte}. Não encaminhe: os links são pessoais.</p></div></body></html>`;
const botao = (txt: string, href: string) => `<p><a href="${href}" style="display:inline-block;background:#0f8a5f;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px">${txt}</a></p>`;
const nome1 = (p: any) => esc(String(p.nome).split(' ')[0]);
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

export async function emailReserva(db: any, p: any, reenvio = false) {
  const pr = VENDA.plano; const linkPedido = (_: any) => linkPedidoTk(LK);
  const LK = await tokenDe('r', p.id);
  const corpo = `<p>Olá, ${nome1(p)}! ${reenvio ? 'Você já tinha uma reserva — reenviamos a confirmação.' : 'Sua reserva no pré-lançamento está confirmada.'}</p>
<p><strong>Protocolo:</strong> ${esc(p.protocolo ?? '—')}<br><strong>Plano:</strong> ${esc(pr.nome)}<br><strong>Preço garantido:</strong> 12× de ${reais(pr.parcelaCentavos)} no cartão, sem juros (total ${reais(pr.totalCentavos)}), ou ${reais(pr.pixCentavos)} à vista no Pix.</p>
<p><strong>Nenhuma cobrança foi feita.</strong> A reserva é gratuita, não cria senha e não obriga você a pagar.</p>
<p><strong>Próximos passos:</strong> em <strong>${dataBR(VENDA.cobrancaInicio)}</strong> enviamos para este e-mail o seu link de pagamento individual. Você paga até <strong>${dataBR(VENDA.reservaPagarAte)}, às 23h59</strong>, no preço garantido. Pagamento confirmado = comprovante + link para criar a senha e acessar. Se não pagar até lá, a reserva expira, sem multa e sem cobrança.</p>
${botao('Ver minha reserva', linkPedido(p))}
<p style="font-size:13px;color:#667085">Cancelar: pelo link acima ou por <a href="mailto:${VENDA.emails.financeiro}">${VENDA.emails.financeiro}</a>, sem custo. Digitou o e-mail errado ou quer corrigir algum dado? Escreva para <a href="mailto:${VENDA.emails.suporte}">${VENDA.emails.suporte}</a> informando o protocolo. Não achou nossos e-mails? Confira a caixa de spam ou promoções.</p>${fornecedorHtml()}`;
  return enviarEmail(db, p.email, (reenvio ? 'Reenvio: ' : '') + 'Reserva confirmada — protocolo ' + (p.protocolo ?? '') + ' — Bizu do Concurseiro X', 'reserva', molde('Reserva confirmada', corpo), p.id);
}
export async function emailLembrete(db: any, p: any) {
  const LK = await tokenDe('r', p.id); const linkPedido = (_: any) => linkPedidoTk(LK);
  const corpo = `<p>Olá, ${nome1(p)}! O prazo para pagar a sua reserva pelo preço garantido termina em <strong>${dataBR(VENDA.reservaPagarAte)}, às 23h59</strong>.</p>
<p>12× de ${reais(VENDA.plano.parcelaCentavos)} no cartão (total ${reais(VENDA.plano.totalCentavos)}) ou ${reais(VENDA.plano.pixCentavos)} no Pix.</p>${botao('Pagar e garantir o preço', linkPedido(p))}
<p style="font-size:13px;color:#667085">Não quer mais? Não precisa fazer nada: a reserva expira sozinha, sem multa e sem cobrança.</p>`;
  return enviarEmail(db, p.email, 'Últimos dias para garantir o preço — Bizu do Concurseiro X', 'lembrete', molde('Últimos dias', corpo), p.id);
}
export async function emailExpiracao(db: any, p: any) {
  const corpo = `<p>Olá, ${nome1(p)}. O prazo de pagamento da sua reserva (protocolo ${esc(p.protocolo ?? '—')}) terminou em ${dataBR(VENDA.reservaPagarAte)} e ela expirou.</p>
<p>Nada foi cobrado e não há nenhuma dívida. Se quiser assinar depois, o plano anual está disponível em <a href="${VENDA.site}/reserva">${VENDA.site.replace('https://', '')}/reserva</a>.</p>`;
  return enviarEmail(db, p.email, 'Sua reserva expirou (nada foi cobrado) — Bizu do Concurseiro X', 'expiracao', molde('Reserva expirada', corpo), p.id);
}
export async function emailCobrancaAberta(db: any, p: any) {
  const pr = VENDA.plano; const LK = await tokenDe('r', p.id); const linkPedido = (_: any) => linkPedidoTk(LK);
  const corpo = `<p>Olá, ${nome1(p)}! A cobrança do pré-lançamento abriu hoje.</p>
<p>Pague pelo preço garantido — 12× de ${reais(pr.parcelaCentavos)} no cartão, sem juros (total ${reais(pr.totalCentavos)}), ou ${reais(pr.pixCentavos)} à vista no Pix — até <strong>${dataBR(VENDA.reservaPagarAte)}</strong>.</p>
${botao('Pagar e garantir o preço', linkPedido(p))}<p>Assim que o pagamento for confirmado você recebe o comprovante com o link para criar a sua senha.</p>`;
  return enviarEmail(db, p.email, 'Sua reserva: a cobrança abriu — Bizu do Concurseiro X', 'cobranca_aberta', molde('A cobrança abriu', corpo), p.id);
}
// Lista de espera: texto aprovado (preço, prazo, link pessoal, liberação automática, reembolso em 7 dias).
export async function emailLista(db: any, p: any) {
  const pl = VENDA.planoLista; const LK = await tokenDe('r', p.id);
  const corpo = `<p>Olá${p.nome ? ', ' + nome1(p) : ''}! Você está na lista de espera do Bizu do Concurseiro X e tem um preço exclusivo no plano anual.</p>
<p><strong>12× de ${reais(pl.parcelaCentavos)}</strong> no cartão, sem juros (total ${reais(pl.totalCentavos)}), ou <strong>${reais(pl.pixCentavos)}</strong> à vista no Pix, até <strong>${dataBR(VENDA.reservaPagarAte)}, às 23h59</strong>.</p>
${botao('Garantir meu preço', linkPedidoTk(LK))}
<p>O link é pessoal e só vale para este e-mail. Assim que o pagamento for confirmado, o acesso é liberado automaticamente e você recebe o link para criar a sua senha.</p>
<p style="font-size:14px">Desistiu? Reembolso integral em até 7 dias corridos da liberação do acesso, sem justificar.</p>${fornecedorHtml()}`;
  return enviarEmail(db, p.email, 'Seu preço exclusivo da lista de espera — Bizu do Concurseiro X', 'lista_espera', molde('Preço exclusivo da lista de espera', corpo), p.id);
}
// Comprovante de pagamento + link para criar a senha (ou entrar, se a pessoa já tinha conta).
export async function emailCompra(db: any, p: any, contaNova: boolean, agora = Date.now()) {
  const SK = await tokenDe('s', p.id);
  const lib = liberacaoDo(p), ja = ms(lib) <= agora + 60e3;
  const forma = p.metodo === 'cartao' ? `Cartão de crédito em ${p.parcelas}× de ${reais(Math.round(p.valor_centavos / p.parcelas))}, sem juros` : p.metodo === 'pix' ? 'Pix à vista' : 'Link de pagamento';
  const comprovante = `<table style="width:100%;border-collapse:collapse;font-size:14px;margin:8px 0 14px">
${[['Pedido', String(p.id).slice(0, 8).toUpperCase()], ['Data do pagamento', quando(p.pago_em ?? new Date(agora).toISOString())], ['Plano', VENDA.plano.nome], ['Forma de pagamento', forma], ['Valor total', reais(p.valor_centavos)], ['Acesso', `${ja ? 'liberado' : 'a partir de ' + dataBR(lib)} até ${dataBR(p.acesso_fim ?? VENDA.acessoFim)}`], ['Nome', p.nome], ['CPF', '***.' + String(p.cpf).slice(3, 6) + '.' + String(p.cpf).slice(6, 9) + '-**']]
    .map(([k, v]) => `<tr><td style="padding:6px 8px;border-bottom:1px solid #eaecf0;color:#667085">${k}</td><td style="padding:6px 8px;border-bottom:1px solid #eaecf0"><strong>${esc(v)}</strong></td></tr>`).join('')}</table>`;
  const passo = contaNova
    ? `<p><strong>Último passo: crie a sua senha.</strong> O link abaixo é pessoal e vale por 7 dias.</p>${botao('Criar minha senha e entrar', linkSenha(SK))}`
    : `<p>Você já tem conta no Bizu do Concurseiro X: entre com o seu e-mail <strong>${esc(p.email)}</strong> e a senha de sempre.</p>${botao('Entrar', VENDA.site + '/')}`;
  const corpo = `<p>Olá, ${nome1(p)}! Pagamento confirmado. Este é o seu comprovante.</p>${comprovante}${passo}
<p style="font-size:14px"><strong>Direito de arrependimento:</strong> você pode desistir em até 7 dias corridos da liberação do acesso, ou seja, até <strong>${dataBR(arrependimentoAte(lib))}</strong>, sem justificar: em Minha conta → Desistir da compra ou por <a href="mailto:${VENDA.emails.financeiro}">${VENDA.emails.financeiro}</a>. Devolvemos integralmente o valor pago.</p>${fornecedorHtml()}`;
  return enviarEmail(db, p.email, 'Pagamento confirmado — comprovante — Bizu do Concurseiro X', 'compra', molde('Pagamento confirmado', corpo), p.id);
}
export async function emailLiberacao(db: any, p: any) {
  const SK = await tokenDe('s', p.id);
  const corpo = `<p>Olá, ${nome1(p)}! Seu acesso ao Bizu do Concurseiro X está liberado a partir de hoje.</p>
<p>${p.senha_definida_em || !p.senha_token ? `Entre com o e-mail <strong>${esc(p.email)}</strong> e a sua senha.` : 'Ainda não criou a sua senha? Use o link do comprovante de pagamento (ou o botão abaixo).'}</p>
<p>O acesso vale até <strong>${dataBR(p.acesso_fim ?? VENDA.acessoFim)}</strong>. Lembrete: o prazo para desistir com reembolso integral vai até <strong>${dataBR(arrependimentoAte(liberacaoDo(p)))}</strong>.</p>
${botao(p.senha_definida_em || !p.senha_token ? 'Começar a estudar' : 'Criar minha senha', p.senha_definida_em || !p.senha_token ? VENDA.site + '/' : linkSenha(SK))}`;
  return enviarEmail(db, p.email, 'Seu acesso está liberado — Bizu do Concurseiro X', 'liberacao', molde('Bem-vindo(a)! Seu acesso está liberado', corpo), p.id);
}
export async function emailReembolso(db: any, p: any) {
  const meio = p.metodo === 'pix' ? 'No Pix, a devolução é feita pelo mesmo meio, para a conta que pagou.' : 'No cartão, o estorno total é feito pela administradora e aparece na fatura conforme o fechamento do seu cartão.';
  const corpo = `<p>Olá, ${nome1(p)}. Confirmamos o cancelamento da sua compra.</p>
<p><strong>Pedido:</strong> ${esc(String(p.id).slice(0, 8).toUpperCase())}<br><strong>Protocolo:</strong> ${esc(p.protocolo ?? '—')}<br>Valor devolvido: <strong>${reais(p.valor_centavos)}</strong>, integral, sem multa e sem desconto de taxas. ${meio}</p>
<p>O acesso à plataforma foi encerrado. Você continua podendo ver a demonstração gratuita no site.</p>`;
  return enviarEmail(db, p.email, 'Cancelamento confirmado — Bizu do Concurseiro X', 'reembolso', molde('Cancelamento confirmado', corpo), p.id);
}

// Conta do comprador: só é criada quando o pagamento é confirmado. Se o e-mail já tem conta (aluno beta,
// plano vencido), usa a mesma conta. Devolve se a conta é nova (precisa do link para criar a senha).
async function garantirConta(db: any, p: any): Promise<{ uid: string; nova: boolean }> {
  if (p.user_id) return { uid: p.user_id, nova: !p.senha_definida_em && !!p.senha_token };
  const { data: cr, error } = await db.auth.admin.createUser({ email: p.email, password: novoToken(), email_confirm: true, user_metadata: { full_name: p.nome } });
  let uid: string, nova = true;
  if (!error) uid = cr.user.id;
  else {
    if (!/already|registered|exists/i.test(error.message)) throw new Error('criar conta: ' + error.message);
    const { data: us } = await db.auth.admin.listUsers({ perPage: 1000 });
    const ex = (us?.users ?? []).find((u: any) => (u.email ?? '').toLowerCase() === String(p.email).toLowerCase());
    if (!ex) throw new Error('conta existente não localizada');
    uid = ex.id; nova = false;
  }
  await db.from('cx_perfis').upsert({ user_id: uid, nome: p.nome }, { onConflict: 'user_id', ignoreDuplicates: true });
  const upd: Record<string, unknown> = { user_id: uid };
  if (nova) { upd.senha_token = await hashTk(await tokenDe('s', p.id)); upd.senha_token_expira = new Date(Date.now() + 7 * 86400e3).toISOString(); }
  await db.from('cx_vendas_pedidos').update(upd).eq('id', p.id).is('user_id', null);
  return { uid, nova };
}

// ---------------- processamento de evento (webhook, simulação e ações manuais) ----------------
export async function processarEvento(db: any, gateway: string, eventoId: string, tipo: string, classe: string, pedidoId: string | null, payload: unknown, agora = Date.now()) {
  const per = periodoAcesso(agora);
  let contaNova = false;
  if (classe === 'pago' && pedidoId) {
    // a conta nasce aqui (antes de liberar o acesso), nunca na reserva
    const { data: p0 } = await db.from('cx_vendas_pedidos').select('*').eq('id', pedidoId).maybeSingle();
    if (p0 && !['pago', 'reembolso_solicitado', 'reembolsado', 'contestado'].includes(p0.status)) contaNova = (await garantirConta(db, p0)).nova;
  }
  const { data, error } = await db.rpc('cx_venda_processar_evento', {
    p_gateway: gateway, p_evento_id: eventoId, p_tipo: tipo, p_classe: classe, p_pedido: pedidoId,
    p_payload: payload ?? null, p_inicio: per.inicio, p_fim: per.fim, p_plano_nome: 'Anual PM SP + GCM SP',
  });
  if (error) throw new Error('processar evento: ' + error.message);
  if (data?.novo_pago || data?.revogado) {
    const { data: p } = await db.from('cx_vendas_pedidos').select('*').eq('id', pedidoId).maybeSingle();
    if (p && data.novo_pago) {
      await emailCompra(db, p, contaNova, agora);
      // pago já com o acesso começando: o comprovante já serve de boas-vindas (o agendador não repete)
      if (ms(liberacaoDo(p)) <= agora + 60e3) await db.from('cx_vendas_pedidos').update({ liberacao_email_em: new Date().toISOString() }).eq('id', p.id).is('liberacao_email_em', null);
    }
    if (p && data.revogado) {
      if (!p.protocolo) { p.protocolo = protocolo(); await db.from('cx_vendas_pedidos').update({ protocolo: p.protocolo }).eq('id', p.id); }
      await db.from('cx_vendas_pedidos').update({ senha_token: null }).eq('id', p.id);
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
  // No ambiente de teste dá para simular o relógio (?agora=ISO) para testar contagem, virada e cobrança.
  const a = c.teste ? Date.parse(c.q.get('agora') ?? c.req.headers.get('x-relogio') ?? '') : NaN;
  return Number.isFinite(a) ? a : Date.now();
};

export function ofertaPublica(agora: number, teste: boolean) {
  const f = fase(agora), pag = modoPagamento(teste), forn = teste || fornecedorCompleto();
  return {
    fase: f, agora: new Date(agora).toISOString(), teste,
    modo: f === 'prelancamento' ? 'reserva' : 'pagamento',
    comeca_em: VENDA.inicio, termina_em: VENDA.fim,
    cobranca_inicio: VENDA.cobrancaInicio, cobranca_aberta: cobrancaAberta(agora), reserva_pagar_ate: VENDA.reservaPagarAte,
    plano: { ...VENDA.plano }, plano_depois: { ...VENDA.planoDepois },
    acesso_antecipado: VENDA.ACESSO_ANTECIPADO, acesso_inicio: VENDA.acessoInicio, acesso_fim: VENDA.acessoFim, acesso_meses: VENDA.acessoMeses,
    arrependimento_ate: arrependimentoAte(VENDA.cobrancaInicio), arrependimento_dias: VENDA.arrependimentoDias,
    fornecedor: fornecedorPublico(), fornecedor_completo: fornecedorCompleto(),
    pagamento: pag,
    // reserva: só precisa do fornecedor identificado; compra: também do meio de pagamento funcionando
    checkout_aberto: f === 'prelancamento' ? forn : f === 'depois' && cobrancaAberta(agora) && pag !== 'indisponivel' && forn,
    emails: { suporte: VENDA.emails.suporte, financeiro: VENDA.emails.financeiro, privacidade: VENDA.emails.privacidade },
    termos_versao: VENDA.termosVersao,
  };
}

const ipDe = (req: Request) => (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || null;
const ABERTOS = ['reservado', 'lista_espera', 'pendente', 'recusado', 'expirado'];
// O que o dono do link pode ver do próprio pedido (nada de CPF completo, nada de dados de pagamento sensíveis).
function pedidoPublico(p: any, agora: number) {
  const preco = precoPara(p.origem, agora);
  return {
    id: p.id, origem: p.origem, precisa_dados: p.status === 'lista_espera' && !p.cpf, nome: String(p.nome || '').split(' ')[0], email: mascEmail(p.email), status: p.status, link_vence_em: p.token_expira ?? null, metodo: p.metodo, parcelas: p.parcelas, valor_centavos: p.valor_centavos,
    reservado_em: p.reservado_em, pago_em: p.pago_em, acesso_inicio: p.acesso_inicio, acesso_fim: p.acesso_fim, protocolo: p.protocolo,
    preco_garantido: !!p.preco_garantido, preco_atual: preco,
    pix: p.status === 'pendente' && p.pix_copia_cola ? { copia_cola: p.pix_copia_cola, qr_base64: p.pix_qr_base64, expira_em: p.pix_expira_em } : null,
    pagar_em: p.status === 'pendente' ? p.invoice_url : null,
    pode_pagar: ABERTOS.includes(p.status) && cobrancaAberta(agora), cobranca_inicio: VENDA.cobrancaInicio, reserva_pagar_ate: VENDA.reservaPagarAte,
    pode_cancelar: p.status === 'reservado',
    fornecedor: fornecedorTodo(),
  };
}
async function pedidoDoLink(db: any, tk: unknown) {
  const t = String(tk ?? '');
  if (!/^[0-9a-f]{64}$/.test(t)) return null;
  const { data } = await db.from('cx_vendas_pedidos').select('*').eq('token', await hashTk(t)).maybeSingle();
  return data;
}
// O link é amarrado à reserva: para pagar ou cancelar, a pessoa confirma o CPF da reserva (link vazado sozinho não basta).
const cpfConfere = (p: any, cpf: unknown) => so(cpf).length === 11 && so(cpf) === String(p.cpf);
const linkVencido = (p: any, agora: number) => !!p.token_expira && agora > ms(p.token_expira);

// Rotas públicas (sem sessão). Devolve null se a rota não for de venda.
export async function rotasPublicasVenda(c: Ctx): Promise<Response | null> {
  const { path, req, body, db, json, fail, q } = c;
  if (!path.startsWith('/public/venda/')) return null;
  TESTE = c.teste;
  await Promise.all([carregarFornecedor(db), carregarTrava(db)]);

  if (path === '/public/venda/oferta' && req.method === 'GET') return json(ofertaPublica(agoraDe(c), c.teste));

  // Reserva (26–31/12) ou compra (a partir de 01/01/2027). Só e-mail e dados: NENHUMA conta é criada aqui.
  if (path === '/public/venda/checkout' && req.method === 'POST') {
    const agora = agoraDe(c), of = ofertaPublica(agora, c.teste);
    if (of.fase === 'antes') return fail('O pré-lançamento começa em 26/12/2026.', 409);
    if (!of.checkout_aberto) return fail(of.fase === 'depois' && !of.cobranca_aberta ? 'A cobrança abre em 01/01/2027.' : 'As compras ainda não estão abertas. Entre na lista de espera e avisamos você.', 409);
    const reserva = of.modo === 'reserva';
    const nome = String(body.nome ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
    const email = String(body.email ?? '').trim().toLowerCase();
    const cpf = so(body.cpf), tel = so(body.telefone);
    const metodo: 'pix' | 'cartao' = body.metodo === 'cartao' ? 'cartao' : 'pix';
    // antirrobô: campo invisível preenchido ou formulário enviado rápido demais = robô (resposta neutra, nada é gravado)
    if (String(body.site ?? '').trim() !== '') return json({ ok: true, reserva: true, protocolo: null });
    const dt = Number(body.dt); if (Number.isFinite(dt) && dt < 2500) return fail('Confira os dados e envie de novo.', 400); // dt = tempo (ms) entre abrir o formulário e enviar
    if (nome.split(' ').length < 2) return fail('Informe o nome completo.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('E-mail inválido.');
    if (body.email2 !== undefined && String(body.email2).trim().toLowerCase() !== email) return fail('Os dois e-mails não são iguais. Confira a digitação.');
    if (!cpfValido(cpf)) return fail('CPF inválido.');
    if (tel.length < 10 || tel.length > 11) return fail('Telefone inválido (com DDD).');
    if (body.aceite !== true) return fail(`Para ${reserva ? 'reservar' : 'comprar'}, aceite os Termos de uso e a Política de privacidade.`);
    if (c.teste && !/@bizudoconcurseirox\.com\.br$/.test(email)) return fail('Ambiente de teste: use um e-mail @bizudoconcurseirox.com.br.');
    const ip = ipDe(req);
    if (ip) {
      const { count } = await db.from('cx_vendas_pedidos').select('id', { count: 'exact', head: true }).eq('ip', ip).gte('criado_em', new Date(Date.now() - 3600e3).toISOString());
      if ((count ?? 0) >= 8) return fail('Muitas tentativas a partir desta conexão. Tente de novo em uma hora.', 429);
    }
    // Um pedido em aberto (ou pago) por e-mail: quem já reservou usa o link que recebeu.
    // Um pedido em aberto (ou pago) por e-mail E por CPF: não duplica reserva.
    const ABERTO_OU_PAGO = ['reservado', 'pendente', 'pago', 'reembolso_solicitado'];
    const [{ data: porEmail }, { data: porCpf }] = await Promise.all([
      db.from('cx_vendas_pedidos').select('id,status,email').eq('teste', c.teste).in('status', ABERTO_OU_PAGO).eq('email', email).limit(1),
      db.from('cx_vendas_pedidos').select('id,status,email').eq('teste', c.teste).in('status', ABERTO_OU_PAGO).eq('cpf', cpf).limit(1),
    ]);
    const ja = porEmail?.length ? porEmail : porCpf;
    if (ja?.length && reserva && ja[0].status === 'reservado') {
      // reserva repetida não duplica: reenvia a confirmação existente (no máximo a cada 10 minutos) e avisa
      const { data: ex } = await db.from('cx_vendas_pedidos').select('*').eq('id', ja[0].id).single();
      if (!ex.reenvio_em || Date.now() - ms(ex.reenvio_em) > 600e3) { await db.from('cx_vendas_pedidos').update({ reenvio_em: new Date().toISOString() }).eq('id', ex.id); await emailReserva(db, ex, true); }
      const mesmoEmail = String(ex.email).toLowerCase() === email;
      return json({ ok: true, reserva: true, ja_existia: true, protocolo: mesmoEmail ? ex.protocolo : null, cobranca_inicio: VENDA.cobrancaInicio, pagar_ate: VENDA.reservaPagarAte,
        fornecedor: fornecedorTodo(), mensagem: mesmoEmail ? 'Este e-mail já tinha uma reserva: não criamos outra e reenviamos a confirmação.' : 'Este CPF já tem uma reserva com outro e-mail: não criamos outra e reenviamos a confirmação para o e-mail cadastrado nela.' });
    }
    if (ja?.length) {
      const pago = ['pago', 'reembolso_solicitado'].includes(ja[0].status);
      const qual = String(ja[0].email).toLowerCase() === email ? 'Este e-mail' : 'Este CPF';
      return fail(pago ? `${qual} já tem o plano anual. Entre na plataforma com a sua senha.`
        : `${qual} já tem uma reserva. O preço do pré-lançamento (12× de ${reais(VENDA.plano.parcelaCentavos)} ou ${reais(VENDA.plano.pixCentavos)} no Pix) está garantido: o link de pagamento chega por e-mail e vale de ${dataBR(VENDA.cobrancaInicio)} até ${dataBR(VENDA.reservaPagarAte)}.`, 409);
    }
    const novoId = crypto.randomUUID(), tkPlano = await tokenDe('r', novoId);
    const comum = { id: novoId, user_id: null, nome, email, cpf, telefone: tel, plano: VENDA.plano.id, teste: c.teste, token: await hashTk(tkPlano), token_expira: VENDA.reservaPagarAte, aceite_termos_em: new Date().toISOString(), aceite_versao: VENDA.termosVersao, ip, user_agent: (req.headers.get('user-agent') ?? '').slice(0, 300) };
    if (reserva) {
      const mkt = body.marketing === true;
      const { data: ped, error: pe } = await db.from('cx_vendas_pedidos').insert({ ...comum, status: 'reservado', origem: 'reserva', gateway: 'reserva', metodo: 'pix', valor_centavos: VENDA.plano.totalCentavos, parcelas: 1, preco_garantido: true, reservado_em: new Date().toISOString(), protocolo: protocolo(), marketing: mkt, marketing_em: mkt ? new Date().toISOString() : null, historico: [{ evento: 'reserva', em: new Date().toISOString() }] }).select('*').single();
      if (pe) return fail('Não foi possível registrar a reserva agora. Tente de novo em instantes.', 500);
      await emailReserva(db, ped);
      return json({ ok: true, reserva: true, protocolo: ped.protocolo, link: tkPlano, cobranca_inicio: VENDA.cobrancaInicio, pagar_ate: VENDA.reservaPagarAte, fornecedor: fornecedorTodo() });
    }
    const preco = precoPara('publico', agora), gateway = of.pagamento as string;
    const { data: ped, error: pe } = await db.from('cx_vendas_pedidos').insert({ ...comum, origem: 'publico', status: 'pendente', gateway, metodo: gateway === 'link' ? 'link' : metodo, valor_centavos: metodo === 'pix' ? preco.pixCentavos : preco.totalCentavos, parcelas: metodo === 'cartao' ? preco.parcelas : 1, historico: [{ evento: 'criado', em: new Date().toISOString(), metodo }] }).select('*').single();
    if (pe) return fail('Não foi possível registrar o pedido: ' + pe.message, 500);
    try {
      const upd = await criarCobranca(ped, metodo, gateway, preco);
      await db.from('cx_vendas_pedidos').update(upd).eq('id', ped.id);
      return json({ ...respostaCobranca(ped.id, metodo, gateway, upd), link: tkPlano });
    } catch (e) {
      await db.from('cx_vendas_pedidos').update({ status: 'recusado', historico: [...ped.historico, { evento: 'erro_gateway', em: new Date().toISOString(), erro: String((e as Error).message).slice(0, 300) }] }).eq('id', ped.id);
      console.error('checkout gateway', e);
      return fail('O meio de pagamento não respondeu. Nada foi cobrado. Tente de novo em alguns minutos.', 502);
    }
  }

  // Link pessoal do pedido (?r=): ver a reserva/pedido, pagar (a partir de 01/01) e cancelar a reserva.
  if (path === '/public/venda/pedido' && req.method === 'GET') {
    const p = await pedidoDoLink(db, q.get('r'));
    if (!p) return fail('Link inválido. Use o link que enviamos para o seu e-mail.', 404);
    return json({ pedido: pedidoPublico(p, agoraDe(c)), plano_nome: VENDA.plano.nome, emails: VENDA.emails });
  }
  if (path === '/public/venda/pagar' && req.method === 'POST') {
    const agora = agoraDe(c);
    const p = await pedidoDoLink(db, body.r);
    if (!p) return fail('Link inválido. Use o link que enviamos para o seu e-mail.', 404);
    const publico = `O plano anual segue disponível pelo preço atual em ${VENDA.site.replace('https://', '')}/reserva.`;
    // Link pessoal: só a pessoa do registro paga por ele. Sem revelar nada do registro a quem não confere.
    if (p.status === 'lista_espera' && !p.cpf) {
      // lista de espera: o registro só tem e-mail; a pessoa confirma o e-mail e informa os dados na primeira vez
      if (String(body.email ?? '').trim().toLowerCase() !== String(p.email).toLowerCase()) return fail('Os dados não conferem com o registro deste link. O link é pessoal. ' + publico, 403);
    } else if (!cpfConfere(p, body.cpf)) return fail('O CPF não confere com o da reserva. O link é pessoal: só a pessoa do registro pode pagar por ele. ' + publico, 403);
    if (!ABERTOS.includes(p.status)) return fail(p.status === 'pago' ? 'Este pedido já está pago.' : 'Este pedido não pode mais ser pago.', 409);
    if (linkVencido(p, agora)) return fail(`Este link venceu em ${dataBR(p.token_expira)}, sem cobrança. ${publico}`, 410);
    if (!cobrancaAberta(agora)) return fail(`A cobrança abre em ${dataBR(VENDA.cobrancaInicio)}. Seu preço está garantido até ${dataBR(VENDA.reservaPagarAte)}.`, 409);
    const gateway = modoPagamento(c.teste);
    if (gateway === 'indisponivel') return fail('O pagamento ainda não está disponível. Seu preço continua garantido até ' + dataBR(VENDA.reservaPagarAte) + '. Avisamos por e-mail quando abrir.', 503);
    if (p.status === 'lista_espera' && !p.cpf) {
      const nome = String(body.nome ?? '').trim().replace(/\s+/g, ' ').slice(0, 120), cpf = so(body.cpf), tel = so(body.telefone);
      if (nome.split(' ').length < 2) return fail('Informe o nome completo.');
      if (!cpfValido(cpf)) return fail('CPF inválido.');
      if (tel.length < 10 || tel.length > 11) return fail('Telefone inválido (com DDD).');
      if (body.aceite !== true) return fail('Para pagar, aceite os Termos de uso e a Política de privacidade.');
      const { data: outro } = await db.from('cx_vendas_pedidos').select('id').eq('teste', c.teste).eq('cpf', cpf).in('status', ['pago', 'reembolso_solicitado']).limit(1);
      if (outro?.length) return fail('Este CPF já tem o plano anual. Entre na plataforma com a sua senha.', 409);
      const dados = { nome, cpf, telefone: tel, aceite_termos_em: new Date().toISOString(), aceite_versao: VENDA.termosVersao };
      await db.from('cx_vendas_pedidos').update(dados).eq('id', p.id);
      Object.assign(p, dados);
    }
    const metodo: 'pix' | 'cartao' = body.metodo === 'cartao' ? 'cartao' : 'pix';
    const preco = precoPara(p.origem, agora);
    // idempotência: a mesma forma de pagamento com cobrança ainda válida devolve a MESMA cobrança (não cria outra)
    const pixValido = metodo === 'pix' && p.pix_copia_cola && (!p.pix_expira_em || ms(p.pix_expira_em) > agora);
    if (p.status === 'pendente' && p.gateway === gateway && p.metodo === metodo && p.gateway_ref && (pixValido || (metodo === 'cartao' && p.invoice_url) || gateway === 'simulado'))
      return json({ ...respostaCobranca(p.id, metodo, gateway, p), reaproveitada: true });
    try {
      await cancelarCobrancaAnterior(p); // trocou a forma de pagamento: a anterior é cancelada no Asaas
      const upd = await criarCobranca(p, metodo, gateway, preco);
      upd.historico = [...(p.historico ?? []), { evento: 'cobranca_criada', em: new Date().toISOString(), metodo, valor: upd.valor_centavos }];
      await db.from('cx_vendas_pedidos').update(upd).eq('id', p.id);
      return json(respostaCobranca(p.id, metodo, gateway, upd));
    } catch (e) {
      console.error('pagar', e);
      return fail('O meio de pagamento não respondeu. Nada foi cobrado. Tente de novo em alguns minutos.', 502);
    }
  }
  if (path === '/public/venda/cancelar' && req.method === 'POST') {
    const p = await pedidoDoLink(db, body.r);
    if (!p) return fail('Link inválido.', 404);
    if (!cpfConfere(p, body.cpf)) return fail('O CPF não confere com o da reserva.', 403);
    if (p.status !== 'reservado') return fail('Só a reserva (antes do pagamento) é cancelada por aqui. Para uma compra paga, use “Desistir da compra” em Minha conta ou escreva para ' + VENDA.emails.financeiro + '.', 409);
    await db.from('cx_vendas_pedidos').update({ status: 'cancelado', historico: [...(p.historico ?? []), { evento: 'reserva_cancelada', em: new Date().toISOString() }] }).eq('id', p.id);
    return json({ ok: true, mensagem: 'Reserva cancelada. Nada foi cobrado.' });
  }
  // Link do comprovante (?senha=): cria a senha da conta e já entra. Vale 7 dias e uma vez só.
  if (path === '/public/venda/criar-senha' && (req.method === 'POST' || req.method === 'GET')) {
    const t = String((req.method === 'GET' ? q.get('t') : body.t) ?? '');
    if (!/^[0-9a-f]{64}$/.test(t)) return fail('Link inválido.', 404);
    const { data: p } = await db.from('cx_vendas_pedidos').select('*').eq('senha_token', await hashTk(t)).maybeSingle();
    if (!p || !p.user_id || p.status !== 'pago') return fail('Este link não é mais válido. Se você já criou a senha, entre normalmente; se não, use “Esqueci minha senha”.', 404);
    if (p.senha_token_expira && Date.now() > ms(p.senha_token_expira)) return fail('Este link venceu. Use “Esqueci minha senha” na tela de entrada com o e-mail da compra.', 410);
    if (req.method === 'GET') return json({ ok: true, nome: String(p.nome).split(' ')[0], email: p.email });
    const senha = String(body.senha ?? '');
    if (senha.length < 8) return fail('A senha deve ter no mínimo 8 caracteres.');
    const { error } = await db.auth.admin.updateUserById(p.user_id, { password: senha });
    if (error) return fail('Não foi possível salvar a senha agora. Tente de novo.', 500);
    await db.from('cx_vendas_pedidos').update({ senha_token: null, senha_definida_em: new Date().toISOString() }).eq('id', p.id);
    const { data: lg } = await c.anon().auth.signInWithPassword({ email: p.email, password: senha });
    if (lg?.session) c.setSession(lg.session);
    return json({ ok: true, entrou: !!lg?.session });
  }

  // Webhook do Asaas: valida o token, registra todo evento, processa uma vez só.
  if (path === '/public/venda/webhook/asaas' && req.method === 'POST') {
    const tk = req.headers.get('asaas-access-token') ?? '';
    // token de autenticação que o Asaas manda no cabeçalho "asaas-access-token" (configurado no cadastro do webhook).
    // Só a cópia de teste aceita um token fixo de teste, e só enquanto não houver token real configurado.
    // cópia de teste: token do webhook do SANDBOX; sem sandbox configurado, um token fixo só para o teste simulado.
    const tokenEsperado = c.teste ? (env('ASAAS_SANDBOX_WEBHOOK_TOKEN') || (env('ASAAS_SANDBOX_API_KEY') ? '' : 'token-de-teste-do-webhook-bizu')) : env('ASAAS_WEBHOOK_TOKEN');
    if (!iguais(tk, tokenEsperado)) {
      await db.from('cx_vendas_eventos').insert({ gateway: 'asaas', evento_id: 'invalido-' + crypto.randomUUID(), tipo: String(body?.event ?? '?').slice(0, 60), classe: 'token_invalido', resultado: 'recusado_token' });
      return fail('não autorizado', 401);
    }
    const ev = String(body?.event ?? ''), pg = body?.payment ?? {};
    const pedido = typeof pg.externalReference === 'string' && /^[0-9a-f-]{36}$/.test(pg.externalReference) ? pg.externalReference : null;
    const id = String(body?.id ?? `${ev}:${pg.id ?? ''}`);
    const classe = classeAsaas(ev);
    const { data: pd } = pedido ? await db.from('cx_vendas_pedidos').select('id,teste,gateway,gateway_cliente,gateway_ref,gateway_parcelamento,valor_centavos,parcelas,metodo,status').eq('id', pedido).maybeSingle() : { data: null };
    // a cópia de teste nunca mexe em pedido de produção, e vice-versa
    if (pd && pd.teste !== c.teste) {
      await db.from('cx_vendas_eventos').insert({ gateway: 'asaas', evento_id: 'amb-' + id, tipo: ev, classe: 'outro_ambiente', resultado: 'ignorado_outro_ambiente' }).then(() => {}, () => {});
      return json({ ok: true, resultado: 'ignorado' });
    }
    if (classe === 'pago' && pd) {
      // pagamento só libera se bater com o pedido: cobrança criada por nós, cliente do Asaas (CPF/e-mail do registro) e valor
      const valorPago = Math.round(Number(pg.value ?? 0) * 100);
      const esperado = pd.metodo === 'cartao' && pd.parcelas > 1 ? Math.round(pd.valor_centavos / pd.parcelas) : pd.valor_centavos;
      const cobrancaNossa = pd.gateway !== 'asaas' || (pg.id && pg.id === pd.gateway_ref) || (pg.installment && pg.installment === pd.gateway_parcelamento);
      const motivo = !cobrancaNossa ? `cobrança ${String(pg.id ?? '?')} não é a cobrança ativa do pedido`
        : pd.gateway_cliente && pg.customer && pg.customer !== pd.gateway_cliente ? `cliente do pagamento (${pg.customer}) diferente do cliente do registro (CPF/e-mail)`
          : pd.gateway === 'asaas' && !pg.customer ? 'pagamento sem cliente identificado'
            : Math.abs(valorPago - esperado) > 1 ? `valor pago ${valorPago} centavos, esperado ${esperado}`
              : !['pendente', 'recusado', 'expirado', 'pago'].includes(pd.status) ? `pagamento recebido com o pedido em "${pd.status}"` : null;
      if (motivo) {
        const { error: ee } = await db.from('cx_vendas_eventos').insert({ gateway: 'asaas', evento_id: id, tipo: ev, classe: 'conferencia', pedido_id: pedido, payload: body, resultado: 'conferencia_manual: ' + motivo });
        if (!ee) await db.from('cx_vendas_pedidos').update({ conferencia_motivo: motivo, conferencia_em: new Date().toISOString() }).eq('id', pedido);
        return json({ ok: true, resultado: ee ? 'duplicado' : 'conferencia_manual' });
      }
    }
    try { const r = await processarEvento(db, 'asaas', id, ev, classe, pedido, body); return json({ ok: true, resultado: r?.resultado }); }
    catch (e) { console.error('webhook', e); return fail('erro ao processar', 500); } // 500 = o Asaas reenvia depois
  }

  // Agendador (idempotente, sem dados na resposta; pode rodar quantas vezes for preciso):
  //  • em 01/01: avisa uma vez cada reserva de que a cobrança abriu (com o link de pagamento);
  //  • quando o acesso começa: boas-vindas uma vez para cada compra paga.
  if (path === '/public/venda/cron/liberacao' && (req.method === 'POST' || req.method === 'GET')) {
    const agora = c.teste ? agoraDe(c) : Date.now(); let avisos = 0, enviados = 0, lembretes = 0, expiradas = 0;
    const pagOk = modoPagamento(c.teste) !== 'indisponivel';
    // nunca manda link quebrado: sem meio de pagamento funcionando, o aviso "a cobrança abriu" espera
    if (cobrancaAberta(agora) && pagOk && agora <= ms(VENDA.reservaPagarAte)) {
      const { data: rs } = await db.from('cx_vendas_pedidos').select('*').eq('status', 'reservado').eq('origem', 'reserva').is('aviso_cobranca_em', null).eq('teste', c.teste).limit(500);
      for (const p of rs ?? []) {
        const { data: m } = await db.from('cx_vendas_pedidos').update({ aviso_cobranca_em: new Date().toISOString() }).eq('id', p.id).is('aviso_cobranca_em', null).select('id');
        if (m?.length) { await emailCobrancaAberta(db, p); avisos++; }
      }
    }
    const { data: ps } = await db.from('cx_vendas_pedidos').select('*').eq('status', 'pago').is('liberacao_email_em', null).lte('acesso_inicio', new Date(agora).toISOString()).eq('teste', c.teste).limit(200);
    for (const p of ps ?? []) {
      const { data: m } = await db.from('cx_vendas_pedidos').update({ liberacao_email_em: new Date().toISOString() }).eq('id', p.id).is('liberacao_email_em', null).select('id');
      if (m?.length) { await emailLiberacao(db, p); enviados++; }
    }
    // lembrete 2 dias antes do fim do prazo (uma vez)
    if (pagOk && agora >= ms(VENDA.reservaPagarAte) - 2 * 86400e3 && agora <= ms(VENDA.reservaPagarAte)) {
      const { data: ls } = await db.from('cx_vendas_pedidos').select('*').in('status', ['reservado', 'pendente', 'expirado', 'recusado']).eq('origem', 'reserva').is('lembrete_em', null).eq('teste', c.teste).limit(500);
      for (const p of ls ?? []) {
        const { data: m } = await db.from('cx_vendas_pedidos').update({ lembrete_em: new Date().toISOString() }).eq('id', p.id).is('lembrete_em', null).select('id');
        if (m?.length) { await emailLembrete(db, p); lembretes++; }
      }
    }
    // fim do prazo: reserva não paga expira (sem multa, sem cobrança) e a pessoa é avisada uma vez
    if (agora > ms(VENDA.reservaPagarAte)) {
      // lista de espera: o link vence sem aviso (nenhuma notificação automática para a lista)
      await db.from('cx_vendas_pedidos').update({ status: 'expirado' }).eq('origem', 'lista_espera').in('status', ['lista_espera', 'pendente', 'recusado']).eq('teste', c.teste);
      const { data: es } = await db.from('cx_vendas_pedidos').select('*').in('status', ['reservado', 'pendente', 'recusado', 'expirado']).eq('origem', 'reserva').is('expiracao_email_em', null).eq('teste', c.teste).limit(500);
      for (const p of es ?? []) {
        const { data: m } = await db.from('cx_vendas_pedidos').update({ status: 'expirado', expiracao_email_em: new Date().toISOString() }).eq('id', p.id).is('expiracao_email_em', null).in('status', ['reservado', 'pendente', 'recusado', 'expirado']).select('id');
        if (m?.length) { await emailExpiracao(db, p); expiradas++; }
      }
    }
    return json({ ok: true, avisos_cobranca: avisos, enviados, lembretes, expiradas, pagamento: pagOk ? 'ok' : 'indisponivel' });
  }
  return fail('Rota não encontrada', 404);
}

// Nomes de estado da conciliação (o banco usa nomes internos equivalentes).
const ESTADO: Record<string, string> = { reservado: 'reservado', lista_espera: 'lista_espera', pendente: 'aguardando_pagamento', pago: 'pago', reembolsado: 'reembolsado', reembolso_solicitado: 'reembolso_solicitado', contestado: 'chargeback', expirado: 'expirado', recusado: 'recusado', cancelado: 'cancelado' };
// Rotas com sessão (aluno pagante, Central). Devolve null se não for de venda.
export async function rotasAlunoVenda(c: Ctx & { uid: string; admin: boolean }): Promise<Response | null> {
  const { path, req, body, db, json, fail, uid } = c;
  if (!path.startsWith('/venda/') && !path.startsWith('/admin/vendas')) return null;
  TESTE = c.teste;
  await Promise.all([carregarFornecedor(db), carregarTrava(db)]);
  if (path === '/venda/minhas-compras' && req.method === 'GET') {
    const agora = agoraDe(c);
    const { data } = await db.from('cx_vendas_pedidos').select('*').eq('user_id', uid).order('criado_em', { ascending: false }).limit(10);
    const compras = (data ?? []).map((p: any) => ({ ...pedidoPublico(p, agora), arrependimento_ate: p.pago_em ? arrependimentoAte(liberacaoDo(p)) : null }));
    return json({ compras, plano_nome: VENDA.plano.nome, emails: VENDA.emails, cobranca_inicio: VENDA.cobrancaInicio, cobranca_aberta: cobrancaAberta(agora), reserva_pagar_ate: VENDA.reservaPagarAte, agora: new Date(agora).toISOString() });
  }
  // Arrependimento (art. 49 do CDC): até 7 dias corridos da liberação. Cancela o acesso e devolve tudo.
  if (path === '/venda/arrependimento' && req.method === 'POST') {
    const { data: p } = await db.from('cx_vendas_pedidos').select('*').eq('user_id', uid).in('status', ['pago', 'reembolso_solicitado']).order('criado_em', { ascending: false }).limit(1).maybeSingle();
    if (!p) return fail('Não há compra paga para cancelar.');
    const ate = arrependimentoAte(liberacaoDo(p));
    if (Date.now() > ms(ate)) return fail(`O prazo de arrependimento terminou em ${dataBR(ate)}. Para outros pedidos, escreva para ${VENDA.emails.financeiro}.`, 409);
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
    const r = await processarEvento(db, 'simulado', ev, 'SIMULADO_' + classe.toUpperCase(), classe, body.pedido_id ?? null, { simulado: true }, agoraDe(c));
    // no teste, devolve o link de criação de senha (em produção ele só vai por e-mail)
    const { data: p } = await db.from('cx_vendas_pedidos').select('senha_token').eq('id', body.pedido_id ?? '').maybeSingle();
    return json({ ok: true, ...r, senha_token: p?.senha_token ? await tokenDe('s', body.pedido_id) : null });
  }
  // Central: vendas
  if (path === '/admin/vendas' && req.method === 'GET') {
    if (!c.admin) return fail('Acesso restrito à administração', 403);
    const [{ data: ps }, { data: evs }, { data: ems }] = await Promise.all([
      // no ambiente de teste a Central mostra os links que iriam por e-mail (reserva/pagamento e criação de senha)
      db.from('cx_vendas_pedidos').select('id,origem,nome,email,cpf,telefone,metodo,gateway,gateway_ref,status,valor_centavos,parcelas,criado_em,reservado_em,pago_em,protocolo,teste,preco_garantido,senha_definida_em,aceite_termos_em,marketing,acesso_inicio,acesso_fim,conferencia_motivo,reembolsado_em,token,senha_token').eq('teste', c.teste).order('criado_em', { ascending: false }).limit(300),
      db.from('cx_vendas_eventos').select('id,gateway,evento_id,tipo,classe,pedido_id,recebido_em,resultado').order('id', { ascending: false }).limit(50),
      db.from('cx_emails_log').select('id,para,assunto,modelo,status,criado_em').order('id', { ascending: false }).limit(50),
    ]);
    const pagos = (ps ?? []).filter((p: any) => p.status === 'pago');
    // CPF e celular mascarados na Central (LGPD: o administrador não precisa do número inteiro)
    for (const p of ps ?? []) {
      p.cpf = mascCpf(p.cpf); p.telefone = mascTel(p.telefone);
      p.estado = ESTADO[p.status] ?? p.status;
      // no ambiente de teste, a Central mostra os links que iriam por e-mail (calculados; o banco só tem o hash)
      if (c.teste) { p.token = p.token ? await tokenDe('r', p.id) : null; p.senha_token = p.senha_token ? await tokenDe('s', p.id) : null; } else { delete p.token; delete p.senha_token; }
    }
    // situação da configuração (só sim/não; nenhum valor de chave sai daqui)
    const config = c.teste
      ? { ambiente: 'teste', asaas: env('ASAAS_SANDBOX_API_KEY') ? 'sandbox' : 'simulado', webhook_token: !!env('ASAAS_SANDBOX_WEBHOOK_TOKEN'), resend: !!env('RESEND_API_KEY') }
      : { ambiente: 'producao', asaas: env('ASAAS_API_KEY') ? (env('ASAAS_AMBIENTE') === 'producao' ? 'producao' : 'chave_sem_ASAAS_AMBIENTE_producao') : 'sem_chave', webhook_token: !!env('ASAAS_WEBHOOK_TOKEN'), resend: !!env('RESEND_API_KEY'), cobranca_real_liberada: TRAVA.liberada };
    return json({ config, pedidos: ps ?? [], eventos: evs ?? [], emails: ems ?? [], resumo: { pedidos: ps?.length ?? 0, reservas: (ps ?? []).filter((p: any) => p.status === 'reservado').length, pagos: pagos.length, receita_centavos: pagos.reduce((s: number, p: any) => s + p.valor_centavos, 0) }, oferta: ofertaPublica(agoraDe(c), c.teste) });
  }
  if (path === '/admin/vendas/acao' && req.method === 'POST') {
    if (!c.admin) return fail('Acesso restrito à administração', 403);
    // Lista de espera: um pedido por registro, com link pessoal travado (hash no banco, vence em 10/01 23h59).
    // NÃO envia nada. Na cópia de teste, só registros de e-mail da equipe (e os links voltam na resposta).
    if (body.acao === 'gerar_lista') {
      const { data: le } = await db.from('cx_lista_espera').select('id,nome,email');
      const alvo = (le ?? []).filter((r: any) => c.teste ? /@bizudoconcurseirox\.com\.br$/i.test(r.email) : !/@bizudoconcurseirox\.com\.br$/i.test(r.email));
      const criados: any[] = [];
      for (const r of alvo) {
        const novoId = crypto.randomUUID(), tk = await tokenDe('r', novoId);
        const { error } = await db.from('cx_vendas_pedidos').insert({ id: novoId, lista_espera_id: r.id, origem: 'lista_espera', status: 'lista_espera', gateway: 'reserva', metodo: 'pix', nome: String(r.nome ?? '').trim(), email: String(r.email).trim().toLowerCase(), cpf: '', telefone: '', plano: VENDA.plano.id, valor_centavos: VENDA.planoLista.totalCentavos, parcelas: 1, teste: c.teste, token: await hashTk(tk), token_expira: VENDA.reservaPagarAte, protocolo: protocolo(), historico: [{ evento: 'lista_espera', em: new Date().toISOString() }] });
        if (!error) criados.push(c.teste ? { email: r.email, link: tk } : { email: mascEmail(r.email) });
      }
      return json({ ok: true, criados: criados.length, ja_existiam: alvo.length - criados.length, links: c.teste ? criados : undefined });
    }
    // Envio do link para a lista de espera: só depois da liberação da cobrança real (reauditoria) e com o e-mail funcionando.
    if (body.acao === 'enviar_lista') {
      if (!c.teste && !TRAVA.liberada) return fail('Bloqueado: a cobrança real ainda não foi liberada (reauditoria). Nada foi enviado.', 409);
      if (!env('RESEND_API_KEY')) return fail('Bloqueado: o envio de e-mail (Resend) não está configurado. Nada foi enviado.', 409);
      const { data: ls } = await db.from('cx_vendas_pedidos').select('*').eq('origem', 'lista_espera').eq('status', 'lista_espera').is('aviso_cobranca_em', null).eq('teste', c.teste);
      let n = 0;
      for (const p of ls ?? []) {
        const { data: m } = await db.from('cx_vendas_pedidos').update({ aviso_cobranca_em: new Date().toISOString() }).eq('id', p.id).is('aviso_cobranca_em', null).select('id');
        if (m?.length) { await emailLista(db, p); n++; }
      }
      return json({ ok: true, enviados: n });
    }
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
