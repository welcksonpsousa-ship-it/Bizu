// Bizu do Concurseiro X — API complementar (Edge Function cx-flash).
// Rotas: flashcards em caixas de Leitner (/flash/*) e Lixeira do admin (/admin/lixeira*).
// A sessão é a mesma da cx-api (cookie cx_session). Se o token estiver vencido, responde 401 e o site
// renova a sessão pela cx-api (/session) e repete o pedido. Validade de acesso e admin: mesmas regras da cx-api.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ADMIN_EMAILS = ['welcksonpsousa@gmail.com', 'bizudoconcurseirox@gmail.com']; // igual à cx-api
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const fail = (m: string, s = 400) => json({ error: true, message: m }, s);
function readCookie(req: Request, name: string) {
  const raw = req.headers.get('cookie'); if (!raw) return null;
  for (const part of raw.split(';')) { const [k, ...v] = part.trim().split('='); if (k === name) return decodeURIComponent(v.join('=')); }
  return null;
}
const hojeISO = (d = new Date()) => new Date(d.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10); // Brasília
const addDias = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const uuidOk = (s: unknown) => typeof s === 'string' && /^[0-9a-f-]{36}$/i.test(s);
const JOIN_CURSO = ',cx_assuntos!inner(disciplina_id,cx_disciplinas!inner(curso_id))';
const porCurso = (qb: any, curso: string) => qb.eq('cx_assuntos.cx_disciplinas.curso_id', curso);
const semJoin = (rows: any[] | null) => (rows ?? []).map(({ cx_assuntos: _j, ...r }: any) => r);

