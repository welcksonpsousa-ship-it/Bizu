// Camada única de IA do Bizu do Concurseiro X.
// - Vários provedores (Anthropic, OpenAI, Google Gemini); as chaves ficam só nos segredos da função.
// - Cada funcionalidade tem sua lista de modelos em ordem de preferência; se um falhar, tenta o próximo.
// - Limite diário por aluno e orçamento diário opcional; todo uso é registrado em cx_ia_uso.
//
// Configuração (segredos da Edge Function):
//   GEMINI_API_KEY, GROQ_API_KEY (os dois grátis), ANTHROPIC_API_KEY, OPENAI_API_KEY (pagos)   → ativam cada provedor (basta um)
//   IA_CHATX   = "anthropic:claude-haiku-5-5,openai:gpt-4o-mini"   (opcional; ordem de preferência)
//   IA_REDACAO = "anthropic:claude-sonnet-5-5,openai:gpt-4o"       (opcional)
//   IA_LIMITE_CHATX (padrão 10/dia), IA_LIMITE_REDACAO (padrão 1/semana), IA_LIMITE_EXPLICAR (padrão 5/dia)  → por aluno (horário de Brasília)
//   IA_EXPLICAR = "gemini:gemini-flash-lite-latest,anthropic:claude-haiku-5-5"  (opcional; ordem de preferência da função "explicar")
//   IA_PRECOS = {"claude-haiku-5-5":[1,5]}  → US$ por milhão de tokens [entrada, saída], para estimar custo (opcional)
//   IA_ORCAMENTO_DIA_USD = 5   → para todas as chamadas do dia quando o custo estimado atingir o valor (opcional)

export type Funcao = 'chatx' | 'redacao' | 'transcricao' | 'explicar';
type Provedor = 'anthropic' | 'openai' | 'gemini' | 'groq';

const CHAVE: Record<Provedor, string> = { anthropic: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY', gemini: 'GEMINI_API_KEY', groq: 'GROQ_API_KEY' };
// Modelos padrão: rápido e barato para conversa; mais capaz para corrigir redação.
const PADRAO: Record<Funcao, [Provedor, string][]> = {
  // Tudo grátis por padrão: Gemini Flash-Lite primeiro e, se ele falhar ou atingir o limite do dia, o Groq (os Llama foram aposentados por ele em ago/2026; hoje: gpt-oss).
  // Os modelos pagos (Claude, OpenAI) ficam no fim e só são usados se você colocar a chave deles.
  // Gemini primeiro (tem plano grátis). Em nov/2026 o plano grátis respondia só no "Flash-Lite": os Flash (latest, 3.8, 3.6)
  // davam "alta demanda" (503). Por isso o Lite vai primeiro (respostas em ~3 s) e os Flash ficam de reserva.
  // Nome inexistente responde 404 em ~0,1 s e o próximo é tentado. (O 2.5 Flash foi aposentado pelo Google.)
  chatx: [['gemini', 'gemini-flash-lite-latest'], ['groq', 'openai/gpt-oss-120b'], ['groq', 'openai/gpt-oss-20b'], ['gemini', 'gemini-flash-latest'], ['gemini', 'gemini-3.8-flash'], ['gemini', 'gemini-3.6-flash'], ['anthropic', 'claude-haiku-5-5'], ['openai', 'gpt-4o-mini']],
  // Redação: Gemini Flash primeiro (cabe no plano grátis do Google); os outros só entram se ele falhar.
  redacao: [['gemini', 'gemini-flash-lite-latest'], ['groq', 'openai/gpt-oss-120b'], ['groq', 'openai/gpt-oss-20b'], ['gemini', 'gemini-flash-latest'], ['gemini', 'gemini-3.8-flash'], ['gemini', 'gemini-3.6-flash'], ['anthropic', 'claude-sonnet-5-5'], ['openai', 'gpt-4o']],
  // "Explicar por que errei": explicação curta a partir dos dados da questão (comentário, lei, jurisprudência). Mesma ordem do Chat X.
  explicar: [['gemini', 'gemini-flash-lite-latest'], ['groq', 'openai/gpt-oss-120b'], ['groq', 'openai/gpt-oss-20b'], ['gemini', 'gemini-flash-latest'], ['gemini', 'gemini-3.8-flash'], ['gemini', 'gemini-3.6-flash'], ['anthropic', 'claude-haiku-5-5'], ['openai', 'gpt-4o-mini']],
  // Transcrição de redação manuscrita (foto ou PDF escaneado): modelos com visão, do mais barato ao mais caro.
  transcricao: [['gemini', 'gemini-flash-lite-latest'], ['gemini', 'gemini-flash-latest'], ['gemini', 'gemini-3.8-flash'], ['gemini', 'gemini-3.6-flash'], ['anthropic', 'claude-haiku-5-5'], ['openai', 'gpt-4o-mini']],
};
// Chat X: por dia. Redação: por SEMANA (segunda a domingo, horário de Brasília).
const LIMITE_PADRAO: Record<Funcao, number> = { chatx: 10, redacao: 1, transcricao: 5, explicar: 5 };
const PERIODO: Record<Funcao, 'dia' | 'semana'> = { chatx: 'dia', redacao: 'semana', transcricao: 'semana', explicar: 'dia' };
const NOME: Record<Provedor, string> = { anthropic: 'Anthropic (Claude)', openai: 'OpenAI', gemini: 'Google Gemini', groq: 'Groq (grátis)' };

const env = (k: string) => (Deno.env.get(k) ?? '').trim();
export const provedorAtivo = (p: Provedor) => !!env(CHAVE[p]);

function cadeia(f: Funcao): [Provedor, string][] {
  const cfg = env('IA_' + f.toUpperCase());
  let lista: [Provedor, string][] = PADRAO[f];
  if (cfg) {
    lista = cfg.split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
      const [p, ...m] = x.split(':'); return [p as Provedor, m.join(':')] as [Provedor, string];
    }).filter(([p, m]) => (p in CHAVE) && !!m);
  } else if (f === 'chatx' && env('CHATX_MODEL')) {
    lista = [['anthropic', env('CHATX_MODEL')], ...PADRAO.chatx.slice(1)];
  }
  return lista.filter(([p]) => provedorAtivo(p));
}
export const iaDisponivel = (f: Funcao) => cadeia(f).length > 0;
// Diagnóstico do admin: uma chamada mínima a cada modelo configurado em qualquer função (sem registrar uso de aluno).
export async function iaTestar() {
  const vistos = new Set<string>(); const alvos: [Provedor, string][] = [];
  for (const f of Object.keys(PADRAO) as Funcao[]) for (const [p, m] of cadeia(f)) { const k = p + ':' + m; if (!vistos.has(k)) { vistos.add(k); alvos.push([p, m]); } }
  return await Promise.all(alvos.map(async ([p, m]) => {
    const t0 = Date.now();
    try {
      const r = await chamar(p, m, { system: 'Responda somente com a palavra OK.', mensagens: [{ role: 'user', content: 'Diga OK.' }], maxTokens: 256, timeoutMs: 20000 });
      return { provedor: p, modelo: m, ok: !!r.texto, ms: Date.now() - t0, resposta: r.texto.slice(0, 40), erro: r.texto ? null : 'resposta vazia' };
    } catch (e) {
      return { provedor: p, modelo: m, ok: false, ms: Date.now() - t0, resposta: null as string | null, erro: String((e as Error)?.message ?? e).replace(/\s+/g, ' ').slice(0, 220) };
    }
  }));
}
export function iaStatus() {
  return {
    provedores: (Object.keys(CHAVE) as Provedor[]).map((p) => ({ id: p, nome: NOME[p], ativo: provedorAtivo(p) })),
    funcoes: (['chatx', 'redacao', 'transcricao', 'explicar'] as Funcao[]).map((f) => ({ funcao: f, disponivel: iaDisponivel(f), modelos: cadeia(f).map(([p, m]) => `${p}:${m}`), limite_aluno: limite(f), periodo: PERIODO[f] })),
    orcamento_dia_usd: Number(env('IA_ORCAMENTO_DIA_USD')) || null,
    precos_configurados: !!env('IA_PRECOS'),
  };
}
const limite = (f: Funcao) => Number(env('IA_LIMITE_' + f.toUpperCase())) || LIMITE_PADRAO[f];
// Quanto o aluno já usou de cada função de IA no período (dia ou semana, horário de Brasília).
// deno-lint-ignore no-explicit-any
export async function iaUsoAluno(db: any, uid: string) {
  return await Promise.all((['chatx', 'redacao', 'transcricao', 'explicar'] as Funcao[]).map(async (f) => {
    const { count } = await db.from('cx_ia_uso').select('id', { count: 'exact', head: true }).eq('user_id', uid).eq('funcao', f).eq('ok', true).gte('criado_em', inicioDoPeriodoBR(f));
    return { funcao: f, usado: count ?? 0, limite: limite(f), periodo: PERIODO[f], disponivel: iaDisponivel(f) };
  }));
}
function inicioDoPeriodoBR(f: Funcao) {
  const base = new Date(Date.now() - 3 * 3600e3); base.setUTCHours(0, 0, 0, 0);
  if (PERIODO[f] === 'semana') base.setUTCDate(base.getUTCDate() - ((base.getUTCDay() + 6) % 7)); // volta até a segunda-feira
  return new Date(base.getTime() + 3 * 3600e3).toISOString();
}
function inicioDoDiaBR() { const agora = Date.now() - 3 * 3600e3; const d = new Date(agora); d.setUTCHours(0, 0, 0, 0); return new Date(d.getTime() + 3 * 3600e3).toISOString(); }
function custo(modelo: string, tin = 0, tout = 0): number | null {
  try { const t = JSON.parse(env('IA_PRECOS') || '{}'); const p = t[modelo]; if (!Array.isArray(p)) return null; return Math.round(((tin * p[0] + tout * p[1]) / 1e6) * 1e5) / 1e5; } catch { return null; }
}