// PostgREST devolve no máximo 1000 linhas por resposta: lê página a página.
async function todos(mk: (a: number, b: number) => any) {
  const out: any[] = [];
  for (let i = 0; i < 20; i++) {
    const { data, error } = await mk(i * 1000, i * 1000 + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

// Mesma regra da cx-api: suspenso ou vencido = bloqueado (admin nunca é bloqueado).
async function acessoBloqueado(uid: string) {
  const { data } = await db.from('cx_acessos').select('situacao,expira_em').eq('user_id', uid).maybeSingle();
  if (!data) return false;
  const exp = data.expira_em ? Date.parse(data.expira_em) : null;
  return data.situacao === 'suspenso' || (exp !== null && exp < Date.now());
}

// ---------- Flashcards em caixas de Leitner ----------
// Caixas 1 a 5; o cartão volta depois de 1, 3, 7, 14 e 30 dias. Acertou: sobe uma caixa. Errou: volta para a 1.
const LEITNER_DIAS = [1, 3, 7, 14, 30];
const NOVOS_POR_SESSAO = 10, MAX_SESSAO = 30;

async function cursoValido(c: unknown) {
  if (typeof c !== 'string' || !c) return false;
  const { data } = await db.from('cx_cursos').select('id').eq('id', c).eq('ativo', true).maybeSingle();
  return !!data;
}
// Mesmos flashcards da tela de Flashcards: os do curso + os compartilhados por vínculo (publicados).
async function flashcardsDoCurso(curso: string, f: { disciplina_id: string | null; assunto_id: string | null }) {
  const data = await todos((ini, fim) => {
    let qb = porCurso(db.from('cx_materiais').select('id,assunto_id,titulo,conteudo' + JOIN_CURSO).eq('publicado', true).eq('tipo', 'flashcard'), curso);
    if (f.disciplina_id) qb = qb.eq('cx_assuntos.disciplina_id', f.disciplina_id);
    if (f.assunto_id) qb = qb.eq('assunto_id', f.assunto_id);
    return qb.order('criado_em').order('id').range(ini, fim);
  });
  const lista: any[] = semJoin(data);
  // vínculos: material de outro curso compartilhado com assuntos deste curso
  const { data: as } = await db.from('cx_assuntos').select('id,disciplina_id,cx_disciplinas!inner(curso_id)').eq('cx_disciplinas.curso_id', curso);
  const meus: Record<string, string> = {}; (as ?? []).forEach((a: any) => { meus[a.id] = a.disciplina_id; });
  const { data: vs } = await db.from('cx_materiais_vinculos').select('assunto_id,material_id');
  const rel = (vs ?? []).filter((v: any) => meus[v.assunto_id] && (!f.assunto_id || v.assunto_id === f.assunto_id) && (!f.disciplina_id || meus[v.assunto_id] === f.disciplina_id));
  const ids = [...new Set(rel.map((v: any) => v.material_id))] as string[];
  const mats: Record<string, any> = {};
  for (let i = 0; i < ids.length; i += 80) {
    const { data: ms } = await db.from('cx_materiais').select('id,titulo,conteudo').in('id', ids.slice(i, i + 80)).eq('tipo', 'flashcard').eq('publicado', true);
    (ms ?? []).forEach((m: any) => { mats[m.id] = m; });
  }
  const vistos = new Set(lista.map((m) => m.id));
  rel.forEach((v: any) => { const m = mats[v.material_id]; if (m && !vistos.has(m.id)) { vistos.add(m.id); lista.push({ id: m.id, assunto_id: v.assunto_id, titulo: m.titulo, conteudo: m.conteudo }); } });
  return lista;
}

const TAB_LIXEIRA = ['cx_materiais', 'cx_questoes', 'cx_questoes_comentarios', 'cx_simulados_drive', 'cx_videos', 'cx_noticias', 'cx_redacao_temas'];

async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = (url.pathname.replace(/^.*\/cx-flash/, '') || '/').replace(/\/+$/, '') || '/';
  const q = url.searchParams;
  let body: any = {};
  if (req.method === 'POST') { try { body = await req.json(); } catch { body = {}; } }
  try {
    if (path === '/health') return json({ ok: true, funcao: 'cx-flash' });
    const t = readCookie(req, 'cx_session');
    const { data: au } = t ? await db.auth.getUser(t) : { data: null as any };
    const user = au?.user;
    if (!user) return fail('Sessão expirada. Entre novamente.', 401);
    const uid = user.id;
    const admin = ADMIN_EMAILS.includes((user.email ?? '').toLowerCase());
    if (!admin && (await acessoBloqueado(uid))) return json({ error: true, codigo: 'acesso_expirado', message: 'Seu acesso ao Bizu do Concurseiro X terminou ou está suspenso. Procure o administrador.' }, 403);

    if (path === '/flash/hoje') {
      const curso = q.get('curso') ?? '';
      if (!(await cursoValido(curso))) return fail('Curso inválido');
      const f = { disciplina_id: uuidOk(q.get('disciplina_id')) ? q.get('disciplina_id') : null, assunto_id: uuidOk(q.get('assunto_id')) ? q.get('assunto_id') : null };
      const cartoes = await flashcardsDoCurso(curso, f);
      const srs = await todos((a, b) => db.from('cx_flashcard_srs').select('material_id,caixa,proxima').eq('user_id', uid).order('material_id').range(a, b));
      const estado: Record<string, any> = {}; srs.forEach((r: any) => { estado[r.material_id] = r; });
      const hoje = hojeISO();
      const porCaixa = [0, 0, 0, 0, 0]; const devidos: any[] = []; const novos: any[] = [];
      cartoes.forEach((c) => {
        const e = estado[c.id];
        const item = { id: c.id, assunto_id: c.assunto_id, pergunta: c.conteudo?.pergunta || c.titulo, resposta: c.conteudo?.resposta || '', caixa: e ? e.caixa : 0 };
        if (!e) novos.push(item); else { porCaixa[e.caixa - 1]++; if (e.proxima <= hoje) devidos.push({ ...item, proxima: e.proxima }); }
      });
      devidos.sort((x, y) => (x.proxima < y.proxima ? -1 : x.proxima > y.proxima ? 1 : x.caixa - y.caixa));
      const sessao = [...devidos, ...novos.slice(0, NOVOS_POR_SESSAO)].slice(0, MAX_SESSAO).map(({ proxima: _p, ...r }: any) => r);
      return json({ total: cartoes.length, devidos: devidos.length, novos: novos.length, por_caixa: porCaixa, intervalos: LEITNER_DIAS, sessao });
    }
    if (path === '/flash/marcar' && req.method === 'POST') {
      if (!uuidOk(body.material_id) || typeof body.lembrei !== 'boolean') return fail('Pedido inválido');
      const { data: m } = await db.from('cx_materiais').select('id').eq('id', body.material_id).eq('tipo', 'flashcard').eq('publicado', true).maybeSingle();
      if (!m) return fail('Flashcard não encontrado', 404);
      const { data: at } = await db.from('cx_flashcard_srs').select('caixa,lembrei,nao_lembrei').eq('user_id', uid).eq('material_id', body.material_id).maybeSingle();
      const caixa = body.lembrei ? Math.min(5, (at?.caixa ?? 0) + 1) : 1;
      const proxima = addDias(hojeISO(), LEITNER_DIAS[caixa - 1]);
      const { error } = await db.from('cx_flashcard_srs').upsert({ user_id: uid, material_id: body.material_id, caixa, proxima, lembrei: (at?.lembrei ?? 0) + (body.lembrei ? 1 : 0), nao_lembrei: (at?.nao_lembrei ?? 0) + (body.lembrei ? 0 : 1), atualizado_em: new Date().toISOString() });
      if (error) return fail('Não foi possível salvar', 500);
      return json({ ok: true, caixa, proxima, dias: LEITNER_DIAS[caixa - 1] });
    }

    // ---------- Lixeira (somente administração) ----------
    if (path.startsWith('/admin/lixeira')) {
      if (!admin) return fail('Acesso restrito à administração', 403);
      if (path === '/admin/lixeira' && req.method === 'GET') {
        let qb = db.from('cx_lixeira').select('id,tabela,registro_id,dados,apagado_em,apagado_por').is('restaurado_em', null).order('apagado_em', { ascending: false }).limit(200);
        if (TAB_LIXEIRA.includes(q.get('tabela') ?? '')) qb = qb.eq('tabela', q.get('tabela')!);
        const { data, error } = await qb;
        if (error) return fail('Erro ao ler a lixeira', 500);
        const resumo = (d: any) => String(d?.titulo ?? d?.enunciado ?? d?.texto ?? d?.tema ?? d?.nome ?? d?.url ?? d?.id ?? '').replace(/\s+/g, ' ').slice(0, 160);
        return json({ itens: (data ?? []).map((r: any) => ({ id: r.id, tabela: r.tabela, registro_id: r.registro_id, tipo: r.dados?.tipo ?? null, resumo: resumo(r.dados), apagado_em: r.apagado_em, apagado_por: r.apagado_por })) });
      }
      if (path === '/admin/lixeira/restaurar' && req.method === 'POST') {
        const id = Number(body.id);
        if (!Number.isInteger(id) || id <= 0) return fail('Item inválido');
        const { data, error } = await db.rpc('cx_restaurar', { p_id: id });
        if (error) return fail(error.message || 'Não foi possível restaurar');
        return json({ ok: true, ...(data ?? {}) });
      }
    }
    return fail('Rota não encontrada', 404);
  } catch (e) {
    console.error('cx-flash', path, e);
    return fail('Erro interno', 500);
  }
}
Deno.serve(handle);