type Msg = { role: 'user' | 'assistant'; content: string };
// anexos: imagens (JPEG/PNG/WEBP) ou PDF em base64, enviados junto com a última mensagem do aluno.
export type Anexo = { mime: string; base64: string };
type Pedido = { system: string; mensagens: Msg[]; maxTokens?: number; json?: boolean; timeoutMs?: number; orcamentoMs?: number; anexos?: Anexo[] };
// Modelo que estourou o tempo fica fora da fila por 10 minutos (nesta instância): o próximo da cadeia responde sem esperar de novo.
const LENTO: Record<string, number> = {};
type Resposta = { texto: string; tin?: number; tout?: number };

// Monta as mensagens no formato de cada provedor, com os anexos (se houver) na última mensagem do aluno.
// deno-lint-ignore no-explicit-any
function comAnexos(r: Pedido, bloco: (a: Anexo) => any, texto: (t: string) => any): any[] {
  if (!r.anexos?.length) return r.mensagens;
  return r.mensagens.map((m, i) => (i === r.mensagens.length - 1 ? { role: m.role, content: [...r.anexos!.map(bloco), texto(m.content)] } : m));
}
async function chamar(p: Provedor, modelo: string, r: Pedido): Promise<Resposta> {
  const key = env(CHAVE[p]); const sinal = AbortSignal.timeout(r.timeoutMs ?? 30000); const max = r.maxTokens ?? 800;
  if (p === 'anthropic') {
    const resp = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: sinal, headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: modelo, max_tokens: max, system: r.system, messages: comAnexos(r, (a) => a.mime === 'application/pdf'
        ? { type: 'document', source: { type: 'base64', media_type: a.mime, data: a.base64 } }
        : { type: 'image', source: { type: 'base64', media_type: a.mime, data: a.base64 } }, (t) => ({ type: 'text', text: t })) }) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${(await resp.text()).replace(/\s+/g, ' ').slice(0, 400)}`);
    const j = await resp.json();
    return { texto: (j.content ?? []).map((c: any) => c.text ?? '').join('').trim(), tin: j.usage?.input_tokens, tout: j.usage?.output_tokens };
  }
  if (p === 'openai' || p === 'groq') {
    if ((r.anexos ?? []).some((a) => a.mime === 'application/pdf')) throw new Error('PDF não suportado neste provedor');
    if (p === 'groq' && r.anexos?.length) throw new Error('Imagem não suportada neste provedor');
    const resp = await fetch(p === 'groq' ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://api.openai.com/v1/chat/completions', { method: 'POST', signal: sinal, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
      body: JSON.stringify({ model: modelo, max_completion_tokens: max, ...(p === 'groq' && modelo.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {}), messages: [{ role: 'system', content: r.system }, ...comAnexos(r, (a) => ({ type: 'image_url', image_url: { url: `data:${a.mime};base64,${a.base64}` } }), (t) => ({ type: 'text', text: t }))], ...(r.json ? { response_format: { type: 'json_object' } } : {}) }) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${(await resp.text()).replace(/\s+/g, ' ').slice(0, 400)}`);
    const j = await resp.json();
    return { texto: String(j.choices?.[0]?.message?.content ?? '').trim(), tin: j.usage?.prompt_tokens, tout: j.usage?.completion_tokens };
  }
  const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`, { method: 'POST', signal: sinal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: r.system }] }, contents: r.mensagens.map((m, i) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }, ...(i === r.mensagens.length - 1 ? (r.anexos ?? []).map((a) => ({ inlineData: { mimeType: a.mime, data: a.base64 } })) : [])] })),
      generationConfig: { maxOutputTokens: max, ...(r.json ? { responseMimeType: 'application/json' } : {}) } }) });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${(await resp.text()).replace(/\s+/g, ' ').slice(0, 400)}`);
  const j = await resp.json();
  return { texto: (j.candidates?.[0]?.content?.parts ?? []).map((x: any) => x.text ?? '').join('').trim(), tin: j.usageMetadata?.promptTokenCount, tout: j.usageMetadata?.candidatesTokenCount };
}

export type ResultadoIA = { ok: true; texto: string; provedor: string; modelo: string } | { ok: false; motivo: 'sem_provedor' | 'limite' | 'orcamento' | 'falha'; mensagem: string };

// deno-lint-ignore no-explicit-any
export async function iaGerar(db: any, uid: string | null, f: Funcao, r: Pedido): Promise<ResultadoIA> {
  const lista = cadeia(f);
  if (!lista.length) return { ok: false, motivo: 'sem_provedor', mensagem: 'Nenhum modelo de IA está configurado no servidor para esta função.' };
  const desde = inicioDoDiaBR();
  if (uid) {
    const { count } = await db.from('cx_ia_uso').select('id', { count: 'exact', head: true }).eq('user_id', uid).eq('funcao', f).eq('ok', true).gte('criado_em', inicioDoPeriodoBR(f));
    if ((count ?? 0) >= limite(f)) return { ok: false, motivo: 'limite', mensagem: PERIODO[f] === 'semana'
      ? `Você já usou ${limite(f)} ${f === 'transcricao' ? 'leitura(s) de redação' : 'correção(ões)'} nesta semana. O limite renova na segunda-feira.`
      : `Você atingiu o limite de ${limite(f)} ${f === 'explicar' ? 'explicação(ões) por IA' : 'mensagem(ns)'} de hoje. Renova à meia-noite.` };
  }
  const orc = Number(env('IA_ORCAMENTO_DIA_USD'));
  if (orc > 0) {
    const { data } = await db.from('cx_ia_uso').select('custo_usd').gte('criado_em', desde).not('custo_usd', 'is', null).limit(5000);
    const gasto = (data ?? []).reduce((s: number, x: any) => s + Number(x.custo_usd || 0), 0);
    if (gasto >= orc) return { ok: false, motivo: 'orcamento', mensagem: 'O orçamento diário de IA da plataforma foi atingido. Tente novamente amanhã.' };
  }
  // Ordem da cadeia mantida (Gemini → Groq → ...). Cada modelo tem um tempo máximo e a pergunta inteira tem um orçamento:
  // um modelo lento não trava a resposta; passa para o próximo. Timeout não é repetido (só 429/500/503, se houver tempo).
  const inicio = Date.now(); const orcT = r.orcamentoMs ?? Math.max(30000, (r.timeoutMs ?? 30000) * 2);
  const ativos = lista.filter(([p, m]) => !(LENTO[p + ':' + m] > Date.now()));
  for (const [p, modelo] of (ativos.length ? ativos : lista)) {
    const resta = orcT - (Date.now() - inicio);
    if (resta < 4000) break;
    const t0 = Date.now(); const rr = { ...r, timeoutMs: Math.min(r.timeoutMs ?? 30000, resta) };
    try {
      let resp: Resposta;
      try { resp = await chamar(p, modelo, rr); }
      catch (e1) {
        const m1 = String((e1 as Error)?.message ?? e1);
        if (/timed out|timeout|aborted/i.test(m1)) LENTO[p + ':' + modelo] = Date.now() + 10 * 60000;
        if (!/HTTP (429|500|503)/.test(m1) || orcT - (Date.now() - inicio) < 8000) throw e1;
        await new Promise((ok) => setTimeout(ok, 1000));
        resp = await chamar(p, modelo, { ...r, timeoutMs: Math.min(r.timeoutMs ?? 30000, orcT - (Date.now() - inicio)) });
      }
      if (!resp.texto) throw new Error('resposta vazia');
      await db.from('cx_ia_uso').insert({ user_id: uid, funcao: f, provedor: p, modelo, ok: true, tokens_in: resp.tin ?? null, tokens_out: resp.tout ?? null, custo_usd: custo(modelo, resp.tin, resp.tout), ms: Date.now() - t0 });
      return { ok: true, texto: resp.texto, provedor: p, modelo };
    } catch (e) {
      await db.from('cx_ia_uso').insert({ user_id: uid, funcao: f, provedor: p, modelo, ok: false, erro: String((e as Error)?.message ?? e).slice(0, 500), ms: Date.now() - t0 });
    }
  }
  return { ok: false, motivo: 'falha', mensagem: 'O serviço de IA não respondeu agora. Tente novamente em alguns minutos.' };
}
