/* ==========================================================================
   Bizu do Concurseiro X — aplicação (app.js)
   Projeto independente. A organização (menu lateral, painel, cronômetro,
   cronograma, revisões, desempenho, administração) segue a lógica do Bizu
   Delta X, mas todo o código e a API (/api → Edge Function cx-api do projeto
   Supabase bizu-concurseiro-x) são próprios.
   Hierarquia: Curso → Disciplina → Assunto → Subassunto.
   Nesta etapa só existe a estrutura curricular: toda área de conteúdo mostra
   estado vazio até o material ser publicado pela administração.
   ========================================================================== */
'use strict';
// Páginas de teste da Vercel (preview) usam a cópia de teste do servidor; o site oficial usa o servidor de produção.
const API = (/\.vercel\.app$/.test(location.hostname) && !/^bizu-concurseiro-x\.vercel\.app$/.test(location.hostname) ? '/api-teste' : '/api');
const S = { cursos: [], curso: null, est: [], ass: {}, disc: {}, admin: false, dom: {}, perfil: {}, email: '', view: 'painel' };
const $ = (id) => document.getElementById(id);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pctOf = (o) => (o && o.total ? Math.round((o.acertos / o.total) * 100) : 0);
const corP = (p) => (p < 50 ? 'var(--err)' : p < 70 ? 'var(--warn)' : 'var(--ok)');
const hms = (s) => { s = Math.max(0, Math.floor(s)); return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':'); };
const hm = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h + 'h' + String(m).padStart(2, '0'); };
const diaISO = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const nomeDia = (iso, o) => { const [a, m, d] = iso.split('-').map(Number); return new Date(a, m - 1, d).toLocaleDateString('pt-BR', o || { weekday: 'long', day: '2-digit', month: '2-digit' }); };
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
function emp(txt, sub) { return `<div class="empty"><div class="empty-icon"></div><div class="empty-txt">${esc(txt)}</div>${sub ? `<div class="muted small mt1">${esc(sub)}</div>` : ''}</div>`; }
function ld(t) { return `<div style="padding:16px;color:var(--text-2);display:flex;align-items:center;gap:8px"><div class="ldots"><span></span><span></span><span></span></div>${t ? `<span>${esc(t)}</span>` : ''}</div>`; }
// Esqueleto de carregamento: mostra a forma do conteúdo em vez de só o texto
// "Carregando..." nas telas lentas (Cronograma, Aulas, Simulados, Temas, Chat X).
function skel(n) { let h = '<div style="padding:16px" aria-hidden="true"><div class="skel skel-lg"></div>'; for (let i = 0; i < Math.min(n || 3, 3); i++) h += '<div class="skel"></div>'; return h + '</div>'; }
// Plural correto: plural(1, 'questão', 'questões') -> '1 questão'; plural(3, ...) -> '3 questões'.
const plural = (n, um, varios) => `${Number(n || 0).toLocaleString('pt-BR')} ${Number(n) === 1 ? um : varios}`;
const EM_PREPARO = 'Conteúdo em preparação';
// Caixas de diálogo da própria página (substituem confirm/prompt/alert do navegador, que alguns navegadores e
// aplicativos bloqueiam sem avisar — aí o botão parecia "não fazer nada").
function dialogo(o) {
  return new Promise((fim) => {
    const ov = document.createElement('div'); ov.className = 'escolha-curso dlg'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    const foco = document.activeElement;
    ov.innerHTML = `<div class="escolha-box">${o.titulo ? `<h2>${esc(o.titulo)}</h2>` : ''}${o.texto ? `<p class="dlg-txt">${esc(o.texto)}</p>` : ''}
      ${o.campo ? `<input class="dlg-inp" type="${o.senha ? 'password' : 'text'}" value="${esc(o.padrao || '')}" aria-label="${esc(o.texto || o.titulo || 'Resposta')}">` : ''}
      ${o.opcoes ? `<div class="escolha-ops">${o.opcoes.map((x) => `<button type="button" class="escolha-op${x.v === o.atual ? ' on' : ''}" data-v="${esc(x.v)}"><strong>${esc(x.t)}</strong>${x.sub ? `<span class="muted small">${esc(x.sub)}</span>` : ''}</button>`).join('')}</div>` : ''}
      <div class="dlg-acoes">${o.cancelar === null ? '' : `<button type="button" class="btn-ghost" data-r="nao">${esc(o.cancelar || 'Cancelar')}</button>`}${o.opcoes ? '' : `<button type="button" class="${o.perigo ? 'btn-blue btn-perigo' : 'btn-blue'}" data-r="sim">${esc(o.ok || 'OK')}</button>`}</div></div>`;
    document.body.appendChild(ov);
    const inp = ov.querySelector('.dlg-inp');
    const sair = (v) => { ov.remove(); document.removeEventListener('keydown', tecla, true); if (foco && foco.focus) foco.focus(); fim(v); };
    const valorSim = () => (o.campo ? inp.value : true), valorNao = () => (o.campo || o.opcoes ? null : false);
    const tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); sair(valorNao()); } else if (e.key === 'Enter' && !o.opcoes && (inp ? document.activeElement === inp : true)) { e.preventDefault(); sair(valorSim()); } };
    document.addEventListener('keydown', tecla, true);
    ov.addEventListener('click', (e) => { if (e.target === ov) sair(valorNao()); });
    ov.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => sair(b.dataset.v)));
    const bs = ov.querySelector('[data-r="sim"]'), bn = ov.querySelector('[data-r="nao"]');
    if (bs) bs.addEventListener('click', () => sair(valorSim())); if (bn) bn.addEventListener('click', () => sair(valorNao()));
    setTimeout(() => (inp || ov.querySelector('.escolha-op.on') || ov.querySelector('[data-v]') || bs || bn).focus(), 30);
  });
}
const confirmar = (texto, ok) => dialogo({ titulo: 'Confirmar', texto, ok: ok || 'Confirmar', perigo: /excluir|suspender|cancelar|denunciar/i.test(texto) });
const pedir = (texto, padrao) => dialogo({ texto, campo: true, padrao, ok: 'Salvar', senha: /senha/i.test(texto) });
const avisar = (texto) => { dialogo({ titulo: 'Aviso', texto: String(texto || ''), cancelar: null, ok: 'OK' }); };
const EM_PREPARO_SUB = 'Nesta primeira etapa o Bizu do Concurseiro X tem apenas a estrutura do edital. O material será publicado aqui assim que estiver pronto.';

async function api(path, opts = {}) {
  opts.credentials = 'same-origin';
  opts.headers = opts.headers || {};
  if (opts.body && typeof opts.body !== 'string') opts.body = JSON.stringify(opts.body);
  if (opts.body) { opts.headers['Content-Type'] = 'application/json'; opts.method = opts.method || 'POST'; }
  const r = await fetch(API + path, opts);
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && !path.startsWith('/login') && $('shell').classList.contains('on')) {
    // Um pedido que saiu com a sessão antiga (ex.: logo após trocar a senha) pode voltar 401 mesmo com a sessão nova válida:
    // confere a sessão e repete o pedido uma vez antes de mandar para a tela de login.
    if (!opts._repetido) { const s = await fetch(API + '/session', { credentials: 'same-origin' }).catch(() => null); if (s && s.ok) { opts._repetido = true; return api(path, opts); } }
    location.reload(); throw new Error('Sessão expirada');
  }
  if (d.codigo === 'acesso_expirado') {
    // plano encerrado/cancelado no meio do uso: volta para a aba de demonstração e plano anual
    if (d.acesso && SEM_PLANO.includes(d.acesso.situacao)) { location.replace('/venda.html'); throw new Error(d.message); }
    mostrarAcessoBloqueado(d.message); throw new Error(d.message);
  }
  if (r.status >= 400 || d.error) throw new Error(d.message || 'Erro ' + r.status);
  return d;
}
// Quem não tem plano pago não entra na área do aluno: vai para a aba "Plano anual e demonstração" (/venda.html).
// Só "suspenso" (decisão da administração) e "aguardando" (pago, acesso ainda não começou) mostram o aviso aqui.
const SEM_PLANO = ['sem_acesso', 'reservado', 'pagamento_pendente', 'expirado', 'cancelado'];
function mostrarAcessoBloqueado(msg) {
  $('acessoBloqMsg').textContent = msg || 'Seu acesso está encerrado. Procure o administrador.';
  $('acessoBloq').classList.remove('hidden');
}
$('btnAcessoSair').addEventListener('click', () => { lsSet('cx-sess', '0'); api('/logout', { method: 'POST' }).catch(() => {}).finally(() => location.reload()); });
$('btnAcessoConta').addEventListener('click', () => { $('acessoBloq').classList.add('hidden'); showView('conta'); });
$('btnBannerSenha').addEventListener('click', () => { showView('conta'); setTimeout(() => $('contaSenhaAtual').focus(), 200); });
const cq = () => 'curso=' + encodeURIComponent(S.curso ? S.curso.id : '');

/* ---------------- LOGIN ---------------- */
async function doLogin() {
  const msg = $('loginMsg'); msg.textContent = '';
  try {
    await api('/login', { body: { email: $('loginEmail').value.trim(), password: $('loginSenha').value } });
    iniciar();
  } catch (e) { msg.textContent = e.message || 'E-mail ou senha incorretos'; }
}
$('btnLogin').addEventListener('click', doLogin);
$('loginSenha').addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });
// Entrada: galeria com telas reais do site (troca sozinha a cada 5 s, para quando o aluno escolhe uma aba).
(function galeriaEntrada() {
  const abas = [...document.querySelectorAll('.ghg-abas button')], imgs = [...document.querySelectorAll('.ghg-telas img')];
  if (!abas.length || abas.length !== imgs.length) return;
  let i = 0, timer = null;
  const mostra = (k) => { i = k; imgs.forEach((im, n) => im.classList.toggle('on', n === k)); abas.forEach((b, n) => b.setAttribute('aria-selected', String(n === k))); $('ghgTit').textContent = abas[k].dataset.t; };
  abas.forEach((b, n) => b.addEventListener('click', () => { clearInterval(timer); mostra(n); }));
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) timer = setInterval(() => { if ($('gate').style.display === 'none') return clearInterval(timer); mostra((i + 1) % imgs.length); }, 5000);
})();
// Troca o painel visível da tela de entrada (login / recuperar / nova senha).
function mostrarGatePanel(id) {
  ['loginPanel', 'resetPanel', 'recoverPanel'].forEach((p) => { const el = $(p); if (el) el.classList.toggle('hidden', p !== id); });
  const msg = { loginPanel: 'loginMsg', resetPanel: 'resetMsg', recoverPanel: 'recoverMsg' }[id];
  if (msg && $(msg)) $(msg).textContent = '';
}
$('lnkEsqueci').addEventListener('click', (e) => {
  e.preventDefault();
  const em = $('recoverEmail'); if (em) em.value = $('loginEmail').value.trim();
  mostrarGatePanel('recoverPanel');
  if (em) em.focus();
});
$('lnkRecoverVoltar').addEventListener('click', (e) => { e.preventDefault(); mostrarGatePanel('loginPanel'); });
$('lnkResetVoltar').addEventListener('click', (e) => { e.preventDefault(); mostrarGatePanel('loginPanel'); });
$('btnRecover').addEventListener('click', async () => {
  const msg = $('recoverMsg'); const email = ($('recoverEmail').value || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = 'Informe um e-mail válido.'; return; }
  msg.textContent = 'Enviando...';
  try { await api('/password/recover', { body: { email, redirect_to: location.origin + location.pathname } }); }
  catch (err) { msg.textContent = 'Não foi possível enviar agora. Confira o e-mail e tente de novo em alguns minutos.'; return; }
  msg.textContent = 'Se o e-mail existir, enviamos o link de redefinição.';
});
$('btnReset').addEventListener('click', async () => {
  const msg = $('resetMsg'); const p1 = $('resetSenha').value, p2 = $('resetSenha2').value;
  if (p1.length < 8) { msg.textContent = 'A senha deve ter no mínimo 8 caracteres.'; return; }
  if (p1 !== p2) { msg.textContent = 'As senhas não coincidem.'; return; }
  const token = new URLSearchParams(location.hash.slice(1)).get('access_token');
  if (!token) { msg.textContent = 'Link de recuperação inválido ou expirado.'; return; }
  msg.textContent = 'Salvando...';
  try {
    await api('/password/redefinir', { body: { access_token: token, password: p1 } });
    history.replaceState(null, '', location.pathname);
    msg.textContent = 'Senha alterada! Você já pode entrar.';
    setTimeout(() => { $('resetPanel').classList.add('hidden'); $('loginPanel').classList.remove('hidden'); }, 1500);
  } catch (e) { msg.textContent = e.message; }
});
/* ---------------- LISTA DE ESPERA, PLANOS E NÚMEROS REAIS ----------------
   O funil usa um único arquivo de configuração (config.js): preços, contato
   e editais. O cadastro público está fechado: só entra quem tem e-mail
   pré-cadastrado pelo admin (aluno teste) ou quem comprar (a partir de
   janeiro de 2027). Até as vendas abrirem, a única chamada dos planos é
   a lista de espera. */
const CFG = () => window.BIZU_CONFIG || {};
// Planos da landing: sem preço exibido até as vendas abrirem (janeiro de
// 2027); a chamada é sempre a lista de espera.
function renderPlanos() {
  const box = $('planosLista'); if (!box) return;
  const planos = CFG().planos || [];
  box.innerHTML = planos.map((p) => `<div class="plano-card${p.destaque ? ' destaque' : ''}">
    <div class="plano-nome">${esc(p.nome)}</div>
    <p class="plano-desc">${esc(p.descricao || '')}</p>
    <button type="button" class="btn-blue" data-espera="1">Entrar na lista de espera</button>
  </div>`).join('');
  $$('#planosLista [data-espera]').forEach((b) => b.addEventListener('click', () => { const w = $('wlEmail'); if (w) w.focus(); }));
  // Pré-lançamento: o preço só aparece quando o servidor diz que a oferta está valendo (mesma fonte do checkout).
  const qsAgora = new URLSearchParams(location.search).get('agora');
  fetch(API + '/public/venda/oferta' + (qsAgora ? '?agora=' + encodeURIComponent(qsAgora) : ''), { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((of) => {
    if (!of || of.fase === 'antes') return;
    const reais = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
    const dt = (iso) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const p = of.plano, pd = of.plano_depois, pre = of.fase === 'prelancamento';
    const esp = $('espera'); if (esp) esp.hidden = true;
    const go = $('gateOferta');
    if (go) { go.innerHTML = pre ? `<strong>Reserva até ${dt(of.termina_em)}:</strong> plano anual 12× de ${reais(p.parcelaCentavos)} ou ${reais(p.pixCentavos)} no Pix — reserva gratuita, sem cobrança agora <span aria-hidden="true">→</span>` : `<strong>Plano anual:</strong> 12× de ${reais(pd.parcelaCentavos)} <span aria-hidden="true">→</span>`; go.hidden = false; }
    box.innerHTML = `<div class="plano-card destaque">
      <div class="plano-nome">${pre ? 'Pré-lançamento — ' : ''}Plano anual PM SP Soldado + GCM SP</div>
      ${pre ? `<div class="plano-preco"><span class="muted small">Com reserva até ${dt(of.termina_em)}:</span> <strong>12× de ${reais(p.parcelaCentavos)}</strong> <span class="muted small">(total ${reais(p.totalCentavos)}) ou ${reais(p.pixCentavos)} no Pix</span></div>
        <div class="small muted">Sem reserva: 12× de ${reais(pd.parcelaCentavos)} (total ${reais(pd.totalCentavos)})</div>
        <p class="plano-desc">PM SP Soldado + GCM SP: questões, apostilas, simulados, flashcards, cronograma e Chat X. <strong>Reserva gratuita, sem cobrança agora e sem criar senha.</strong> Link de pagamento por e-mail em ${dt(of.cobranca_inicio)}, pagável até ${dt(of.reserva_pagar_ate)}.</p>
        <a class="btn-blue" href="/venda.html#comprar">Reservar meu preço</a>`
      : `<div class="plano-preco"><strong>12× de ${reais(pd.parcelaCentavos)}</strong> <span class="muted small">no cartão, sem juros · total ${reais(pd.totalCentavos)}</span></div><p class="plano-desc">Reservou no pré-lançamento? Entre e conclua o pagamento pelo seu preço garantido.</p>
        <a class="btn-blue" href="/venda.html">Ver o plano anual</a>`}
    </div>`;
    $$('#planosLista [data-espera]').forEach((b) => b.addEventListener('click', () => { const w = $('wlEmail'); if (w) w.focus(); }));
  }).catch(() => {});
}
// Lista de espera (nome + e-mail), salva no Supabase.
$('btnWaitlist').addEventListener('click', async () => {
  const msg = $('waitlistMsg');
  const nome = ($('wlNome').value || '').trim(), email = ($('wlEmail').value || '').trim();
  if (nome.length < 2) { msg.textContent = 'Informe seu nome.'; return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = 'Informe um e-mail válido.'; return; }
  msg.textContent = 'Salvando...';
  try { await api('/waitlist', { body: { nome, email } }); msg.textContent = 'Você entrou na lista de espera. Avisamos quando as vendas abrirem.'; $('wlNome').value = ''; $('wlEmail').value = ''; }
  catch (e) { msg.textContent = e.message || 'Não foi possível salvar agora.'; }
});
// Números reais da plataforma (calculados no banco, nunca digitados à mão).
(async function carregarStatsLanding() {
  const el = $('gateStats'); if (!el) return;
  try {
    const s = await fetch(API + '/public/stats').then((r) => r.json());
    if (!s || s.error) throw new Error('sem stats');
    el.innerHTML = `<span class="gate-stats-nums"><span><b>${esc(String(s.questoes ?? 0))}</b> questões no banco</span><span><b>${esc(String(s.simulados ?? 0))}</b> simulados e provas</span><span><b>${esc(String(s.apostilas ?? 0))}</b> apostilas</span></span>`;
  } catch (e) { el.textContent = ''; }
})();
renderPlanos();
$('btnLogout').addEventListener('click', () => { lsSet('cx-sess', '0'); api('/logout', { method: 'POST' }).catch(() => {}).finally(() => location.reload()); });

/* ---------------- INÍCIO ---------------- */
async function iniciar() {
  const d = await api('/bootstrap');
  // Só quem pagou entra na área do aluno. Reserva (garante só o preço) ou pagamento ainda não confirmado:
  // a pessoa vai para a página do plano, onde vê a reserva, paga ou cancela — nada da plataforma aparece.
  if (d.acesso && SEM_PLANO.includes(d.acesso.situacao)) { location.replace('/venda.html' + location.search); return; }
  $('gate').style.display = 'none'; $('shell').classList.add('on');
  lsSet('cx-sess', '1'); document.documentElement.classList.remove('cx-sess');
  S.cursos = d.cursos || []; S.admin = !!d.admin; S.perfil = d.profile || {}; S.email = d.profile?.email || '';
  S.metrics = d.metrics || {}; S.acesso = d.acesso || null;
  if (S.acesso && S.acesso.bloqueado) { mostrarAcessoBloqueado(S.acesso.mensagem ? S.acesso.mensagem : S.acesso.situacao === 'suspenso' ? 'Seu acesso está suspenso. Procure o administrador do Bizu do Concurseiro X.' : S.acesso.situacao === 'sem_acesso' ? 'Este e-mail não tem acesso liberado ao Bizu do Concurseiro X. Se você é aluno teste ou já comprou, fale com o suporte. Conheça o plano anual em bizudoconcurseirox.com.br/reserva.' : 'Seu acesso ao Bizu do Concurseiro X terminou em ' + new Date(S.acesso.expira_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) + '. Procure o administrador para renovar. Seus dados e histórico foram preservados.'); return; }
  if (S.acesso && S.acesso.trocar_senha) $('bannerSenha').classList.remove('hidden');
  S.curso = S.cursos.find((c) => c.id === d.curso_id) || S.cursos[0] || null;
  if (S.admin) { $('admNavSec').classList.remove('hidden'); $('admNavBtn').classList.remove('hidden'); }
  else ['v-admin', 'admNavSec', 'admNavBtn'].forEach((id) => { const el = $(id); if (el) el.remove(); });
  $('xpPill').textContent = (S.metrics.xp || 0) + ' XP';
  $('painelNome').textContent = nomePainel();
  $('painelData').textContent = new Date().toLocaleDateString('pt-BR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  renderCursoSwitch();
  await Promise.all([carregarEstrutura(), carregarDominio()]);
  cronRecuperar();
  aplicarPerfilPreparacao();
  api('/revisoes?' + cq()).then((r) => badgeRev(r.total || 0)).catch(() => {});
  const v = (location.hash.match(/^#v=([\w-]+)/) || [])[1];
  showView(v && $('v-' + (v.startsWith('m-') ? 'material' : v)) ? v : S.view || 'painel'); // mantém a tela que o aluno abriu durante o carregamento
  if (d.curso_escolhido === false && S.cursos.length > 1) escolherCurso();
}
// Primeiro acesso: o aluno escolhe o concurso antes de começar (antes caía no primeiro curso da lista sem perceber).
function escolherCurso() {
  if ($('escolhaCurso')) return;
  const ov = document.createElement('div'); ov.id = 'escolhaCurso'; ov.className = 'escolha-curso'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'escolhaTit');
  ov.innerHTML = `<div class="escolha-box"><h2 id="escolhaTit">Qual concurso você vai fazer?</h2>
    <p class="muted small">Todo o conteúdo do site (disciplinas, questões, simulados, cronograma) segue o edital do concurso escolhido. Você pode trocar quando quiser no seletor "Curso" do menu.</p>
    <div class="escolha-ops">${S.cursos.map((c) => `<button type="button" class="escolha-op" data-c="${esc(c.id)}"><strong>${esc(c.nome)}</strong><span class="muted small">${esc(c.banca || '')}</span></button>`).join('')}</div>
    <p class="muted small" id="escolhaMsg" role="status"></p></div>`;
  document.body.appendChild(ov);
  ov.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', async () => {
    ov.querySelectorAll('button').forEach((x) => { x.disabled = true; }); $('escolhaMsg').textContent = 'Preparando o seu curso...';
    try {
      if (S.curso && S.curso.id === b.dataset.c) await api('/perfil', { body: { curso_id: b.dataset.c } });
      else await trocarCurso(b.dataset.c);
      ov.remove();
    } catch (e) { $('escolhaMsg').textContent = e.message; ov.querySelectorAll('button').forEach((x) => { x.disabled = false; }); }
  }));
  ov.querySelector('[data-c]').focus();
}
// Usa o perfil de preparação (se preenchido) para sugerir tempo de estudo e rotina; nada é obrigatório.
function nomePainel() {
  const ap = S.prep && S.prep.apelido ? String(S.prep.apelido).trim() : '';
  const nm = String((S.prep && S.prep.nome) || S.perfil.full_name || '').trim().replace(/\s+/g, ' ');
  const em = (S.email || '').split('@')[0];
  return ap || nm || (em ? em.charAt(0).toUpperCase() + em.slice(1) : 'Candidato');
}
async function aplicarPerfilPreparacao() {
  try {
    const p = (await api('/perfil/dados')).perfil || {}; S.prep = p; $('painelNome').textContent = nomePainel();
    if (p.foto) { /* foto só aparece em Minha conta */ }
    if (p.horas_dia > 0) {
      $('eaTempo').value = Math.max(20, Math.min(480, Math.round(p.horas_dia * 60 / 5) * 5));
      $('cronoH').value = Math.max(1, Math.min(14, Math.round(p.horas_dia * 2) / 2));
    }
    if (p.dias_semana) $('cronoDias').value = String(Math.max(5, Math.min(7, p.dias_semana)));
  } catch (_) { /* perfil é opcional */ }
}
async function carregarEstrutura() {
  if (!S.curso) return;
  const pedido = S.curso.id;
  const d = await api('/estrutura?' + cq());
  if (!S.curso || S.curso.id !== pedido) return; // o aluno trocou de curso enquanto esta resposta chegava
  S.est = d.disciplinas || []; S.ass = {}; S.disc = {};
  S.est.forEach((di) => { S.disc[di.id] = di; di.assuntos.forEach((a) => { S.ass[a.id] = { ...a, disciplina: di.nome, disciplina_id: di.id }; }); });
  preencherCascatas();
}
async function carregarDominio() { try { S.dom = (await api('/dominio')).dominio || {}; } catch (e) { S.dom = {}; } }
function renderCursoSwitch() {
  $('cursoSwitch').innerHTML = S.cursos.map((c) => `<button type="button" class="career-btn${S.curso && c.id === S.curso.id ? ' on' : ''}" data-curso="${esc(c.id)}" aria-pressed="${S.curso && c.id === S.curso.id}" title="${esc(c.nome)}"><strong>${esc(c.nome.toUpperCase())}</strong></button>`).join('');
  $$('#cursoSwitch .career-btn').forEach((b) => b.addEventListener('click', () => trocarCurso(b.dataset.curso)));
  $('uiTrilhaNome').textContent = S.curso ? S.curso.nome.toUpperCase() : '—';
}
async function trocarCurso(id) {
  if (S.curso && S.curso.id === id) return;
  S.curso = S.cursos.find((c) => c.id === id) || S.curso;
  S.crono = undefined;
  // Troca de curso sem mostrar NADA do curso anterior, nem por instantes: a área principal fica oculta
  // enquanto troca, e tudo o que é por curso (Painel, Questões, Bizu PDF) é limpo antes de buscar o novo.
  document.body.classList.add('troca-curso');
  ['cobContainer', 'painelDesemp', 'painelRevs', 'qContainer', 'matlLista'].forEach((k) => { const el = $(k); if (el) el.innerHTML = ld('Carregando o curso…'); });
  ['stQ', 'stA', 'stAssuntos', 'stDom', 'stRevP'].forEach((k) => { const el = $(k); if (el) el.textContent = '—'; });
  ['dsPainelInfo', 'qInfo', 'trDesc'].forEach((k) => { const el = $(k); if (el) el.textContent = ''; });
  ['qAno', 'qBanca', 'qCargo', 'qNivel'].forEach((k) => { const el = $(k); if (el) el.innerHTML = '<option value="">Carregando…</option>'; });
  // Ao trocar de curso, o filtro de notícias volta para "Meu curso", para a
  // seção nunca ficar presa no filtro (ou nos dados) do curso anterior.
  NOT.filtro = 'curso';
  $$('#notCard [data-not]').forEach((x) => { const on = x.dataset.not === 'curso'; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
  renderCursoSwitch();
  if (S.view === 'painel' && $('painelCurso')) $('painelCurso').innerHTML = `<div class="now-mat">${esc(S.curso.nome)}</div><div class="now-meta">Carregando o curso...</div>`;
  // Questões e % de acerto são por curso: some o número do curso anterior e busca o do novo (o XP é global).
  if ($('stQ')) { $('stQ').textContent = '—'; $('stA').textContent = '—'; }
  const metricas = api('/bootstrap?curso=' + encodeURIComponent(id)).then((d) => {
    if (!S.curso || S.curso.id !== id || !d.metrics) return;
    S.metrics = { ...(S.metrics || {}), questions: d.metrics.questions, accuracy: d.metrics.accuracy, xp: d.metrics.xp, nivel: d.metrics.nivel };
    $('xpPill').textContent = (S.metrics.xp || 0) + ' XP';
    if ($('stQ')) { $('stQ').textContent = S.metrics.questions || 0; $('stA').textContent = Math.round(S.metrics.accuracy || 0) + '%'; $('stXP').textContent = S.metrics.xp || 0; $('stNivel').textContent = S.metrics.nivel || 1; }
  }).catch(() => {});
  api('/perfil', { body: { curso_id: id } }).catch(() => {});
  S.carregando = Promise.all([carregarEstrutura(), metricas]);
  try { await S.carregando; } finally { S.carregando = null; }
  try { showView(S.view.startsWith('assunto') ? 'materias' : S.view); } finally { document.body.classList.remove('troca-curso'); }
  api('/revisoes?' + cq()).then((r) => badgeRev(r.total || 0)).catch(() => badgeRev(0));
}

/* ---------------- NAVEGAÇÃO ---------------- */
const TITULOS = {};
$$('.nav-btn[data-v]').forEach((b) => { TITULOS[b.dataset.v] = b.querySelector('.nl').textContent.trim(); });
Object.assign(TITULOS, { assunto: 'Assunto', admin: 'Central Administrativa' });
const TIPOS = {
  pdf: { nome: 'Bizu PDF', sub: 'Apostilas em PDF organizadas por assunto do edital' },
  aula: { nome: 'Aulas', sub: 'Aulas em texto, organizadas por assunto do edital' },
  lei_seca: { nome: 'Lei Seca', sub: 'Texto literal da legislação cobrada, com link para a fonte oficial' },
  jurisprudencia: { nome: 'Jurisprudência', sub: 'Súmulas e decisões relevantes, com link para a fonte oficial' },
  mapa_mental: { nome: 'Mapas Mentais', sub: 'Mapas mentais por assunto' },
  flashcard: { nome: 'Flashcards', sub: 'Cartões de memorização por assunto' },
  revisao: { nome: 'Revisões rápidas', sub: 'Material de revisão por assunto' },
};
const SLOTS = [['questoes', 'Questões'], ['pdf', 'Bizu PDF'], ['aula', 'Aulas'], ['flashcard', 'Flashcards'], ['mapa_mental', 'Mapas mentais'], ['lei_seca', 'Lei seca'], ['jurisprudencia', 'Jurisprudência'], ['revisao', 'Revisões rápidas']];

function showView(name, arg) {
  if (name === 'admin' && !S.admin) name = 'painel'; // Central Administrativa: só admin (o servidor também recusa as rotas /admin)
  S.view = name;
  const alvo = name.startsWith('m-') ? 'material' : name;
  $$('.view').forEach((v) => v.classList.toggle('on', v.id === 'v-' + alvo));
  $$('.nav-btn').forEach((b) => b.classList.toggle('on', b.dataset.v === name));
  $('uiPageTitle').textContent = name.startsWith('m-') ? TIPOS[name.slice(2)].nome : TITULOS[name] || '';
  document.title = ($('uiPageTitle').textContent ? $('uiPageTitle').textContent + ' · ' : '') + 'Bizu do Concurseiro X';
  if (name !== 'assunto') history.replaceState(null, '', '#v=' + name);
  fecharDrawer();
  try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, 0); }
  const fn = {
    painel: renderPainel, estudar: renderEstudar,
    cronograma: carregarCronograma, calendario: renderCalendario, cronometro: carregarCronometro,
    materias: renderMaterias, assunto: () => renderAssunto(arg), busca: () => { $('buscaInp').focus(); buscar(); },
    material: () => renderMaterial(name.slice(2)), meuresumo: renderMeuResumo, questoes: renderQuestoes,
    chatx: renderChatX, simulados: renderSimulados, salvas: renderSalvas, revisoes: renderRevisoes, redacao: renderRedacao,
    desempenho: renderDesempenho, dominio: renderDominio, conta: renderConta, comousar: renderComoUsar, admin: renderAdmin, desafio: renderDesafio,
  }[alvo];
  if (fn) fn();
}
$$('.nav-btn[data-v]').forEach((b) => b.addEventListener('click', () => showView(b.dataset.v)));

/* ---------------- COMO USAR O SITE (tutoriais) ---------------- */
const TUTORIAIS = [
  { bloco: 'Começando', sub: 'Primeiros passos na plataforma', videos: [
    ['00', 'Apresentação', 'bjfVGHiewXE'],
    ['14', 'Primeiro acesso', 'fQbZ72E_Bsc'],
    ['13', 'Cronograma', 'yiTMdDeT1B8'],
  ] },
  { bloco: 'Estudando', sub: 'Os recursos do dia a dia', videos: [
    ['01', 'Questões', 'zhcpk1qBu3o'],
    ['02', 'Simulados', 'z2rotyyuBHA'],
    ['03', 'Flashcards', 'N4n1YQ9zrWA'],
    ['04', 'Lei Seca', 'qsusp2nMk5U'],
    ['05', 'Apostilas e aulas', 's1DJSkWO-7g'],
    ['06', 'Revisões', 'ON5He7gBa5c'],
    ['07', 'Meu Resumo', '6USZgwgD3ak'],
    ['12', 'Redação', 'f_bnMbnOqzI'],
  ] },
  { bloco: 'Acompanhando', sub: 'Editais, edital verticalizado e evolução', videos: [
    ['09', 'Radar', '4EYi4IYt-ws'],
    ['10', 'Edital verticalizado', 'aHDvpyU70to'],
    ['15', 'Desempenho e meus erros', '65R4SCvMR0E'],
    ['11', 'Desafio do dia', '7Ds_jLmnUDw'],
  ] },
  { bloco: 'Ajuda', sub: 'Dúvidas e acesso', videos: [
    ['08', 'Chat X', '_tlIj1Oqa2U'],
    ['16', 'Esqueci a senha', '2BdjUS257qs'],
  ] },
];
function renderComoUsar() {
  const box = $('tutoriaisLista');
  if (!box || box.dataset.pronto) return;
  box.dataset.pronto = '1';
  box.innerHTML = TUTORIAIS.map((g) => `
    <section class="tut-bloco" aria-label="${esc(g.bloco)}">
      <div class="sec-title">${esc(g.bloco)}</div>
      <div class="sec-sub">${esc(g.sub)}</div>
      <div class="tut-grid">
        ${g.videos.map(([n, titulo, id]) => `
          <article class="tut-card">
            <button type="button" class="tut-thumb" data-tut="${esc(id)}" aria-label="Assistir: Tutorial ${esc(n)} · ${esc(titulo)}">
              <span class="tut-num">${esc(n)}</span>
              <span class="tut-play" aria-hidden="true"><svg class="ic"><use href="#i-play"/></svg></span>
            </button>
            <div class="tut-titulo"><span class="tut-titulo-num">Tutorial ${esc(n)}</span>${esc(titulo)}</div>
          </article>`).join('')}
      </div>
    </section>`).join('');
  // Player só carrega ao clicar (lazy): nenhum iframe do YouTube pesa na abertura da aba.
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tut]');
    if (!b) return;
    const titulo = b.getAttribute('aria-label').replace(/^Assistir: /, '');
    const wrap = document.createElement('div');
    wrap.className = 'tut-player';
    wrap.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(b.dataset.tut)}?autoplay=1&rel=0" title="${esc(titulo)}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    b.replaceWith(wrap);
  });
}
document.addEventListener('click', (e) => { const g = e.target.closest('[data-go]'); if (g) showView(g.dataset.go); });

/* Menu lateral: recolher (desktop) e gaveta (mobile) */
const isMobile = () => window.innerWidth <= 860;
function abrirDrawer() { $('sidebar').classList.add('open'); $('uiBackdrop').hidden = false; $('menuToggle').setAttribute('aria-expanded', 'true'); }
function fecharDrawer() { $('sidebar').classList.remove('open'); $('uiBackdrop').hidden = true; $('menuToggle').setAttribute('aria-expanded', 'false'); }
$('menuToggle').addEventListener('click', () => ($('sidebar').classList.contains('open') ? fecharDrawer() : abrirDrawer()));
$('uiBackdrop').addEventListener('click', fecharDrawer);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharDrawer(); });
function setCollapsed(v) {
  $('shell').classList.toggle('ui-collapsed', !!v);
  $('uiCollapse').setAttribute('aria-pressed', v ? 'true' : 'false');
  $('uiCollapse').setAttribute('aria-label', v ? 'Expandir menu lateral' : 'Recolher menu lateral');
  lsSet('cx_sb_collapsed', v ? '1' : '0');
}
$('uiCollapse').addEventListener('click', () => setCollapsed(!$('shell').classList.contains('ui-collapsed')));
if (lsGet('cx_sb_collapsed', '0') === '1') setCollapsed(true);
$('uiTrilhaChip').addEventListener('click', async () => {
  if (!S.cursos || S.cursos.length < 2) { avisar(`Seu plano inclui só o curso ${S.curso ? S.curso.nome : ''}. Para estudar outro curso, fale com o administrador.`); return; }
  const r = await dialogo({ titulo: 'Trocar curso', texto: 'Todo o conteúdo do site passa a seguir o edital do curso escolhido.', opcoes: S.cursos.map((c) => ({ v: c.id, t: c.nome, sub: c.banca || '' })), atual: S.curso && S.curso.id });
  if (r && (!S.curso || r !== S.curso.id)) trocarCurso(r);
});

/* ---------------- FILTROS EM CASCATA (Disciplina → Assunto → Subassunto) ---------------- */
const CASCATAS = [
  { d: 'qDisc', a: 'qAss', s: 'qSubA' }, { d: 'matlDisc', a: 'matlAss', s: 'matlSubA', onChange: () => renderMaterial(S.view.slice(2)) },
  { d: 'mrDisc', a: 'mrAss', onChange: () => abrirResumo() }, { d: 'cronDisc', a: 'cronAss' },
];
function opts(lista, vazio) { return `<option value="">${esc(vazio)}</option>` + lista.map((x) => `<option value="${esc(x.id)}">${esc(x.nome)}</option>`).join(''); }
function preencherCascatas() {
  CASCATAS.forEach((c) => {
    const d = $(c.d), val = d.value;
    delete d.dataset.lista;
    d.innerHTML = opts(S.est, 'Todas as disciplinas');
    if (S.disc[val]) d.value = val;
    preencherAss(c);
  });
  $('domDisc').innerHTML = opts(S.est, 'Todas as disciplinas');
}
function preencherAss(c) {
  const di = S.disc[$(c.d).value], a = $(c.a), val = a.value;
  a.innerHTML = opts(di ? di.assuntos : [], di ? 'Todos os assuntos' : 'Escolha a disciplina');
  a.disabled = !di;
  if (di && di.assuntos.some((x) => x.id === val)) a.value = val;
  if (c.s) preencherSub(c);
}
function preencherSub(c) {
  const as = S.ass[$(c.a).value], s = $(c.s), val = s.value;
  s.innerHTML = opts(as ? as.subassuntos : [], as ? (as.subassuntos.length ? 'Todos os subassuntos' : 'Sem subassuntos') : 'Escolha o assunto');
  s.disabled = !as || !as.subassuntos.length;
  if (as && as.subassuntos.some((x) => x.id === val)) s.value = val;
}
CASCATAS.forEach((c) => {
  $(c.d).addEventListener('change', () => { preencherAss(c); if (c.onChange) c.onChange(); });
  $(c.a).addEventListener('change', () => { if (c.s) preencherSub(c); if (c.onChange) c.onChange(); });
  if (c.s) $(c.s).addEventListener('change', () => { if (c.onChange) c.onChange(); });
});
function filtroQS(c) {
  const p = [cq()];
  if ($(c.d).value) p.push('disciplina_id=' + $(c.d).value);
  if ($(c.a).value) p.push('assunto_id=' + $(c.a).value);
  if (c.s && $(c.s).value) p.push('subassunto_id=' + $(c.s).value);
  return p.join('&');
}
function selecionar(c, discId, assId, subId) {
  $(c.d).value = discId || ''; preencherAss(c);
  $(c.a).value = assId || ''; if (c.s) { preencherSub(c); $(c.s).value = subId || ''; }
}
const totalAssuntos = () => Object.keys(S.ass).length;
const totalSub = () => Object.values(S.ass).reduce((n, a) => n + a.subassuntos.length, 0);
const totalConteudo = (a) => Object.values(a.conteudo || {}).reduce((n, v) => n + v, 0);

/* ---------------- PAINEL ---------------- */
async function renderPainel() {
  const c = S.curso;
  const m = S.metrics || {};
  carregarNoticias();
  api('/desafio?' + cq()).then((d) => { const m = d.meu; $('dsPainelInfo').textContent = !m ? `${d.total} questões esperando por você hoje.` : m.concluido_em ? `Concluído hoje: ${m.acertos} de ${d.total} acertos. Veja sua posição no ranking.` : `Em andamento: ${m.respondidas} de ${d.total} respondidas.`; }).catch(() => { $('dsPainelInfo').textContent = 'Indisponível agora.'; });
  $('stQ').textContent = m.questions || 0; $('stA').textContent = Math.round(m.accuracy || 0) + '%';
  $('stXP').textContent = m.xp || 0; $('stNivel').textContent = m.nivel || 1;
  $('stAssuntos').textContent = totalAssuntos();
  $('stDom').textContent = Object.keys(S.ass).filter((id) => (S.dom[id] || 0) >= 4).length;
  if (c) {
    const nQ = S.est.reduce((n, d) => n + (d.questoes || 0), 0);
    $('painelCurso').innerHTML = `<div class="now-mat">${esc(c.nome)}</div>
      <div class="now-meta">${esc(c.banca || '')} · ${S.est.length} disciplinas · ${totalAssuntos()} assuntos · ${totalSub()} subassuntos${nQ ? ` · ${nQ} questões na prova objetiva` : ''}</div>
      <p class="muted small mt1">${esc(c.edital_ref || '')}</p>
      <div class="now-actions mt2"><button type="button" class="btn-blue" data-go="materias">Ver disciplinas do edital</button><button type="button" class="btn-ghost" data-go="redacao">Redação</button></div>`;
  }
  try {
    const d = await api('/desempenho?' + cq()); const pd = d.por_disciplina || {};
    const ms = Object.keys(pd).sort((a, b) => pctOf(pd[a]) - pctOf(pd[b]));
    $('painelDesemp').innerHTML = ms.length ? ms.slice(0, 8).map((mt) => { const p = pctOf(pd[mt]); return `<div class="prow"><div class="plabel" title="${esc(mt)}">${esc(mt)}</div><div class="pbar-bg"><div class="pbar" style="width:${p}%;background:${corP(p)}"></div></div><div class="ppct" style="color:${corP(p)}">${p}%</div></div>`; }).join('') : emp('Responda questões para ver aqui', 'As questões do curso ainda estão em preparação.');
  } catch (e) { $('painelDesemp').innerHTML = emp('Não foi possível carregar o desempenho'); }
  try {
    const r = await api('/revisoes?' + cq());
    $('stRevP').textContent = r.total || 0; badgeRev(r.total || 0);
    $('painelRevs').innerHTML = r.revisoes.length ? r.revisoes.slice(0, 5).map(revCard).join('') : emp('Sem revisões pendentes');
  } catch (e) { $('painelRevs').innerHTML = emp('Sem revisões pendentes'); }
  $('cobContainer').innerHTML = S.est.map((di) => {
    const com = di.assuntos.filter((a) => totalConteudo(a) > 0).length;
    return `<div class="prow"><div class="plabel" title="${esc(di.nome)}">${esc(di.nome)}</div><div class="pbar-bg"><div class="pbar" style="width:${di.assuntos.length ? Math.round((com / di.assuntos.length) * 100) : 0}%;background:var(--primary)"></div></div><div class="ppct">${com}/${di.assuntos.length}</div></div>`;
  }).join('') + `<p class="muted small mt1">Assuntos com algum material publicado. ${EM_PREPARO}.</p>`;
}
function badgeRev(n) { $('badgeRev').textContent = n; $('badgeRev').classList.toggle('hidden', !n); }

/* ---------------- CONTEXTO DO PLANO (desempenho + revisões + domínio) ---------------- */
// Junta o que o aluno já fez e entrega ao motor (plano.js), que decide o que estudar.
async function ctxPlano() {
  const [d, r, c, bi] = await Promise.all([
    api('/desempenho?' + cq()).catch(() => ({})),
    api('/revisoes?' + cq()).catch(() => ({ revisoes: [] })),
    api('/cron/resumo').catch(() => ({ sessoes: [] })),
    api('/banco/insights?' + cq()).catch(() => ({ assuntos: [] })),
  ]);
  const banco = {}; (bi.assuntos || []).forEach((x) => { banco[x.assunto_id] = x; });
  const estudados = new Set((c.sessoes || []).filter((x) => x.assunto_id && (x.liquido_s || 0) >= 300).map((x) => x.assunto_id));
  const an = Plano.analisar({ cursoId: S.curso.id, est: S.est, dom: S.dom, porAssunto: d.por_assunto || {}, estudados, banco });
  return { an, revs: (r.revisoes || []).filter((x) => S.ass[x.assunto_id]) };
}
function marcarEstudado(id) { if ((S.dom[id] || 0) < 1) { S.dom[id] = 1; api('/dominio', { body: { assunto_id: id, nivel: 1 } }).catch(() => {}); } }
function abrirPasso(tipo, id) {
  const a = S.ass[id]; if (!a) return;
  if (tipo === 'questoes') { showView('questoes'); selecionar(CASCATAS[0], a.disciplina_id, id); buscarQuestoes(); }
  else { showView('m-' + tipo); selecionar(CASCATAS[1], a.disciplina_id, id); renderMaterial(tipo); }
}

/* ---------------- O QUE ESTUDAR ---------------- */
const EA_TIPO = { novo: 'assunto novo', fraco: 'ponto fraco', pratica: 'falta praticar', bom: 'manutenção' };
const eaChaveDia = () => 'bizux.ea.' + S.curso.id + '.' + diaISO(new Date());
const eaFeitos = () => { try { return JSON.parse(lsGet(eaChaveDia(), '{}')) || {}; } catch (e) { return {}; } };
function renderEstudar() {
  const m = parseInt(lsGet('bizux.ea.min', '90'), 10);
  $('eaTempo').value = m >= 20 ? m : 90;
  gerarEA();
}
async function gerarEA() {
  const cont = $('eaContainer');
  let t = parseInt($('eaTempo').value, 10);
  if (!(t >= 20)) t = 90;
  t = Math.min(480, Math.round(t / 5) * 5); $('eaTempo').value = t; lsSet('bizux.ea.min', String(t));
  if (!S.est.length) { cont.innerHTML = emp('O curso ainda não tem assuntos cadastrados'); return; }
  cont.innerHTML = skel(4);
  try {
    const { an, revs } = await ctxPlano();
    const vencidas = revs.filter((r) => r.vencida || r.hoje);
    desenharEA(Plano.sessaoHoje(an, t, vencidas), an, t);
  } catch (e) { cont.innerHTML = emp(e.message); }
}
function desenharEA(s, an, t) {
  const feitos = eaFeitos(); let ini = 0;
  const passo = (key, titulo, min, extra, abrir) => `<li class="ea-passo${feitos[key] ? ' feito' : ''}"><label class="ea-chk"><input type="checkbox" data-k="${esc(key)}"${extra || ''}${feitos[key] ? ' checked' : ''}><span class="ea-ptxt">${esc(titulo)}</span></label><span class="ea-pmin">${min} min</span>${abrir ? `<button type="button" class="btn-ghost btn-sm" data-abrir="${abrir[0]}" data-ass="${abrir[1]}">Abrir</button>` : ''}</li>`;
  const blocos = s.blocos.map((b) => {
    const faixa = `${ini}–${ini + b.min} min`; ini += b.min;
    if (b.papel === 'rev') {
      const un = Math.max(1, Math.round(b.min / 5)), base = Math.floor(un / b.revs.length), ex = un % b.revs.length;
      return `<div class="ea-bloco ea-rev"><div class="ea-bh"><span class="ea-faixa">${faixa}</span><strong>Revisão relâmpago</strong><span class="badge">${b.min} min</span></div>
        <p class="muted small">Revisões que já venceram (24 horas, 7 ou 30 dias após estudar). Quanto antes, menos você esquece.</p>
        <ul class="ea-passos">${b.revs.map((r, i) => { const a = S.ass[r.assunto_id]; return passo('rev|' + r.id, `${a.disciplina} — ${a.nome} (revisão de ${r.tipo})`, 5 * Math.max(1, base + (i < ex ? 1 : 0)), ` data-rev="${r.id}"`, ['flashcard', r.assunto_id]); }).join('')}</ul></div>`;
    }
    const titulo = b.papel === 'F' ? 'Fechamento · questões' : `${Plano.ROTULO[b.papel]} · ${esc(b.d.di.nome)}`;
    const primeiro = b.itens[0] && b.itens[0].info.a.id;
    const itens = b.itens.map((it) => {
      const i = it.info, a = i.a;
      const tag = `${EA_TIPO[i.tipo]}${i.tipo === 'fraco' ? ` · ${Math.round(i.acc * 100)}% de acerto` : ''}${i.reforco ? ' · reforço' : ''}`;
      return `<div class="ea-item"><div class="ea-ih"><strong>${b.papel === 'F' ? esc(i.di.nome) + ' — ' : ''}${esc(a.nome)}</strong><span class="badge${i.tipo === 'fraco' ? ' berr' : i.tipo === 'novo' ? ' bok' : ''}">${tag}</span></div>
        ${i.motivos && i.motivos.length ? `<p class="ea-why small">Por quê: ${esc(i.motivos.slice(0, 3).join(' · '))}</p>` : ''}<div class="ea-go"><button type="button" class="btn-blue btn-sm" data-estudar="${a.id}">ESTUDAR AGORA</button></div>
        <ul class="ea-passos">${it.passos.map((p) => passo(`${b.papel}|${a.id}|${p.tipo}`, p.titulo, p.min, (i.tipo === 'novo' && p === it.passos[0]) ? ` data-estudou="${a.id}"` : '', [p.tipo, a.id])).join('')}</ul></div>`;
    }).join('');
    return `<div class="ea-bloco ea-${b.papel}"><div class="ea-bh"><span class="ea-faixa">${faixa}</span><strong>${titulo}</strong><span class="badge">${b.min} min</span></div>
      <p class="muted small">${esc(b.motivo || '')}</p>${itens}
      ${primeiro ? `<div class="ea-bf"><button type="button" class="btn-ghost btn-sm" data-crono="${primeiro}">Cronometrar este bloco</button></div>` : ''}</div>`;
  }).join('');
  const resp = an.discs.reduce((n, d) => n + d.total, 0), ac = an.discs.reduce((n, d) => n + d.acertos, 0);
  const fracos = []; an.discs.forEach((d) => d.assuntos.forEach((x) => { if (x.tipo === 'fraco') fracos.push(x); }));
  fracos.sort((x, y) => x.acc - y.acc);
  const novos = an.discs.reduce((n, d) => n + d.novos, 0);
  const sit = resp ? `Seu acerto geral é de ${Math.round((ac / resp) * 100)}% em ${resp} questões · ${plural(fracos.length, 'ponto fraco', 'pontos fracos')} · ${plural(novos, 'assunto ainda não estudado', 'assuntos ainda não estudados')}.`
    : `Você ainda não respondeu questões, então o plano começa pelo que mais pesa na prova (${novos} assuntos ainda não estudados). Resolva as questões dos passos para o plano passar a focar nos seus erros.`;
  const foco = s.blocos.filter((b) => b.d).map((b) => b.d.di.nome).join(' + ');
  const maxG = Math.max(0.0001, ...an.discs.map((d) => d.ganho));
  const porGanho = an.discs.slice().sort((x, y) => y.ganho - x.ganho || y.peso - x.peso);
  $('eaContainer').innerHTML = `<div class="ea-box">
      <div class="ea-lbl">Plano de hoje · ${t} min</div>
      <div class="ea-sessao">${esc(foco || 'Revisão e questões')}</div>
      <p class="muted small">${esc(sit)}</p>
      <div class="ea-prog"><div class="pbar-bg"><div class="pbar" id="eaProg" style="width:0%"></div></div><span class="small bold" id="eaProgTxt"></span></div>
    </div>${blocos}
    <div class="card mt2"><div class="card-title">Por que este plano?</div>
      <p class="muted small mb2">Pontos a ganhar = peso da matéria na prova × quanto ainda falta dominar (assuntos não estudados e questões erradas). O plano começa pelo maior potencial de ganho${s.C ? '; a 3ª matéria, quando há tempo, é a de menor peso que ainda tem lacuna' : ''}.</p>
      ${porGanho.map((d) => `<div class="prow"><div class="plabel" title="${esc(d.di.nome)}">${esc(d.di.nome)}</div><div class="pbar-bg"><div class="pbar" style="width:${Math.round((d.ganho / maxG) * 100)}%;background:var(--accent)"></div></div><div class="ppct">${d.pct}% da prova</div></div>`).join('')}
      ${fracos.length ? `<div class="card-title mt2">Onde você mais erra</div>${fracos.slice(0, 5).map((x) => `<div class="prow link-row" onclick="showView('assunto','${x.a.id}')"><div class="plabel" title="${esc(x.a.nome)}">${esc(x.a.nome)}</div><div class="pbar-bg"><div class="pbar" style="width:${Math.round(x.acc * 100)}%;background:${corP(Math.round(x.acc * 100))}"></div></div><div class="ppct">${Math.round(x.acc * 100)}%</div></div>`).join('')}` : ''}
    </div>`;
  atualizarProgEA();
}
function atualizarProgEA() {
  const todos = $$('#eaContainer .ea-passo input[data-k]'); if (!todos.length || !$('eaProg')) return;
  const fe = todos.filter((c) => c.checked).length;
  $('eaProg').style.width = Math.round((fe / todos.length) * 100) + '%';
  $('eaProgTxt').textContent = fe === todos.length ? 'Plano de hoje concluído! Amanhã ele muda conforme seu desempenho.' : `${fe} de ${todos.length} passos`;
}
$('btnEA').addEventListener('click', gerarEA);
$('eaTempo').addEventListener('keydown', (e) => { if (e.key === 'Enter') gerarEA(); });
$('eaChips').addEventListener('click', (e) => { const b = e.target.closest('[data-min]'); if (b) { $('eaTempo').value = b.dataset.min; gerarEA(); } });
$('eaContainer').addEventListener('click', (e) => {
  const ab = e.target.closest('[data-abrir]'); if (ab) { abrirPasso(ab.dataset.abrir, ab.dataset.ass); return; }
  const cr = e.target.closest('[data-crono]'); if (cr) { estudarNoCronometro(cr.dataset.crono); return; }
  const ea = e.target.closest('[data-estudar]'); if (ea) showView('assunto', ea.dataset.estudar);
});
$('eaContainer').addEventListener('change', (e) => {
  const c = e.target.closest('input[data-k]'); if (!c) return;
  const f = eaFeitos(); if (c.checked) f[c.dataset.k] = 1; else delete f[c.dataset.k];
  lsSet(eaChaveDia(), JSON.stringify(f));
  c.closest('.ea-passo').classList.toggle('feito', c.checked);
  atualizarProgEA();
  if (c.checked && c.dataset.estudou) marcarEstudado(c.dataset.estudou);
  if (c.checked && c.dataset.rev) api('/revisoes/feita', { body: { id: c.dataset.rev } }).then(() => api('/revisoes?' + cq())).then((r) => badgeRev(r.total || 0)).catch(() => {});
});

/* ---------------- DISCIPLINAS (estrutura) ---------------- */
function renderMaterias() {
  const c = S.curso;
  $('matSub').textContent = c ? `${c.nome} · ${S.est.length} disciplinas · ${totalAssuntos()} assuntos · ${totalSub()} subassuntos` : '';
  if (!S.est.length) { $('matContainer').innerHTML = emp('Nenhuma disciplina cadastrada neste curso'); return; }
  $('matContainer').innerHTML = S.est.map((di, i) => `<div class="cob-mat${i === 0 ? ' exp' : ''}">
      <div class="cob-hdr" role="button" tabindex="0" aria-expanded="${i === 0}"><span class="cob-nome">${esc(di.nome)}</span>${di.questoes ? `<span class="badge">${di.questoes} questões</span>` : ''}<span class="badge">${di.assuntos.length} assuntos</span><span aria-hidden="true">▾</span></div>
      <div class="cob-temas">${di.assuntos.map((a) => `<div class="cob-tema-row link-row" data-ass="${a.id}"><span>${esc(a.nome)}</span>${a.subassuntos.length ? `<span class="badge">${a.subassuntos.length} subassuntos</span>` : ''}${totalConteudo(a) ? `<span class="badge bok">${totalConteudo(a)} materiais</span>` : `<span class="badge">${EM_PREPARO}</span>`}${S.dom[a.id] ? `<span class="badge">${NIVEIS[S.dom[a.id]]}</span>` : ''}</div>`).join('')}</div>
    </div>`).join('');
  $$('#matContainer .cob-hdr').forEach((h) => {
    const t = () => { h.parentElement.classList.toggle('exp'); h.setAttribute('aria-expanded', h.parentElement.classList.contains('exp')); };
    h.addEventListener('click', t); h.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t(); } });
  });
  $$('#matContainer [data-ass]').forEach((r) => r.addEventListener('click', () => showView('assunto', r.dataset.ass)));
}

/* ---------------- ASSUNTO ---------------- */
const NIVEIS = ['Não estudei', 'Iniciante', 'Intermediário', 'Avançado', 'Dominado'];
let ASS_ATUAL = null, notaTimer = null;
async function renderAssunto(id) {
  const a = S.ass[id]; if (!a) { showView('materias'); return; }
  ASS_ATUAL = id;
  $('uiPageTitle').textContent = a.nome;
  $('assCrumb').innerHTML = `<a data-go="materias">${esc(S.curso.nome)}</a> › <a data-go="materias">${esc(a.disciplina)}</a>`;
  $('assTitulo').textContent = a.nome;
  $('assSub').textContent = `${a.subassuntos.length} subassuntos · ${totalConteudo(a)} materiais publicados`;
  $('assSubs').innerHTML = a.subassuntos.length ? `<ul class="sub-list">${a.subassuntos.map((s) => `<li>${esc(s.nome)}</li>`).join('')}</ul>` : '<p class="muted small">O edital não detalha subassuntos para este assunto.</p>';
  $('assConteudo').innerHTML = SLOTS.map(([k, n]) => { const q = (a.conteudo || {})[k] || 0; return `<button type="button" class="slot${q ? ' tem' : ''}" data-slot="${k}"><strong>${n}</strong><small>${q ? q + ' publicado(s)' : EM_PREPARO}</small></button>`; }).join('');
  $$('#assConteudo [data-slot]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.slot;
    if (k === 'questoes') { showView('questoes'); selecionar(CASCATAS[0], a.disciplina_id, id); buscarQuestoes(); }
    else { showView('m-' + k); selecionar(CASCATAS[1], a.disciplina_id, id); renderMaterial(k); }
  }));
  renderDomBtns($('assDominio'), id);
  $('assNota').value = ''; $('assNotaMsg').textContent = 'Carregando...';
  try { const n = (await api('/notas?assunto_id=' + id)).nota; if (ASS_ATUAL === id) { $('assNota').value = n ? n.texto : ''; $('assNotaMsg').textContent = n ? 'Salvo em ' + new Date(n.atualizado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : ''; } } catch (e) { $('assNotaMsg').textContent = ''; }
}
$('assNota').addEventListener('input', () => {
  clearTimeout(notaTimer); $('assNotaMsg').textContent = 'Digitando...';
  const id = ASS_ATUAL, txt = $('assNota').value;
  notaTimer = setTimeout(() => api('/notas', { body: { assunto_id: id, texto: txt } }).then(() => { $('assNotaMsg').textContent = 'Salvo'; }).catch((e) => { $('assNotaMsg').textContent = e.message; }), 900);
});
$('assEstudar').addEventListener('click', () => estudarNoCronometro(ASS_ATUAL));
function estudarNoCronometro(id) { const a = S.ass[id]; showView('cronometro'); if (a) selecionar(CASCATAS[3], a.disciplina_id, id); }
function renderDomBtns(box, id) {
  box.innerHTML = NIVEIS.map((n, i) => `<button type="button" class="dom-btn d${Math.min(2, Math.floor(i / 2))}" aria-pressed="${(S.dom[id] || 0) === i}" data-n="${i}">${n}</button>`).join('');
  $$('.dom-btn', box).forEach((b) => b.addEventListener('click', async () => {
    const antes = S.dom[id] || 0; S.dom[id] = +b.dataset.n; renderDomBtns(box, id);
    try { await api('/dominio', { body: { assunto_id: id, nivel: +b.dataset.n } }); $$(`[data-dom="${id}"]`).forEach((o) => { if (o !== box) renderDomBtns(o, id); }); if ($('stDom')) $('stDom').textContent = Object.keys(S.ass).filter((k) => (S.dom[k] || 0) >= 4).length; }
    catch (e) { S.dom[id] = antes; renderDomBtns(box, id); avisar(e.message); }
  }));
}

/* ---------------- BUSCA ---------------- */
let buscaTimer = null;
$('buscaInp').addEventListener('input', () => { clearTimeout(buscaTimer); buscaTimer = setTimeout(buscar, 250); });
async function buscar() {
  const q = $('buscaInp').value.trim(), box = $('buscaRes');
  if (q.length < 2) { box.innerHTML = emp('Digite ao menos 2 letras'); return; }
  box.innerHTML = ld('Buscando...');
  try {
    const r = (await api('/busca?' + cq() + '&q=' + encodeURIComponent(q))).resultados;
    const NOMES = { aula: 'Aula', revisao: 'Revisão', flashcard: 'Flashcards', mapa_mental: 'Mapa mental', lei_seca: 'Lei seca', jurisprudencia: 'Jurisprudência', questoes: 'Questões' };
    const linha = (x) => `<div class="cob-tema-row link-row" ${x.assunto_id ? `data-ass="${x.assunto_id}"` : `data-disc="${x.disciplina_id}"`}><span><strong>${esc(x.subassunto || x.assunto || x.disciplina)}</strong></span>${x.tipos ? Object.entries(x.tipos).map(([k, n]) => `<span class="badge">${esc(NOMES[k] || k)} · ${n}</span>`).join('') : `<span class="badge">${x.nivel}</span>`}<span class="muted small">${esc([x.disciplina, x.subassunto ? x.assunto : (x.tipos ? '' : '')].filter(Boolean).join(' › '))}</span></div>`;
    const nomes = r.filter((x) => x.nivel !== 'conteudo'), cont = r.filter((x) => x.nivel === 'conteudo' && !x.tambem_no_nome);
    box.innerHTML = r.length ? (nomes.length ? `<div class="card"><div class="card-title">No edital (${nomes.length})</div>${nomes.map(linha).join('')}</div>` : '') + (cont.length ? `<div class="card mt1"><div class="card-title">Citado no conteúdo (${cont.length} assuntos)</div>${cont.map(linha).join('')}</div>` : '') : emp('Nada encontrado neste curso', 'Tente outra palavra, por exemplo o nome da lei, do artigo ou do assunto.');
    $$('#buscaRes [data-ass]').forEach((el) => el.addEventListener('click', () => showView('assunto', el.dataset.ass)));
    $$('#buscaRes [data-disc]').forEach((el) => el.addEventListener('click', () => showView('materias')));
  } catch (e) { box.innerHTML = emp(e.message); }
}

/* ---------------- MATERIAIS (PDF, aulas, lei seca, jurisprudência, mapas, flashcards) ---------------- */
async function renderMaterial(tipo) {
  const t = TIPOS[tipo]; if (!t) return;
  $('matlTitulo').textContent = t.nome; $('matlSub').textContent = t.sub;
  const box = $('matlLista'); box.innerHTML = skel(5);
  const seq = (S.matSeq = (S.matSeq || 0) + 1);
  if (S.carregando) { try { await S.carregando; } catch (e) {} if (seq !== S.matSeq) return; } // troca de curso em andamento
  // Lei Seca e Jurisprudência: só as matérias jurídicas do concurso escolhido.
  const jur = TIPOS_JURIDICOS.includes(tipo);
  const discs = jur ? S.est.filter(ehJuridica) : S.est;
  const sd = $(CASCATAS[1].d), chave = (jur ? 'j:' : 't:') + (S.curso ? S.curso.id : '');
  if (sd.dataset.lista !== chave) {
    const val = sd.value;
    sd.innerHTML = opts(discs, jur ? 'Todas as matérias jurídicas' : 'Todas as disciplinas');
    sd.value = discs.some((d) => d.id === val) ? val : '';
    sd.dataset.lista = chave; preencherAss(CASCATAS[1]);
  }
  // Flashcards: são mais de 500 por curso. Na primeira abertura mostra só a primeira disciplina (rápido);
  // o aluno pode escolher outra ou "Todas as disciplinas" no filtro.
  if (tipo === 'flashcard' && !sd.value && discs.length && S.fcAuto !== (S.curso && S.curso.id)) {
    S.fcAuto = S.curso && S.curso.id; sd.value = discs[0].id; preencherAss(CASCATAS[1]);
  }
  try {
    // Uma consulta só (a API devolve a lista completa, paginada no servidor); em Lei Seca/Jurisprudência
    // ficam apenas as matérias jurídicas do concurso.
    const ids = new Set(discs.map((d) => d.id));
    // Subassunto escolhido: o material é cadastrado no assunto e vale para todos os seus subassuntos.
    // Busca pelo assunto e mostra primeiro o que for específico do subassunto (antes a tela ficava vazia).
    const subId = $('matlSubA') ? $('matlSubA').value : '';
    let itens = sd.value ? (await api('/materiais?tipo=' + tipo + '&' + filtroQS({ ...CASCATAS[1], s: null }))).materiais
      : (await api('/materiais?tipo=' + tipo + '&' + cq())).materiais.filter((m) => !jur || ids.has(S.ass[m.assunto_id]?.disciplina_id));
    if (seq !== S.matSeq) return; // outra tela de material foi aberta enquanto esta carregava
    let avisoSub = '';
    if (subId) {
      const proprios = itens.filter((m) => m.subassunto_id === subId);
      const gerais = itens.filter((m) => !m.subassunto_id);
      itens = [...proprios, ...gerais];
      const as = S.ass[$('matlAss').value], sn = as && (as.subassuntos.find((x) => x.id === subId) || {}).nome;
      if (gerais.length && as) avisoSub = `<p class="muted small mat-aviso-sub">${proprios.length ? `Primeiro o material específico de <strong>${esc(sn || '')}</strong>; depois o` : 'O'} material do assunto <strong>${esc(as.nome)}</strong>, que cobre todos os subassuntos, inclusive <strong>${esc(sn || '')}</strong>.</p>`;
    }
    if (!itens.length) {
      const di = S.disc[sd.value];
      box.innerHTML = jur && di && /municipal/i.test(di.nome)
        ? emp('Esta matéria depende da lei do seu município', 'Consulte a lei orgânica, o estatuto dos servidores e a lei de criação da Guarda do município do seu edital. A parte geral está nas aulas e apostilas da matéria.')
        : tipo === 'jurisprudencia' && $('matlAss').value
          ? emp('Sem súmula ou tese específica para este assunto', 'Este tema é cobrado pela letra da lei: estude pela Lei Seca e pela Aula do assunto.')
          : emp(EM_PREPARO, EM_PREPARO_SUB);
      return;
    }
    if (jur) itens = ordenarJuridico(itens);
    // Bizu PDF: matérias do curso sem nenhuma apostila mostram o aviso claro
    // "em produção" — o aluno nunca acha que a lista está completa.
    if (tipo === 'pdf' && !sd.value) {
      const comPdf = new Set(itens.map((m) => S.ass[m.assunto_id] && S.ass[m.assunto_id].disciplina_id));
      const sem = discs.filter((d) => !comPdf.has(d.id));
      if (sem.length) avisoSub += `<p class="muted small mat-aviso-sub">Ainda não há apostila ${sem.length === 1 ? 'desta matéria' : 'destas matérias'} — em produção: <strong>${esc(sem.map((d) => d.nome).join(' · '))}</strong>.</p>`;
    }
    if (tipo === 'flashcard') {
      box.innerHTML = `<div class="card fc-leitner mb2"><div><div class="card-title">Revisão espaçada (caixas de Leitner)</div><div class="muted small" id="fcResumo">Carregando...</div></div><button type="button" class="btn-blue btn-sm" id="btnFcRevisar" disabled>Revisar agora</button></div>` + avisoSub + `<div class="res-grid" id="fcGrid"></div><div id="matMais" class="mat-mais"></div>`;
      paginar(itens, 48, (f) => `<div class="fccard" tabindex="0"><span class="badge">${esc(S.ass[f.assunto_id]?.nome || '')}</span><div class="fcfront">${esc(f.conteudo.pergunta || f.titulo)}</div><div class="fcback">${esc(f.conteudo.resposta || '')}</div></div>`,
        $('fcGrid'), (c) => c.addEventListener('click', () => c.classList.toggle('flip')), 'cartões');
      fcLeitnerBarra(seq);
      return;
    }
    const aberto = !!$('matlAss').value;
    let ultDisc = '';
    if (tipo === 'aula') for (const k in VID_CACHE) delete VID_CACHE[k];
    // Lista paginada (30 por vez) e corpo do material montado só quando o aluno abre o item: a tela abre rápido mesmo com centenas de itens.
    box.innerHTML = avisoSub + '<div id="matItens"></div><div id="matMais" class="mat-mais"></div>';
    paginar(itens, 30, (m) => { const cab = jur && !sd.value && S.ass[m.assunto_id] && S.ass[m.assunto_id].disciplina !== ultDisc ? `<h2 class="jur-disc">${esc((ultDisc = S.ass[m.assunto_id].disciplina))}</h2>` : ''; const a = S.ass[m.assunto_id];
      return cab + `<details class="card mat-item" data-mid="${esc(m.id)}"${aberto ? ' open' : ''}><summary><span class="card-title">${esc(m.titulo)}</span><span class="muted small">${esc(a ? a.disciplina + ' › ' + a.nome : '')}</span>${selo(m)}${seloSo(m)}</summary><div class="mat-corpo"></div></details>`; },
      $('matItens'), (d) => {
        if (!d.matches('details.mat-item')) return;
        const m = itens.find((x) => String(x.id) === d.dataset.mid); if (!m) return;
        const enche = () => {
          if (d.dataset.ok) return; d.dataset.ok = '1';
          d.querySelector('.mat-corpo').innerHTML = (tipo === 'aula' ? `<div class="vid-box" data-ass="${m.assunto_id}" data-mat="${m.id}"></div>` : '') + corpoMaterial(m);
          const vb = d.querySelector('.vid-box'); if (vb) carregarVideos(vb);
          const av = d.querySelector('[data-apvid]'); if (av) videosDaApostila(av);
        };
        if (d.open) enche(); d.addEventListener('toggle', () => { if (d.open) enche(); });
      }, 'itens');
  } catch (e) { if (seq === S.matSeq) box.innerHTML = emp(e.message); }
}


// Mostra a lista aos poucos: 'n' por vez, com o botão "Mostrar mais" no fim (Lei Seca, Flashcards, Aulas...).
function paginar(itens, n, html, alvo, ligar, nome) {
  let pos = 0; const mais = $('matMais');
  const passo = () => {
    const fim = Math.min(itens.length, pos + n);
    const antes = alvo.children.length;
    alvo.insertAdjacentHTML('beforeend', itens.slice(pos, fim).map(html).join(''));
    [...alvo.children].slice(antes).forEach((el) => ligar && ligar(el));
    pos = fim;
    const rest = itens.length - pos;
    mais.innerHTML = rest > 0 ? `<button type="button" class="btn-ghost">Mostrar mais ${Math.min(n, rest)} (${plural(rest, nome === 'cartões' ? 'restante' : 'restante', 'restantes')} de ${itens.length.toLocaleString('pt-BR')})</button>` : '';
    const b = mais.querySelector('button'); if (b) b.addEventListener('click', passo);
  };
  passo();
}

/* ---------------- FLASHCARDS: revisão espaçada (caixas de Leitner) ---------------- */
// Caixa 1 a 5; o cartão volta em 1, 3, 7, 14 e 30 dias. "Lembrei" sobe uma caixa; "Não lembrei" volta para a 1.
const fcQS = () => { const sd = $(CASCATAS[1].d); return sd && sd.value ? filtroQS({ ...CASCATAS[1], s: null }) : cq(); };
async function fcLeitnerBarra(seq) {
  const resumo = $('fcResumo'), btn = $('btnFcRevisar'); if (!resumo || !btn) return;
  try {
    const d = await api('/flash/hoje?' + fcQS());
    if (seq !== S.matSeq || !$('fcResumo')) return;
    const caixas = (d.por_caixa || []).map((n, i) => `Caixa ${i + 1}: ${n}`).join(' · ');
    resumo.innerHTML = `${d.devidos} para revisar hoje · ${d.novos} ainda não vistos · ${d.total} no total<br><span class="small">${esc(caixas)}</span>`;
    btn.disabled = !d.sessao.length;
    btn.textContent = d.sessao.length ? 'Revisar agora (' + d.sessao.length + ')' : 'Nada para revisar hoje';
    btn.onclick = () => fcSessao(d);
  } catch (e) { resumo.textContent = e.message; }
}
function fcSessao(d) {
  const box = $('matlLista'); const fila = d.sessao.slice(); const total = fila.length; let feitos = 0, lembrei = 0, atual = 0;
  const mostrar = () => {
    if (!fila.length) {
      box.innerHTML = `<div class="card fc-fim"><div class="card-title">Sessão concluída</div><p>${plural(total, 'cartão revisado', 'cartões revisados')}: <strong>${lembrei}</strong> ${lembrei === 1 ? 'lembrado' : 'lembrados'} e <strong>${total - lembrei}</strong> para rever em breve.</p><button type="button" class="btn-blue btn-sm" id="btnFcVoltar">Voltar aos flashcards</button></div>`;
      $('btnFcVoltar').onclick = () => renderMaterial('flashcard'); return;
    }
    const c = fila[0]; const a = S.ass[c.assunto_id];
    box.innerHTML = `<div class="card fc-sessao"><div class="muted small">Cartão ${feitos + 1} de ${total}${c.caixa ? ' · Caixa ' + c.caixa : ' · Novo'}${a ? ' · ' + esc(a.nome) : ''}</div>
      <div class="fcfront mt2">${esc(c.pergunta)}</div>
      <div class="fcback" id="fcResp" style="display:none">${esc(c.resposta)}</div>
      <div class="flex gap2 wrap mt2"><button type="button" class="btn-blue" id="btnFcMostrar">Mostrar resposta</button>
        <button type="button" class="btn-blue hidden" id="btnFcSim">Lembrei</button><button type="button" class="btn-ghost hidden" id="btnFcNao">Não lembrei</button>
        <button type="button" class="btn-ghost btn-sm" id="btnFcSair">Sair</button></div><div class="muted small mt1" id="fcMsg" role="status"></div></div>`;
    $('btnFcMostrar').onclick = () => { $('fcResp').style.display = 'block'; $('btnFcMostrar').classList.add('hidden'); $('btnFcSim').classList.remove('hidden'); $('btnFcNao').classList.remove('hidden'); };
    $('btnFcSair').onclick = () => renderMaterial('flashcard');
    const marcar = async (ok) => {
      $('btnFcSim').disabled = $('btnFcNao').disabled = true;
      try { await api('/flash/marcar', { body: { material_id: c.id, lembrei: ok } }); }
      catch (e) { $('fcMsg').textContent = e.message; $('btnFcSim').disabled = $('btnFcNao').disabled = false; return; }
      fila.shift(); feitos++; if (ok) lembrei++; mostrar();
    };
    $('btnFcSim').onclick = () => marcar(true); $('btnFcNao').onclick = () => marcar(false);
  };
  mostrar();
}

/* Matérias jurídicas (Lei Seca e Jurisprudência mostram só estas). */
const TIPOS_JURIDICOS = ['lei_seca', 'jurisprudencia'];
const ehJuridica = (d) => /direito|legisla|c[oó]digo|constitui|estatuto|administra[cç][aã]o p[uú]blica/i.test(d.nome);
// Ordem: matéria (ordem do edital) › assunto (ordem do edital) › número do artigo.
function ordenarJuridico(itens) {
  const pos = {}; S.est.forEach((d, i) => d.assuntos.forEach((a, k) => { pos[a.id] = i * 1000 + k; }));
  const nArt = (m) => { const x = /art\.?\s*(\d+)/i.exec((m.conteudo && (m.conteudo.artigo || m.conteudo.referencia)) || m.titulo || ''); return x ? +x[1] : 99999; };
  return itens.slice().sort((a, b) => (pos[a.assunto_id] ?? 1e9) - (pos[b.assunto_id] ?? 1e9) || nArt(a) - nArt(b) || String(a.titulo).localeCompare(String(b.titulo), 'pt-BR', { numeric: true }));
}
const selo = (m) => (m.compartilhado ? '<span class="badge badge-share" title="Este material é o mesmo nos dois cursos">Material compartilhado PM-SP + GCM</span>' : '');
// Selo do curso exclusivo: quando o material está só num curso, o aluno vê
// isso — nunca acha que a lista do outro curso está completa.
const seloSo = (m) => {
  if (!m.cursos || m.cursos.length !== 1) return '';
  if (m.cursos[0] === 'pm-sp-soldado') return '<span class="badge" title="Este assunto não está no edital da GCM">Só PM-SP</span>';
  if (m.cursos[0] === 'gcm-geral') return '<span class="badge" title="Este assunto não está no edital da PM-SP">Só GCM</span>';
  return '';
};
const VID_CACHE = {};
const VID_VISTOS = new Set(); // vídeos já exibidos em outra aula: o mesmo vídeo nunca se repete
// oEmbed do YouTube: 404 = vídeo excluído/privado; 401 = embed desativado.
// Se a checagem falhar por rede, não bloqueia a aula (assume o vídeo ok).
async function videoDisponivel(videoId) {
  try {
    const r = await fetch('https://www.youtube.com/oembed?url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + videoId) + '&format=json');
    return r.ok;
  } catch (e) { return true; }
}
async function carregarVideos(box) {
  const aid = box.dataset.ass;
  // o mesmo vídeo aparece só na primeira aula do assunto, para não repetir
  if (VID_CACHE[aid] && VID_CACHE[aid] !== box.dataset.mat) return;
  box.innerHTML = '';
  try {
    const vs = (await api('/videos?assunto_id=' + aid)).videos;
    if (!vs.length) return;
    VID_CACHE[aid] = box.dataset.mat;
    // Principal = primeiro da lista (ordem); os demais são reservas sobre o
    // mesmo assunto. Se o principal estiver fora do ar, entra o próximo
    // reserva automaticamente, sem o aluno precisar recarregar.
    let escolhido = null; const falhos = [];
    for (const v of vs) {
      if (VID_VISTOS.has(v.video_id)) continue; // mesmo vídeo já usado em outra aula
      if (await videoDisponivel(v.video_id)) { escolhido = v; break; }
      falhos.push(v);
    }
    if (!escolhido) {
      box.innerHTML = `<div class="vid-aviso">Vídeo em atualização — voltamos com outro vídeo sobre este assunto. Enquanto isso, use o resumo e as questões da aula.</div>`;
      if (falhos.length) api('/videos/troca', { body: { assunto_id: aid, falhos: falhos.map((f) => f.video_id), escolhido: null } }).catch(() => {});
      return;
    }
    if (falhos.length) api('/videos/troca', { body: { assunto_id: aid, falhos: falhos.map((f) => f.video_id), escolhido: escolhido.video_id } }).catch(() => {});
    falhos.forEach((f) => VID_VISTOS.add(f.video_id));
    VID_VISTOS.add(escolhido.video_id);
    const origem = escolhido.origem === 'proprio'
      ? 'Aula do Bizu do Concurseiro'
      : 'Vídeo externo recomendado — ' + (escolhido.canal || 'YouTube');
    box.innerHTML = `<div class="vid-item"><div class="vid-wrap"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(escolhido.video_id)}" title="${esc(escolhido.titulo)}" loading="lazy" allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div><div class="vid-tit small"><strong>${esc(escolhido.titulo)}</strong>${escolhido.canal ? ' · <span class="muted">' + esc(escolhido.canal) + '</span>' : ''}<br><span class="vid-origem">${esc(origem)}</span> <a class="btn-ghost btn-sm" href="https://www.youtube.com/watch?v=${encodeURIComponent(escolhido.video_id)}" target="_blank" rel="noopener noreferrer">Abrir no YouTube</a></div></div>`;
  } catch (e) { /* sem vídeo: a aula em texto continua */ }
}
/* Corpo de cada tipo de material. Texto vem do banco: sempre escapado. */
function textoFmt(t) {
  const linhas = String(t || '').split('\n'); let h = '', lista = [];
  const fecha = () => { if (lista.length) { h += '<ul class="mat-lista">' + lista.map((l) => `<li>${esc(l)}</li>`).join('') + '</ul>'; lista = []; } };
  linhas.forEach((l) => { const x = l.trim(); if (/^[•\-–]\s+/.test(x)) lista.push(x.replace(/^[•\-–]\s+/, '')); else { fecha(); if (x) h += `<p>${esc(x)}</p>`; } });
  fecha(); return h;
}
function corpoMaterial(m) {
  const c = m.conteudo || {};
  const fonte = m.fonte_oficial ? `<p class="mt1"><a class="btn-ghost btn-sm" href="${esc(m.fonte_oficial)}" target="_blank" rel="noopener">Fonte oficial</a></p>` : '';
  if (m.tipo === 'aula') return (c.secoes || []).map((sec) => `<h3 class="mat-h">${esc(sec.titulo)}</h3>${textoFmt(sec.texto)}`).join('') || textoFmt(c.texto);
  if (m.tipo === 'revisao') return `<ul class="mat-lista mat-bizus">${(c.pontos || []).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`;
  if (m.tipo === 'mapa_mental') return `<p class="small" style="margin:0 0 8px"><strong>${esc(c.no_central || m.titulo)}</strong></p><ul class="mapa-ul">${(c.ramos || []).map((r) => `<li><strong>${esc(r.label)}</strong>${(r.filhos || []).length ? `<ul class="mapa-ul">${r.filhos.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>`;
  if (m.tipo === 'lei_seca') return `${c.lei ? `<div class="badge">${esc(c.lei)}${c.artigo ? ' · ' + esc(c.artigo) : ''}</div>` : ''}<div class="scrl mt1">${esc(c.texto || '')}</div>${c.observacao ? `<p class="muted small mt1">${esc(c.observacao)}</p>` : ''}${fonte}`;
  if (m.tipo === 'jurisprudencia') return `<div class="juris-trib">${esc([c.tribunal, c.referencia].filter(Boolean).join(' · '))}</div><div class="juris-tese">${esc(c.enunciado || '')}</div>${fonte}`;
  if (m.tipo === 'pdf' && m.url) return `<div class="pdf-card"><div class="pdf-meta">${textoFmt(c.texto)}<div class="muted small">${c.versao ? 'Versão ' + esc(c.versao) + ' · ' : ''}PDF gerado na hora, com as questões e os vídeos atualizados do assunto.</div></div><div class="flex gap2 wrap">${/^\/apostilas\/[\w.-]+\.pdf$/.test(m.url) ? `<button type="button" class="btn-blue btn-sm" data-ler="${esc(m.url)}" data-ler-tit="${esc(m.titulo || '')}" data-ler-ass="${esc(m.assunto_id)}">Ler no site</button>` : ''}<button type="button" class="btn-ghost btn-sm" data-pdf-abrir="${esc(m.assunto_id)}">Abrir PDF</button><button type="button" class="btn-ghost btn-sm" data-pdf-baixar="${esc(m.assunto_id)}">Baixar PDF</button></div><div class="ap-videos" data-apvid="${esc(m.assunto_id)}"></div></div>` + fonte;
  return textoFmt(c.texto) + (m.url ? `<p class="mt1"><a class="btn-blue btn-sm" href="${esc(m.url)}" target="_blank" rel="noopener">Abrir</a></p>` : '') + fonte;
}

/* ---------------- MEU RESUMO ---------------- */
async function renderMeuResumo() {
  abrirResumo();
  const box = $('mrLista'); box.innerHTML = ld();
  try {
    const ns = (await api('/notas')).notas.filter((n) => S.ass[n.assunto_id] && n.texto.trim());
    box.innerHTML = ns.length ? ns.map((n) => `<div class="cob-tema-row link-row" data-ass="${n.assunto_id}"><span><strong>${esc(S.ass[n.assunto_id].nome)}</strong><br><span class="muted small">${esc(n.texto)}</span></span><span class="flex gap1 center"><span class="badge">${esc(S.ass[n.assunto_id].disciplina)}</span><button type="button" class="btn-ghost btn-sm" data-mrdel="${n.assunto_id}" aria-label="Excluir o resumo de ${esc(S.ass[n.assunto_id].nome)}">Excluir</button></span></div>`).join('')
      : emp('Você ainda não escreveu nenhum resumo', 'Escolha a disciplina e o assunto nos filtros acima, escreva o seu resumo com as suas palavras e clique em Salvar. Ele aparece aqui para você revisar quando quiser.');
    $$('#mrLista [data-mrdel]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); excluirResumo(b.dataset.mrdel); }));
    $$('#mrLista [data-ass]').forEach((el) => el.addEventListener('click', () => { const a = S.ass[el.dataset.ass]; selecionar(CASCATAS[2], a.disciplina_id, a.id); abrirResumo(); }));
  } catch (e) { box.innerHTML = emp(e.message); }
}
async function excluirResumo(id) {
  const a = S.ass[id];
  if (!id || !(await confirmar(`Excluir o seu resumo de "${a ? a.nome : 'este assunto'}"? Essa ação não pode ser desfeita.`, 'Excluir resumo'))) return;
  try {
    await api('/notas', { body: { assunto_id: id, excluir: true } });
    if ($('mrAss').value === id) { $('mrTexto').value = ''; }
    $('mrMsg').textContent = 'Resumo excluído'; renderMeuResumo();
  } catch (e) { $('mrMsg').textContent = e.message; }
}
async function abrirResumo() {
  const id = $('mrAss').value;
  $('mrEditor').classList.toggle('hidden', !id); $('mrMsg').textContent = '';
  if (!id) return;
  $('mrTexto').value = '';
  try { const n = (await api('/notas?assunto_id=' + id)).nota; $('mrTexto').value = n ? n.texto : ''; } catch (e) {}
}
$('btnMrExcluir').addEventListener('click', () => excluirResumo($('mrAss').value));
$('btnMrSalvar').addEventListener('click', async () => {
  try { await api('/notas', { body: { assunto_id: $('mrAss').value, texto: $('mrTexto').value } }); $('mrMsg').textContent = 'Salvo'; renderMeuResumo(); } catch (e) { $('mrMsg').textContent = e.message; }
});

/* ---------------- QUESTÕES ---------------- */
let QF = null;
const subNome = (q) => { const as = S.ass[q.assunto_id]; const s = as && q.subassunto_id ? as.subassuntos.find((x) => x.id === q.subassunto_id) : null; return s ? s.nome : ''; };
async function renderQuestoes() {
  const tr = treinoLer();
  if (tr) mostrarLote(tr.questoes, tr.info, tr.desc, '', tr.resp); // continua o treino que estava aberto antes de recarregar
  else { $('qContainer').innerHTML = emp('Escolha a matéria e clique em Começar, ou use um dos treinos rápidos'); $('qInfo').textContent = ''; $('trDesc').textContent = ''; }
  try { QF = await api('/questoes/filtros?' + cq()); } catch (e) { QF = null; }
  const op = (m, vazio, ord) => `<option value="">${vazio}</option>` + Object.keys(m || {}).sort(ord).map((k) => `<option value="${esc(k)}">${esc(k)} (${m[k]})</option>`).join('');
  const sel = (id, html) => { const v = $(id).value; $(id).innerHTML = html; if ([...$(id).options].some((o) => o.value === v)) $(id).value = v; };
  sel('qBanca', op(QF && QF.bancas, 'Todas as bancas')); sel('qCargo', op(QF && QF.cargos, 'Todos os cargos'));
  sel('qAno', op(QF && QF.anos, 'Todos os anos', (x, y) => y - x)); sel('qNivel', op(QF && QF.niveis, 'Todos os níveis'));
}
function paramsQ() {
  const p = [filtroQS(CASCATAS[0])];
  [['qBanca', 'banca'], ['qCargo', 'cargo'], ['qAno', 'ano'], ['qNivel', 'nivel'], ['qOrigem', 'tipo'], ['qEstado', 'estado'], ['qDif', 'dificuldade'], ['qCompat', 'compat']].forEach(([id, k]) => { if ($(id).value) p.push(k + '=' + encodeURIComponent($(id).value)); });
  const b = $('qBusca').value.trim(); if (b.length >= 3) p.push('q=' + encodeURIComponent(b));
  return p;
}
$('btnQ').addEventListener('click', buscarQuestoes);
// Treinos rápidos: escolhem o objetivo e geram o treino na hora.
$$('#trCard [data-treino]').forEach((b) => b.addEventListener('click', () => { $('trModo').value = b.dataset.treino; $('btnTreino').click(); }));
// Mostra quantos filtros extras estão ativos e mantém o painel aberto quando houver algum.
const Q_EXTRAS = ['qSubA', 'qAno', 'qCargo', 'qNivel', 'qOrigem', 'qEstado', 'qBusca'];
function contarFiltrosExtras() {
  const n = Q_EXTRAS.filter((id) => $(id) && $(id).value).length + ($('qCompat').value === 'todas' ? 1 : 0);
  $('qMaisN').textContent = n ? `(${n} ativo${n > 1 ? 's' : ''})` : '';
  if (n) $('qMais').open = true;
}
[...Q_EXTRAS, 'qCompat'].forEach((id) => $(id) && $(id).addEventListener('change', contarFiltrosExtras));
$('qBusca').addEventListener('input', contarFiltrosExtras);
async function buscarQuestoes() {
  const box = $('qContainer'); box.innerHTML = ld('Buscando...'); $('trDesc').textContent = '';
  try {
    const r = await api('/questoes?limit=' + $('qQtd').value + '&' + paramsQ().join('&'));
    mostrarLote(r.questoes, `${plural(r.candidatas, 'questão disponível', 'questões disponíveis')} com estes filtros · exibindo ${r.questoes.length} · banca-alvo do curso: ${r.banca_alvo || '—'}`, '',
      emp('Nenhuma questão publicada para este filtro', 'Tente remover algum filtro ou use “Todos os níveis”.'));
  } catch (e) { box.innerHTML = emp(e.message); }
}
$('btnTreino').addEventListener('click', async () => {
  const box = $('qContainer'); box.innerHTML = ld('Montando seu treino...'); $('trDesc').textContent = '';
  try {
    const r = await api('/treino?modo=' + $('trModo').value + '&qtd=' + $('trQtd').value + '&' + [filtroQS(CASCATAS[0]), ...(($('qCompat').value ? ['compat=' + $('qCompat').value] : []))].join('&'));
    mostrarLote(r.questoes, `Treino com ${plural(r.questoes.length, 'questão', 'questões')} (de ${plural(r.candidatas, 'candidata', 'candidatas')}) · banca-alvo: ${r.banca_alvo || '—'}`, r.descricao + (r.aviso ? ' — ' + r.aviso : ''),
      emp('Nenhuma questão disponível para este objetivo', 'Tente outro objetivo de treino.'));
  } catch (e) { box.innerHTML = emp(e.message); }
});
// Treino em andamento guardado na aba (sessionStorage): sobrevive ao recarregar a página.
const TREINO_K = 'cx-treino';
function treinoLer() { try { const x = JSON.parse(sessionStorage.getItem(TREINO_K) || 'null'); return x && S.curso && x.curso === S.curso.id ? x : null; } catch (e) { return null; } }
function treinoGravar(x) { try { if (x) sessionStorage.setItem(TREINO_K, JSON.stringify(x)); else sessionStorage.removeItem(TREINO_K); } catch (e) {} }
function mostrarLote(qs, info, desc, vazio, resp) {
  const box = $('qContainer');
  $('qInfo').textContent = info || ''; $('trDesc').textContent = desc || '';
  box.innerHTML = qs.length ? qs.map(qCard).join('') : vazio;
  ligarQuestoes(box);
  treinoGravar(qs.length ? { curso: S.curso && S.curso.id, info, desc, questoes: qs, resp: resp || {} } : null);
  Object.entries(resp || {}).forEach(([id, x]) => { const card = box.querySelector(`.qcard[data-q="${id}"]`); if (card) aplicarResposta(card, x.i, x.r); });
}
function qCard(q) {
  const a = S.ass[q.assunto_id], real = q.tipo === 'real', sub = subNome(q);
  const i = (q.enunciado || '').lastIndexOf('\n\n— — —\n');
  const apoio = i >= 0 ? q.enunciado.slice(0, i) : '', enun = i >= 0 ? q.enunciado.slice(i + 8) : q.enunciado;
  const badges = [
    `<span class="badge ${real ? 'q-real' : 'q-aut'}">${real ? '🟦 QUESTÃO REAL' : '🟨 QUESTÃO AUTORAL'}</span>`,
    a ? `<span class="badge">${esc(a.disciplina)}</span><span class="badge">${esc(a.nome)}</span>` : '',
    sub ? `<span class="badge">${esc(sub)}</span>` : '',
    real ? `<span class="badge">${esc(q.banca_ref || q.banca || '')}${q.ano ? ' · ' + q.ano : ''}</span>` : `<span class="badge">Banca de referência: ${esc(q.banca_ref || '—')}</span>`,
    q.banca_alvo === false && q.banca_ref ? '<span class="badge berr">Outra banca (não é a banca-alvo)</span>' : '',
    q.nivel ? `<span class="badge${q.nivel_compat === 'Acima' ? ' berr' : ''}">Nível ${esc(q.nivel)}${q.nivel_compat === 'Acima' ? ' · acima do nível' : q.nivel_compat && q.nivel_compat !== 'Compatível' ? ' · ' + esc(q.nivel_compat) + ' do cargo' : ''}</span>` : '',
    real && q.cargo && !/soldado|guarda civil/i.test(q.cargo) ? `<span class="badge">Cargo: ${esc(q.cargo)}</span>` : '',
    q.dificuldade ? `<span class="badge">${({ facil: 'Fácil', media: 'Média', dificil: 'Difícil' })[q.dificuldade] || ''}</span>` : '',
    q.ultima === true ? '<span class="badge bok">Já acertei</span>' : q.ultima === false ? '<span class="badge berr">Já errei</span>' : '',
  ].join('');
  const origem = [q.origem, real && q.concurso ? q.concurso : '', real && q.numero_questao ? 'questão ' + q.numero_questao : ''].filter(Boolean).join(' · ');
  return `<div class="qcard" data-q="${q.id}"><div class="qmeta">${badges}</div>
    ${apoio ? `<div class="q-apoio">${esc(apoio)}</div>` : ''}<div class="qenunciado">${esc(enun)}</div>${(q.imagens || []).map((im) => `<figure class="q-fig"><a href="${esc(im.url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(im.url)}" alt="${esc(im.alt || 'Figura da questão')}" loading="lazy"></a></figure>`).join('')}
    <div class="opcoes-w">${(q.opcoes || []).map((o, k) => `<button type="button" class="opcao" data-i="${k}"><span class="letra">${String.fromCharCode(65 + k)}</span><span>${esc(o)}</span></button>`).join('')}</div>
    <div class="gab-box hidden"></div>${origem ? `<div class="q-origem muted small">Origem: ${esc(origem)}</div>` : ''}
    <div class="q-acoes"><button type="button" class="btn-ghost btn-sm btn-salvar">${q.salva ? 'Remover dos salvos' : 'Salvar questão'}</button><button type="button" class="btn-ghost btn-sm btn-com" aria-expanded="false">💬 Comentários (<span class="n-com">${q.n_comentarios || 0}</span>)</button></div>
    <div class="q-com hidden"></div></div>`;
}
function ligarQuestoes(box) {
  $$('.qcard', box).forEach((card) => {
    $$('.opcao', card).forEach((b) => b.addEventListener('click', async () => {
      $$('.opcao', card).forEach((x) => { x.disabled = true; });
      try {
        const r = await api('/responder', { body: { questao_id: card.dataset.q, resposta: +b.dataset.i } });
        aplicarResposta(card, +b.dataset.i, r);
        // XP e números do painel atualizam na hora, sem recarregar a página
        registrarXP(r, true);
        const tr = treinoLer(); if (tr && box.id === 'qContainer' && tr.questoes.some((q) => q.id === card.dataset.q)) { tr.resp[card.dataset.q] = { i: +b.dataset.i, r }; treinoGravar(tr); }
      } catch (e) { avisar(e.message); $$('.opcao', card).forEach((x) => { x.disabled = false; }); }
    }));
    const bc = $$('.btn-com', card)[0]; if (bc) bc.addEventListener('click', () => alternarComentarios(card, bc));
    const sv = $$('.btn-salvar', card)[0];
    sv.addEventListener('click', () => { const rem = sv.textContent.startsWith('Remover'); api('/questoes/salvar', { body: { questao_id: card.dataset.q, salvar: rem ? false : true } }).then(() => { sv.textContent = rem ? 'Salvar questão' : 'Remover dos salvos'; }).catch((er) => avisar(er.message)); });
  });
}
// Mostra o gabarito e o comentário de uma questão respondida (também ao restaurar o treino depois de recarregar).
// Atualiza XP, nível, questões e % de acerto na tela logo após uma resposta (Questões, Salvas, Desafio)
// ou um resultado de simulado. O número oficial vem do servidor (r.xp); o resto acompanha sem recarregar.
function registrarXP(r, contaQuestao) {
  const m = S.metrics || (S.metrics = {});
  if (contaQuestao) {
    const n0 = m.questions || 0, ac0 = Math.round(((m.accuracy || 0) / 100) * n0);
    m.questions = n0 + 1; m.accuracy = ((ac0 + (r.correta ? 1 : 0)) / m.questions) * 100;
  }
  if (typeof r.xp === 'number') { m.xp = r.xp; m.nivel = r.nivel || Math.floor(r.xp / 500) + 1; }
  $('xpPill').textContent = (m.xp || 0) + ' XP';
  if (S.view === 'painel') { $('stXP').textContent = m.xp || 0; $('stNivel').textContent = m.nivel || 1; $('stQ').textContent = m.questions || 0; $('stA').textContent = Math.round(m.accuracy || 0) + '%'; }
}
function aplicarResposta(card, marcada, r) {
  {
        $$('.opcao', card).forEach((x) => { x.disabled = true; });
        const b = $$('.opcao', card)[marcada] || $$('.opcao', card)[0];
        $$('.opcao', card)[r.gabarito].classList.add('certa'); if (!r.correta) b.classList.add('errada');
        const g = $$('.gab-box', card)[0];
        const ex = [r.lei_relacionada ? `Lei relacionada: ${esc(r.lei_relacionada)}` : '', r.juris_relacionada ? `Jurisprudência: ${esc(r.juris_relacionada)}` : '', r.legislacao_considerada ? `Legislação considerada: ${esc(r.legislacao_considerada)}` : ''].filter(Boolean);
        g.innerHTML = `<div class="gab-title">${r.correta ? 'Você acertou!' : 'Você errou.'} Gabarito: ${String.fromCharCode(65 + r.gabarito)}</div>${r.comentario ? `<div>${esc(String(r.comentario).replace(/^\s*Gabarito( oficial)?( VUNESP)?\s*:\s*[A-E]\.?\s*/i, ''))}</div>` : '<div class="muted small">Esta questão não tem comentário detalhado.</div>'}${ex.length ? `<div class="muted small mt1">${ex.join(' · ')}</div>` : ''}${r.fonte ? `<div class="muted small mt1">Fonte: ${esc(r.fonte)}</div>` : ''}`;
        if (!r.correta) g.insertAdjacentHTML('beforeend', `<div class="expl"><button type="button" class="btn-blue btn-sm btn-explicar" data-r="${+b.dataset.i}">EXPLICAR POR QUE ERREI</button><div class="expl-box hidden" role="status" aria-live="polite"></div></div>`);
        g.classList.remove('hidden');
        const be = $$('.btn-explicar', g)[0]; if (be) be.addEventListener('click', () => explicarErro(card, be));
  }
}

/* ---------------- EXPLICAR POR QUE ERREI (IA, só com os dados da questão) ---------------- */
async function explicarErro(card, btn) {
  const box = $$('.expl-box', card)[0];
  btn.disabled = true; box.className = 'expl-box'; box.innerHTML = ld('Analisando o seu erro... pode levar alguns segundos');
  try {
    const r = await api('/questoes/explicar', { body: { questao_id: card.dataset.q, resposta: +btn.dataset.r } });
    box.innerHTML = `<div class="expl-tx">${textoFmt(r.texto)}</div><p class="expl-aviso muted small">Explicação gerada por IA a partir do comentário e da Lei Seca do assunto. Confira a fonte oficial.</p>`;
    btn.textContent = 'Explicação abaixo'; // a explicação fica na tela; novo pedido só ao recarregar a questão (evita gastar o limite diário)
  } catch (e) {
    box.className = 'expl-box expl-erro';
    box.innerHTML = `<p class="small">${esc(e.message || 'Não foi possível gerar a explicação agora.')}</p>`;
    btn.disabled = false; // se foi falha temporária, o aluno pode tentar de novo
  }
}
/* ---------------- COMENTÁRIOS DOS ALUNOS NAS QUESTÕES ---------------- */
function quandoCom(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'agora há pouco'; if (s < 3600) return Math.floor(s / 60) + ' min'; if (s < 86400) return Math.floor(s / 3600) + ' h';
  if (s < 86400 * 30) return Math.floor(s / 86400) + ' d'; return new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}
async function alternarComentarios(card, btn) {
  const box = $$('.q-com', card)[0], abrir = box.classList.contains('hidden');
  box.classList.toggle('hidden', !abrir); btn.setAttribute('aria-expanded', String(abrir));
  if (abrir) await carregarComentarios(card);
}
async function carregarComentarios(card) {
  const box = $$('.q-com', card)[0]; box.innerHTML = ld('Carregando comentários...');
  try {
    const cs = (await api('/questoes/comentarios?questao_id=' + card.dataset.q)).comentarios;
    $$('.n-com', card)[0].textContent = cs.length;
    const raiz = cs.filter((c) => !c.parent_id), filhos = {}; cs.filter((c) => c.parent_id).forEach((c) => { (filhos[c.parent_id] = filhos[c.parent_id] || []).push(c); });
    const item = (c, resp) => `<div class="com${resp ? ' com-resp' : ''}" data-c="${c.id}"><div class="com-hd"><strong>${esc(c.autor)}</strong>${c.eh_admin ? '<span class="badge bok">Equipe</span>' : ''}<span class="muted small">${quandoCom(c.criado_em)}${c.editado_em ? ' · editado' : ''}</span></div><div class="com-tx">${esc(c.texto)}</div><div class="com-ac">${resp ? '' : '<button type="button" class="link-btn" data-a="resp">Responder</button>'}${c.meu ? '<button type="button" class="link-btn" data-a="edit">Editar</button>' : ''}${c.meu || S.admin ? '<button type="button" class="link-btn" data-a="del">Excluir</button>' : ''}${c.meu ? '' : '<button type="button" class="link-btn" data-a="rep">Denunciar</button>'}</div></div>`;
    box.innerHTML = `<div class="com-lista">${raiz.length ? raiz.map((c) => item(c, false) + (filhos[c.id] || []).map((f) => item(f, true)).join('')).join('') : '<div class="muted small">Seja o primeiro a comentar. Tire dúvidas, compartilhe macetes e ajude os colegas.</div>'}</div>
      <form class="com-form"><textarea maxlength="1500" rows="2" placeholder="Escreva seu comentário (respeito acima de tudo)" aria-label="Comentário"></textarea><div class="com-form-ac"><span class="muted small com-msg" role="status"></span><button type="submit" class="btn-blue btn-sm">Comentar</button></div></form>`;
    const form = $$('.com-form', box)[0], ta = $$('textarea', form)[0], msg = $$('.com-msg', form)[0]; let parent = null;
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); msg.textContent = '';
      try { await api('/questoes/comentarios', { body: { questao_id: card.dataset.q, texto: ta.value, parent_id: parent } }); await carregarComentarios(card); } catch (er) { msg.textContent = er.message; }
    });
    $$('.com [data-a]', box).forEach((b) => b.addEventListener('click', async () => {
      const id = b.closest('.com').dataset.c, ac = b.dataset.a;
      try {
        if (ac === 'resp') { parent = id; ta.focus(); msg.textContent = 'Respondendo a ' + b.closest('.com').querySelector('strong').textContent; }
        else if (ac === 'del') { if ((await confirmar('Excluir este comentário?'))) { await api('/questoes/comentarios/excluir', { body: { id } }); await carregarComentarios(card); } }
        else if (ac === 'edit') { const atual = b.closest('.com').querySelector('.com-tx').textContent; const t = (await pedir('Editar comentário:', atual)); if (t && t.trim() && t !== atual) { await api('/questoes/comentarios/editar', { body: { id, texto: t } }); await carregarComentarios(card); } }
        else if (ac === 'rep') { if ((await confirmar('Denunciar este comentário como inadequado?'))) { await api('/questoes/comentarios/denunciar', { body: { id } }); b.textContent = 'Denunciado'; b.disabled = true; } }
      } catch (er) { avisar(er.message); }
    }));
  } catch (e) { box.innerHTML = emp(e.message); }
}
async function renderSalvas() {
  const box = $('salvasLista'); box.innerHTML = ld();
  try { const qs = (await api('/questoes/salvas')).questoes; box.innerHTML = qs.length ? qs.map(qCard).join('') : emp('Nenhuma questão salva'); ligarQuestoes(box); } catch (e) { box.innerHTML = emp(e.message); }
}

/* ---------------- DESAFIO DO DIA + RANKING + KUDOS ---------------- */
const fmtTempo = (s) => (s >= 60 ? Math.floor(s / 60) + ' min ' : '') + (s % 60) + ' s';
async function renderDesafio() {
  const lista = $('dsLista'); lista.innerHTML = ld('Carregando o desafio de hoje...'); $('dsMsg').textContent = '';
  try {
    const d = await api('/desafio?' + cq());
    const resp = (d.meu && d.meu.respostas) || {};
    $('dsTit').textContent = `Desafio de hoje — ${S.curso.nome}`;
    const info = () => { const n = Object.keys(resp).length, ac = Object.values(resp).filter((x) => x.ok).length; $('dsInfo').textContent = n >= d.total ? `Concluído: ${ac} de ${d.total} acertos. Volte amanhã para um novo desafio.` : `${n} de ${d.total} respondidas${n ? ` · ${ac} ${ac === 1 ? 'acerto' : 'acertos'}` : ''}. O tempo conta da primeira resposta até a última.`; };
    info();
    lista.innerHTML = d.questoes.map(qCard).join('');
    $$('#dsLista .qcard').forEach((card) => {
      ['.btn-salvar', '.btn-com'].forEach((s) => { const e = card.querySelector(s); if (e) e.remove(); });
      const marcar = (i, r) => aplicarResposta(card, i, { ...r, correta: r.correta });
      if (resp[card.dataset.q]) {
        api('/desafio/responder', { body: { curso_id: S.curso.id, questao_id: card.dataset.q, resposta: resp[card.dataset.q].r } }).then((r) => marcar(resp[card.dataset.q].r, r)).catch(() => {});
      }
      $$('.opcao', card).forEach((b) => b.addEventListener('click', async () => {
        $$('.opcao', card).forEach((x) => { x.disabled = true; });
        try {
          const r = await api('/desafio/responder', { body: { curso_id: S.curso.id, questao_id: card.dataset.q, resposta: +b.dataset.i } });
          marcar(+b.dataset.i, r); resp[card.dataset.q] = { r: +b.dataset.i, ok: r.correta }; info();
          if (!r.ja_respondida) registrarXP(r, true);
          if (r.concluido) carregarRankingDesafio();
        } catch (e) { $$('.opcao', card).forEach((x) => { x.disabled = false; }); avisar(e.message); }
      }));
    });
  } catch (e) { lista.innerHTML = emp(e.message); }
  carregarRankingDesafio();
}
async function carregarRankingDesafio() {
  const box = $('dsRanking'); box.innerHTML = ld();
  try {
    const r = await api('/desafio/ranking?' + cq());
    $('dsKudosInfo').textContent = `Reconheça o esforço dos colegas com um kudos: até ${r.kudos_limite} por dia, 1 por pessoa. Você ainda tem ${r.kudos_restam} hoje.`;
    box.innerHTML = r.ranking.length ? `<div class="tbl-wrap"><table class="tbl ds-rank"><thead><tr><th>#</th><th>Aluno</th><th>Acertos</th><th>Tempo</th><th>Kudos</th><th></th></tr></thead><tbody>${r.ranking.map((x) => `<tr${x.eu ? ' class="ds-eu"' : ''}><td>${x.pos}º</td><td>${esc(x.nome)}${x.eu ? ' <span class="badge bgold">você</span>' : ''}</td><td>${x.acertos}/${x.total}</td><td>${fmtTempo(x.tempo_s)}</td><td>${x.kudos}</td><td>${x.eu ? '' : `<button type="button" class="btn-ghost btn-sm" data-kudos="${esc(x.id)}" ${x.ja_dei || !r.kudos_restam ? 'disabled' : ''}>${x.ja_dei ? 'Kudos enviado' : 'Dar kudos'}</button>`}</td></tr>`).join('')}</tbody></table></div>`
      : emp('Ninguém concluiu o desafio de hoje ainda', 'Seja o primeiro: responda as 5 questões acima.');
    $$('#dsRanking [data-kudos]').forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true;
      try { await api('/kudos', { body: { curso_id: S.curso.id, para: b.dataset.kudos } }); $('dsMsg').textContent = 'Kudos enviado!'; carregarRankingDesafio(); }
      catch (e) { $('dsMsg').textContent = e.message; b.disabled = false; }
    }));
  } catch (e) { box.innerHTML = emp(e.message); }
}

/* ---------------- CHAT X (mentor) ---------------- */
const CHAT = { hist: [], curso: null, ocupado: false };
const CHAT_SUG = ['O que estudar hoje?', 'Tenho 2 horas hoje', 'Qual minha matéria mais fraca?', 'Onde mais erro?', 'Minha revisão de amanhã', 'Como está minha evolução?', 'Montar meu cronograma'];
function chatAdd(papel, texto, acoes) {
  const log = $('chatLog'); const d = document.createElement('div'); d.className = 'chat-msg ' + (papel === 'user' ? 'eu' : 'x');
  // A IA devolve **negrito** em texto puro: vira negrito de verdade, montado nó a nó (nunca innerHTML, o texto vem do modelo).
  if (papel === 'user') d.textContent = texto;
  else String(texto).split(/(\*\*[^*\n]+\*\*)/).forEach((parte) => {
    if (/^\*\*[^*\n]+\*\*$/.test(parte)) { const s = document.createElement('strong'); s.textContent = parte.slice(2, -2); d.appendChild(s); }
    else if (parte) d.appendChild(document.createTextNode(parte));
  });
  if (acoes && acoes.length) {
    const w = document.createElement('div'); w.className = 'chat-acoes';
    const extra = []; const est = acoes.find((x) => x.tipo === 'estudar' && x.assunto_id);
    if (est && !acoes.some((x) => x.tipo === 'lei')) extra.push({ tipo: 'lei', rotulo: 'ABRIR LEI SECA', assunto_id: est.assunto_id });
    if (est && !acoes.some((x) => x.tipo === 'aula')) extra.push({ tipo: 'aula', rotulo: 'ABRIR AULA', assunto_id: est.assunto_id });
    const vistos = new Set(); // nunca mostra o mesmo botão duas vezes
    [...acoes, ...extra].filter((ac) => { const k = String(ac.rotulo).trim().toUpperCase(); if (vistos.has(k)) return false; vistos.add(k); return true; }).forEach((ac) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn-ghost btn-sm'; b.textContent = ac.rotulo; b.addEventListener('click', () => chatAcao(ac)); w.appendChild(b); });
    d.appendChild(w);
  }
  log.appendChild(d); log.scrollTop = log.scrollHeight; return d;
}
async function chatAcao(ac) {
  const id = ac.assunto_id;
  if (['estudar', 'aula', 'flashcards', 'lei'].includes(ac.tipo) && (!id || !S.ass[id])) { chatAdd('x', 'Esse assunto não pertence ao curso atual. Abra a lista de disciplinas para escolher.'); return showView('materias'); }
  if (ac.tipo === 'estudar') return showView('assunto', id);
  if (ac.tipo === 'aula') return abrirPasso('aula', id);
  if (ac.tipo === 'flashcards') return abrirPasso('flashcard', id);
  if (ac.tipo === 'lei') return abrirPasso('lei_seca', id);
  if (ac.tipo === 'revisar') return showView('revisoes');
  if (ac.tipo === 'simulado') return showView('simulados');
  if (ac.tipo === 'treino') { showView('questoes'); if ($('trModo').querySelector(`option[value="${ac.modo}"]`)) $('trModo').value = ac.modo; if (ac.qtd) $('trQtd').value = String(ac.qtd); return $('btnTreino').click(); }
  if (ac.tipo === 'plano') { showView('estudar'); $('eaTempo').value = Math.max(20, Math.min(600, ac.minutos || 90)); return gerarEA(); }
  if (ac.tipo === 'cronograma') { showView('cronograma'); await carregarCronograma(); $('cronoH').value = Math.max(1, Math.min(14, Math.round((ac.minutos || 120) / 60 * 2) / 2)); return $('btnCrono').click(); }
  showView('materias');
}
async function chatEnviar(txt) {
  txt = (txt || '').trim(); if (!txt || CHAT.ocupado) return;
  CHAT.ocupado = true; $('chatSend').disabled = true; $('chatInp').value = '';
  chatAdd('user', txt); const esp = chatAdd('x', 'Analisando seus dados...');
  try {
    const r = await api('/chatx', { body: { curso_id: S.curso.id, mensagem: txt, historico: CHAT.hist.slice(-6) } });
    esp.remove(); chatAdd('x', r.texto, r.acoes); chatLimites();
    CHAT.hist.push({ role: 'user', content: txt }, { role: 'assistant', content: r.texto });
  } catch (e) { esp.textContent = e.message || 'Não consegui responder agora.'; }
  CHAT.ocupado = false; $('chatSend').disabled = false; $('chatInp').focus();
}
// Mostra ao aluno quanto já usou da IA: Chat X 10 mensagens por dia; correção de redação 1 por semana.
async function chatLimites() {
  const el = $('chatLim'); if (!el) return;
  try {
    const l = (await api('/ia/limites')).limites || []; const g = (f) => l.find((x) => x.funcao === f);
    const c = g('chatx'), r = g('redacao');
    el.textContent = [c ? `Chat X: ${c.usado} de ${c.limite} mensagens com IA hoje (renova à meia-noite)` : '', r ? `Correção de redação: ${r.usado} de ${r.limite} nesta semana (renova na segunda-feira)` : ''].filter(Boolean).join(' · ');
  } catch (e) { el.textContent = 'Limites: Chat X 10 mensagens por dia · correção de redação 1 por semana.'; }
}
function renderChatX() {
  chatLimites();
  if (CHAT.curso !== S.curso.id) { CHAT.curso = S.curso.id; CHAT.hist = []; $('chatLog').innerHTML = ''; chatAdd('x', `Olá! Sou o Chat X, seu mentor no ${S.curso.nome}. Posso dizer o que estudar hoje, onde você mais erra, sua matéria mais fraca, suas revisões e montar seu plano ou cronograma — sempre com os seus dados reais. Como posso ajudar?`); }
  $('chatSug').innerHTML = CHAT_SUG.map((s) => `<button type="button" class="btn-ghost btn-sm">${esc(s)}</button>`).join('');
  $$('#chatSug button').forEach((b) => b.addEventListener('click', () => chatEnviar(b.textContent)));
}
$('chatForm').addEventListener('submit', (e) => { e.preventDefault(); chatEnviar($('chatInp').value); });

/* ---------------- SIMULADOS (acervo por link do Drive) ---------------- */
const driveId = (u) => { const m = /\/d\/([^/?#]+)/.exec(u || '') || /[?&]id=([^&]+)/.exec(u || ''); return m ? m[1] : null; };
const driveView = (u) => { const id = driveId(u); return id ? `https://drive.google.com/file/d/${id}/view` : u; };
const driveDl = (u) => { const id = driveId(u); return id ? `https://drive.google.com/uc?export=download&id=${id}` : u; };
const lnk = (href, txt, cls) => `<a class="btn-ghost btn-sm ${cls || ''}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${txt}</a>`;
function simCard(s, rs) {
  const igual = s.gabaritoUrl && s.gabaritoUrl === s.comentarioUrl;
  const acoes = [
    s.provaUrl ? lnk(driveView(s.provaUrl), 'Ver prova online') + lnk(driveDl(s.provaUrl), 'Baixar prova') : '<span class="muted small">Prova ainda não disponível</span>',
    s.gabaritoUrl ? lnk(driveView(s.gabaritoUrl), igual ? 'Gabarito comentado' : 'Gabarito') : '',
    s.comentarioUrl && !igual ? lnk(driveView(s.comentarioUrl), 'Gabarito comentado') : '',
  ].join('');
  const ult = rs[0] ? `<div class="small mt1">Último resultado: <strong>${rs[0].acertos}/${rs[0].total}</strong> (${Math.round(rs[0].acertos / rs[0].total * 100)}%) em ${new Date(rs[0].criado_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}${rs.length > 1 ? ` · ${rs.length} tentativas` : ''}</div>` : '';
  return `<div class="card sim-card" data-sim="${s.id}"><div class="card-title">${esc(s.titulo)}</div>
    <div class="qmeta">${s.tipo ? `<span class="badge ${/real/i.test(s.tipo) ? 'q-real' : 'q-aut'}">${esc(s.tipo)}</span>` : ''}${s.numero ? `<span class="badge">Nº ${s.numero}</span>` : ''}${s.data ? `<span class="badge">${new Date(s.data + 'T12:00:00').toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</span>` : ''}${s.banca ? `<span class="badge">${esc(s.banca)}</span>` : ''}${s.ano ? `<span class="badge">${esc(s.ano)}</span>` : ''}${s.cargo ? `<span class="badge">${esc(s.cargo)}</span>` : ''}</div>
    ${s.descricao ? `<p class="muted small">${esc(s.descricao)}</p>` : ''}<div class="sim-acoes">${acoes}</div>${ult}
    <details class="sim-reg"><summary>Registrar meu resultado</summary><div class="filters mt1"><div class="fgroup"><label>Acertos</label><input type="number" min="0" max="300" class="sr-ac"></div><div class="fgroup"><label>Total de questões</label><input type="number" min="1" max="300" value="60" class="sr-tt"></div><div class="fgroup"><label>Tempo (min, opcional)</label><input type="number" min="0" max="600" class="sr-tm"></div><button type="button" class="btn-blue btn-sm sr-ok">Registrar</button></div><div class="muted small sr-msg" role="status"></div></details></div>`;
}
let SIM_CAT = 'prova_real';
$$('#simTabs .tab').forEach((t) => t.addEventListener('click', () => { SIM_CAT = t.dataset.st; renderSimulados(); }));
async function renderSimulados() {
  const box = $('simLista'); box.innerHTML = skel(4);
  $$('#simTabs .tab').forEach((x) => x.classList.toggle('on', x.dataset.st === SIM_CAT));
  $('simTabInfo').textContent = SIM_CAT === 'prova_real' ? 'Provas oficiais de concursos anteriores, em ordem cronológica.' : 'Simulados exclusivos do Bizu: cada um tem seu próprio conjunto de questões, sem repetição entre eles nem com as provas reais.';
  try {
    const dAll = await api('/simulados-drive?' + cq());
    // Mostra só as abas que têm conteúdo neste curso e abre na que tem (ex.: GCM não tem provas reais).
    const cats = new Set(dAll.simulados.map((s) => s.categoria || 'prova_real'));
    $$('#simTabs .tab').forEach((x) => x.classList.toggle('hidden', cats.size > 0 && !cats.has(x.dataset.st)));
    if (cats.size && !cats.has(SIM_CAT)) {
      SIM_CAT = [...cats][0];
      $$('#simTabs .tab').forEach((x) => x.classList.toggle('on', x.dataset.st === SIM_CAT));
      $('simTabInfo').textContent = SIM_CAT === 'prova_real' ? 'Provas oficiais de concursos anteriores, em ordem cronológica.' : 'Simulados exclusivos do Bizu: cada um tem seu próprio conjunto de questões, sem repetição entre eles nem com as provas reais.';
    }
    const d = { ...dAll, simulados: dAll.simulados.filter((s) => (s.categoria || 'prova_real') === SIM_CAT).sort((x, y) => (x.numero || 0) - (y.numero || 0)) }; const por = {}; d.resultados.forEach((r) => { (por[r.simulado_id] = por[r.simulado_id] || []).push(r); });
    box.innerHTML = d.simulados.length ? `<div class="sim-grid">${d.simulados.map((s) => simCard(s, por[s.id] || [])).join('')}</div>` : emp(SIM_CAT === 'prova_real' ? 'Nenhuma prova real publicada para este curso ainda' : 'Os simulados deste curso serão publicados em breve', 'O administrador publica por aqui assim que estiverem prontos.');
    $$('.sim-card', box).forEach((c) => $$('.sr-ok', c)[0].addEventListener('click', async () => {
      const ac = parseInt($$('.sr-ac', c)[0].value, 10), tt = parseInt($$('.sr-tt', c)[0].value, 10), msg = $$('.sr-msg', c)[0];
      if (!(ac >= 0) || !(tt >= 1) || ac > tt) { msg.textContent = 'Informe acertos e total válidos.'; return; }
      try { const r = await api('/simulados-drive/resultado', { body: { simulado_id: c.dataset.sim, acertos: ac, total: tt, tempo_min: parseInt($$('.sr-tm', c)[0].value, 10) || null } }); registrarXP(r, false); renderSimulados(); } catch (e) { msg.textContent = e.message; }
    }));
    const nome = {}; d.simulados.forEach((s) => { nome[s.id] = s.titulo; });
    $('simHist').innerHTML = d.resultados.length ? d.resultados.map((h) => `<div class="cob-tema-row"><span>${esc(nome[h.simulado_id] || 'Simulado')} · ${new Date(h.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</span><span><span class="badge">${h.acertos}/${h.total} · ${Math.round(h.acertos / h.total * 100)}%</span> <button type="button" class="btn-ghost btn-sm" data-delres="${h.id}">Excluir</button></span></div>`).join('') : emp('Nenhum simulado registrado ainda');
    $$('#simHist [data-delres]').forEach((b) => b.addEventListener('click', async () => { if ((await confirmar('Excluir este resultado?'))) { await api('/simulados-drive/resultado/excluir', { body: { id: b.dataset.delres } }).catch((e) => avisar(e.message)); renderSimulados(); } }));
  } catch (e) { box.innerHTML = emp(e.message); }
}

/* ---------------- REVISÕES ---------------- */
function revCard(r) {
  const cor = r.vencida ? 'var(--err)' : r.hoje ? 'var(--warn)' : 'var(--info)';
  const lbl = r.vencida ? 'Vencida' : r.hoje ? 'Hoje' : nomeDia(r.vence_em, { day: '2-digit', month: '2-digit' });
  return `<div class="rev-card"><div class="rev-dot" style="background:${cor}"></div><div class="rev-info"><div class="rev-tema">${esc(r.assunto)}</div><div class="rev-meta">${esc(r.disciplina)} — revisão de ${r.tipo === '24h' ? '24 horas' : r.tipo === '7dias' ? '7 dias' : '30 dias'} · ${lbl}</div></div>
    <div class="rev-actions"><button type="button" class="btn-blue btn-sm" onclick="showView('assunto','${r.assunto_id}')">Revisar</button><button type="button" class="btn-ghost btn-sm" onclick="revFeita('${r.id}')">Feita</button></div></div>`;
}
async function renderRevisoes() {
  const box = $('revLista'); box.innerHTML = skel(4);
  try {
    const r = await api('/revisoes?' + cq()); badgeRev(r.total);
    // Uma só fonte: o selo do menu, o Painel e esta tela usam o mesmo total
    // (para hoje/vencidas). A lista mostra também as dos próximos 7 dias.
    const resumo = `<p class="muted small mb2"><strong>${r.total || 0}</strong> para hoje ou ${(r.total || 0) === 1 ? 'vencida' : 'vencidas'} · <strong>${r.total_proximas ?? r.revisoes.length}</strong> nos próximos 7 dias</p>`;
    box.innerHTML = r.revisoes.length ? resumo + r.revisoes.map(revCard).join('') : resumo + emp('Nenhuma revisão pendente', 'As revisões são criadas automaticamente quando você resolve questões de um assunto.');
  } catch (e) { box.innerHTML = emp(e.message); }
}
window.revFeita = async (id) => { try { await api('/revisoes/feita', { body: { id } }); } catch (e) {} if (S.view === 'painel') renderPainel(); else renderRevisoes(); };

/* ---------------- NOTÍCIAS DOS CONCURSOS ---------------- */
const NOT = { filtro: 'curso', seq: 0 };
const NOT_TIPO = { edital: 'Edital', autorizacao: 'Autorização', comissao: 'Comissão', banca: 'Banca', inscricoes: 'Inscrições', cronograma: 'Cronograma', resultado: 'Resultado', prova: 'Prova', outro: 'Notícia' };
async function carregarNoticias() {
  const box = $('notLista'); if (!box) return; const seq = ++NOT.seq;
  box.innerHTML = ld();
  try {
    const ns = (await api('/noticias' + (NOT.filtro === 'curso' ? '?' + cq() : ''))).noticias;
    if (seq !== NOT.seq) return;
    if (!ns.length) { box.innerHTML = `<p class="muted small">Nenhuma notícia confirmada no momento${NOT.filtro === 'curso' ? ' para este curso' : ''}.</p>`; return; }
    box.innerHTML = `<ul class="not-lista">${ns.slice(0, 12).map((n) => `<li class="not-item">
      <div class="not-meta"><span class="badge">${esc(NOT_TIPO[n.tipo] || 'Notícia')}</span>${n.oficial ? '<span class="badge bok" title="Publicada pelo órgão ou pela banca">Fonte oficial</span>' : ''}<span class="muted small">${esc(n.concurso)} · ${esc(nomeDia(n.publicado_em, { day: '2-digit', month: '2-digit', year: 'numeric' }))}</span></div>
      <a class="not-tit" href="${esc(n.fonte_url)}" target="_blank" rel="noopener">${esc(n.titulo)}</a>
      <p class="small not-res">${esc(n.resumo)}</p>
      <div class="muted small">Fonte: <a href="${esc(n.fonte_url)}" target="_blank" rel="noopener">${esc(n.fonte_nome)}</a></div></li>`).join('')}</ul>`;
  } catch (e) { if (seq === NOT.seq) box.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; }
}
$$('#notCard [data-not]').forEach((b) => b.addEventListener('click', () => {
  NOT.filtro = b.dataset.not;
  $$('#notCard [data-not]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
  carregarNoticias();
}));

/* ---------------- REDAÇÃO ---------------- */
let RED = { id: null, tema_id: null, arquivo: null };
const IA = { status: null };
function renderRedacao() {
  api('/ia/limites').then((d) => { const r = (d.limites || []).find((x) => x.funcao === 'redacao'); if (r && $('redLim')) $('redLim').textContent = `Correção de redação por IA: você usou ${r.usado} de ${r.limite} nesta semana (renova na segunda-feira).`; }).catch(() => {});
  const c = S.curso;
  if (!c) { $('redSub').textContent = 'Carregando o curso...'; return; } // curso ainda não carregado após o login
  $('redSub').textContent = `${c.nome} — escreva, guarde e acompanhe suas redações`;
  $('redFormato').innerHTML = `<div class="card-title">Formato cobrado</div><p class="small">${esc(c.redacao_formato || 'Consulte o edital.')}</p>`;
  contarRed(); statusIA();
}
$$('#redTabs .tab').forEach((t) => t.addEventListener('click', () => {
  $$('#redTabs .tab').forEach((x) => x.classList.toggle('on', x === t));
  $$('#v-redacao [data-rp]').forEach((p) => p.classList.toggle('hidden', p.dataset.rp !== t.dataset.rt));
  if (t.dataset.rt === 'temas') carregarTemasRed(); if (t.dataset.rt === 'minhas') carregarMinhasRed();
}));
function abaRed(n) { $$('#redTabs .tab').find((t) => t.dataset.rt === n).click(); }
function contarRed() {
  const t = $('redTexto').value; const pal = (t.match(/\S+/g) || []).length;
  const linhas = t.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 75)), 0) * (t ? 1 : 0);
  $('redContagem').innerHTML = `<span>${pal} palavras</span><span>≈ ${linhas} linhas manuscritas (estimativa de 75 caracteres por linha)</span>`;
}
$('redTexto').addEventListener('input', contarRed);
async function salvarRed(status) {
  try {
    const r = await api('/redacoes/salvar', { body: { id: RED.id, curso_id: S.curso.id, tema_id: RED.tema_id, tema_livre: $('redTema').value, titulo: $('redTituloInp').value, texto: $('redTexto').value, status } });
    RED.id = r.id;
    const arq = RED.arquivo; let avisoArq = '';
    if (arq) {
      // O texto é o que vale: se o arquivo original não puder ser guardado, a redação continua salva e pode ser corrigida.
      $('redMsg').textContent = 'Guardando o arquivo...';
      try { await api('/redacoes/anexo', { body: { id: r.id, nome: arq.nome, mime: arq.mime, base64: arq.base64 } }); if (RED.arquivo === arq) RED.arquivo = null; }
      catch (ea) { avisoArq = ' (O arquivo original não pôde ser guardado: ' + ea.message + ')'; }
    }
    $('redMsg').textContent = (status === 'finalizada' ? 'Redação finalizada e guardada em Minhas redações.' : 'Rascunho salvo.') + avisoArq;
    return true;
  } catch (e) { $('redMsg').textContent = e.message; return false; }
}
/* Envio de arquivo: o texto é extraído no próprio navegador (PDF com pdf.js, DOCX com mammoth) e o original é guardado no servidor. */
const carregarScript = (src) => new Promise((ok, erro) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => erro(new Error('Não foi possível carregar o leitor de arquivos. Verifique a conexão.')); document.head.appendChild(s); });
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', PDFJS_W = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js', MAMMOTH = 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js';
async function extrairTexto(arq) {
  const buf = await arq.arrayBuffer();
  if (/\.pdf$/i.test(arq.name) || arq.type === 'application/pdf') {
    await carregarScript(PDFJS); window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_W;
    const doc = await window.pdfjsLib.getDocument({ data: buf.slice(0) }).promise; const partes = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i); const tc = await pg.getTextContent(); let linha = '', y = null; const linhas = [];
      tc.items.forEach((it) => { const yy = Math.round(it.transform[5]); if (y !== null && Math.abs(yy - y) > 2) { linhas.push(linha); linha = ''; } linha += it.str; y = yy; if (it.hasEOL) { linhas.push(linha); linha = ''; y = null; } });
      if (linha) linhas.push(linha);
      // une as linhas de um mesmo parágrafo: quebra só depois de ponto final, interrogação, exclamação ou dois-pontos
      partes.push(linhas.map((l) => l.trim()).filter(Boolean).reduce((acc, l) => (acc && !/[.!?:”"]$/.test(acc.slice(-1)) ? acc + ' ' + l : acc ? acc + '\n' + l : l), ''));
    }
    return { texto: partes.join('\n\n'), mime: 'application/pdf', buf };
  }
  if (/\.docx$/i.test(arq.name)) {
    await carregarScript(MAMMOTH);
    const r = await window.mammoth.extractRawText({ arrayBuffer: buf.slice(0) });
    return { texto: r.value, mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buf };
  }
  if (/\.txt$/i.test(arq.name) || arq.type === 'text/plain') return { texto: new TextDecoder('utf-8').decode(buf), mime: 'text/plain', buf };
  throw new Error('Formato não aceito. Envie PDF, DOCX ou TXT.');
}
const paraBase64 = (buf) => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
$('redArquivo').addEventListener('change', async (e) => {
  const arq = e.target.files[0]; e.target.value = ''; if (!arq) return;
  const info = $('redArqInfo');
  if (arq.size > 5 * 1024 * 1024) { info.textContent = 'O arquivo deve ter até 5 MB.'; return; }
  info.textContent = 'Lendo o arquivo...';
  try {
    const r = await extrairTexto(arq);
    const texto = r.texto.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if ((texto.match(/\S+/g) || []).length < 20) {
      if (r.mime === 'application/pdf') { info.textContent = 'Este PDF parece ser uma digitalização (sem texto). Lendo a letra com IA...'; await transcreverRedacao([arq]); return; }
      info.textContent = 'Não encontrei texto neste arquivo. Se for foto ou digitalização de manuscrito, use o botão “Foto da redação escrita à mão”.'; return;
    }
    $('redTexto').value = texto; contarRed();
    RED.arquivo = { nome: arq.name, mime: r.mime, base64: paraBase64(r.buf) };
    info.textContent = `Texto extraído de “${arq.name}”.`;
    info.textContent += ' Confira o texto abaixo e clique em “Corrigir com IA” quando estiver pronto (1 correção por semana). O arquivo é guardado quando você salvar.';
  } catch (er) { info.textContent = er.message; }
});
// Foto da redação manuscrita: a imagem é reduzida no navegador (até ~1800 px, JPEG) e a IA transcreve o texto.
function reduzirImagem(arq) {
  return new Promise((ok, erro) => {
    const url = URL.createObjectURL(arq); const im = new Image();
    im.onload = () => {
      const max = 1800, k = Math.min(1, max / Math.max(im.width, im.height));
      const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      ok({ mime: 'image/jpeg', base64: c.toDataURL('image/jpeg', 0.85).split(',')[1], nome: arq.name.replace(/\.[^.]+$/, '') + '.jpg' });
    };
    im.onerror = () => { URL.revokeObjectURL(url); erro(new Error(`Não consegui abrir “${arq.name}”. Envie a foto em JPG ou PNG.`)); };
    im.src = url;
  });
}
async function transcreverRedacao(arqs) {
  const info = $('redArqInfo');
  await statusIA();
  if (!IA.status.transcricao) { info.textContent = 'A leitura de redação escrita à mão ainda não foi ativada pela administração. Por enquanto, digite o texto no campo abaixo.'; return; }
  try {
    const arquivos = [];
    for (const f of arqs) {
      if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
        if (f.size > 5 * 1024 * 1024) throw new Error('O PDF deve ter até 5 MB.');
        arquivos.push({ mime: 'application/pdf', base64: paraBase64(await f.arrayBuffer()), nome: f.name });
      } else arquivos.push(await reduzirImagem(f));
    }
    info.textContent = `Lendo a sua letra (${arquivos.length} ${arquivos.length > 1 ? 'páginas' : 'página'})... pode levar até 1 minuto.`;
    $('redFoto').disabled = true;
    const r = await api('/redacoes/transcrever', { body: { arquivos: arquivos.map(({ mime, base64 }) => ({ mime, base64 })) } });
    $('redTexto').value = r.texto; contarRed();
    RED.arquivo = { nome: arquivos[0].nome, mime: arquivos[0].mime, base64: arquivos[0].base64 };
    info.innerHTML = `<strong>Texto transcrito.</strong> Confira com a sua folha e corrija o que a IA tiver lido errado${r.ilegiveis ? ` (há ${plural(r.ilegiveis, 'trecho marcado', 'trechos marcados')} como [ilegível])` : ''}. Os erros de português que você cometeu foram mantidos de propósito, para a correção apontar. Depois clique em “Corrigir com IA” (1 correção por semana).`;
    $('redTexto').focus();
  } catch (e) { info.textContent = e.message; }
  finally { $('redFoto').disabled = false; }
}
$('redFoto').addEventListener('change', async (e) => {
  const arqs = [...e.target.files].slice(0, 3); e.target.value = ''; if (!arqs.length) return;
  await transcreverRedacao(arqs);
});
async function statusIA() {
  try { IA.status = IA.status || (await api('/ia/status')); } catch (e) { IA.status = { redacao: false, transcricao: false }; }
  const b = $('btnRedCorrigir'); b.disabled = !IA.status.redacao;
  b.title = IA.status.redacao ? 'Corrige pelos critérios da banca, com nota e justificativa' : 'A correção por IA ainda não foi ativada pela administração';
}
async function corrigirRedacao() {
  if (!$('redTexto').value.trim()) { $('redMsg').textContent = 'Escreva ou envie o texto antes de corrigir.'; return; }
  const b = $('btnRedCorrigir'); b.disabled = true; $('redCorrecao').innerHTML = ld('Corrigindo pelos critérios da banca... pode levar até 1 minuto');
  try {
    if (!(await salvarRed('finalizada'))) { $('redCorrecao').innerHTML = ''; return; }
    const r = await api('/redacoes/corrigir', { body: { id: RED.id } });
    $('redCorrecao').innerHTML = htmlCorrecao(r.correcao);
    $('redCorrecao').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) { $('redCorrecao').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  finally { b.disabled = !(IA.status && IA.status.redacao); }
}
$('btnRedCorrigir').addEventListener('click', corrigirRedacao);
const ERRO_TIPO = { ortografia: 'Ortografia', acentuacao: 'Acentuação', gramatica: 'Gramática', pontuacao: 'Pontuação', estrutura: 'Estrutura', argumentacao: 'Argumentação', coesao: 'Coesão', fundamentacao: 'Fundamentação' };
function htmlCorrecao(c) {
  if (!c) return '';
  const lista = (t, xs) => (xs && xs.length ? `<div class="mt1"><strong class="small">${t}</strong><ul class="small">${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '');
  return `<div class="card red-cor">
    <div class="sec-title-row"><div class="card-title">Correção — nota estimada ${esc(String(c.nota_total))} de ${esc(String(c.nota_maxima))}</div><span class="muted small">${esc(c.modelo || '')}</span></div>
    <p class="muted small">Estimativa pelos critérios do edital; a nota oficial é sempre a da banca.</p>
    ${c.resumo ? `<p class="small">${esc(c.resumo)}</p>` : ''}
    <div class="red-crit">${c.criterios.map((k) => `<div class="red-crit-item"><div class="flex" style="justify-content:space-between;gap:8px"><strong>${esc(k.nome)}</strong><span class="badge">${esc(String(k.nota))}/${esc(String(k.maximo))}</span></div><div class="pbar-bg mt1"><div class="pbar" style="width:${Math.round((k.nota / k.maximo) * 100)}%"></div></div><p class="small mt1">${esc(k.justificativa)}</p></div>`).join('')}</div>
    ${c.adequacao_tema ? `<div class="mt1"><strong class="small">Adequação ao tema</strong><p class="small">${esc(c.adequacao_tema)}</p></div>` : ''}
    ${lista('Pontos fortes', c.pontos_fortes)}${lista('Pontos fracos', c.pontos_fracos)}${lista('Sugestões de melhoria', c.sugestoes)}
    ${c.erros && c.erros.length ? `<div class="mt1"><strong class="small">Erros apontados (${c.erros.length})</strong><div class="red-erros">${c.erros.map((e) => `<div class="red-erro"><span class="badge">${esc(ERRO_TIPO[e.tipo] || e.tipo || 'Erro')}</span><div class="small"><s>${esc(e.trecho)}</s> → <strong>${esc(e.correcao)}</strong></div>${e.explicacao ? `<div class="muted small">${esc(e.explicacao)}</div>` : ''}</div>`).join('')}</div></div>` : ''}
  </div>`;
}
$('btnRedRasc').addEventListener('click', () => salvarRed('rascunho'));
$('btnRedFinal').addEventListener('click', () => { if (!$('redTexto').value.trim()) { $('redMsg').textContent = 'Escreva o texto antes de finalizar.'; return; } salvarRed('finalizada'); });
$('btnRedNova').addEventListener('click', () => { RED = { id: null, tema_id: null, arquivo: null }; $('redCorrecao').innerHTML = ''; $('redArqInfo').textContent = 'Ou digite abaixo. O texto do arquivo aparece aqui para você conferir antes de salvar ou corrigir.'; $('redTema').value = ''; $('redTituloInp').value = ''; $('redTexto').value = ''; $('redMsg').textContent = ''; contarRed(); });
async function carregarTemasRed() {
  const box = $('redTemasLista'); box.innerHTML = skel(4);
  try {
    const ts = (await api('/redacao/temas?' + cq())).temas;
    box.innerHTML = ts.length ? ts.map((t) => `<div class="card"><div class="card-title">${esc(t.titulo)}</div>${(t.textos_apoio || []).map((x, i) => `<div class="red-apoio"><div class="muted small">Texto ${i + 1}${x.fonte ? ' — ' + esc(x.fonte) : ''}</div>${textoFmt(x.texto || x)}</div>`).join('')}<p class="small red-proposta" style="white-space:pre-wrap">${esc(t.proposta)}</p><button type="button" class="btn-blue btn-sm mt1" data-tema="${t.id}" data-titulo="${esc(t.titulo)}">Escrever sobre este tema</button></div>`).join('') : emp('Nenhum tema de redação publicado ainda', 'Enquanto isso, você pode escrever sobre um tema de sua escolha na aba Escrever.');
    $$('#redTemasLista [data-tema]').forEach((b) => b.addEventListener('click', () => { $('btnRedNova').click(); RED.tema_id = b.dataset.tema; $('redTema').value = b.dataset.titulo; abaRed('escrever'); }));
  } catch (e) { box.innerHTML = emp(e.message); }
}
async function carregarMinhasRed() {
  const box = $('redMinhas'); box.innerHTML = ld();
  try {
    const rs = (await api('/redacoes?' + cq())).redacoes; S.redacoes = rs;
    box.innerHTML = rs.length ? `<div class="card">${rs.map((r) => `<div class="cob-tema-row"><span><strong>${esc(r.titulo || r.tema_livre || 'Sem título')}</strong><br><span class="muted small">${new Date(r.atualizado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} · ${(r.texto.match(/\S+/g) || []).length} palavras${r.arquivo_nome ? ' · arquivo: ' + esc(r.arquivo_nome) : ''}${r.correcao ? ' · nota estimada ' + esc(String(r.correcao.nota_total)) + '/' + esc(String(r.correcao.nota_maxima)) : ''}</span></span><span class="badge ${r.status === 'finalizada' ? 'bok' : ''}">${r.status === 'finalizada' ? 'Finalizada' : 'Rascunho'}</span><button type="button" class="btn-ghost btn-sm" data-abrir="${r.id}">Abrir</button>${r.arquivo_nome ? `<button type="button" class="btn-ghost btn-sm" data-baixar="${r.id}">Baixar arquivo</button>` : ''}<button type="button" class="btn-ghost btn-sm" data-excluir="${r.id}">Excluir</button></div>`).join('')}</div>` : emp('Você ainda não escreveu redações neste curso');
    $$('#redMinhas [data-abrir]').forEach((b) => b.addEventListener('click', () => { const r = S.redacoes.find((x) => x.id === b.dataset.abrir); RED = { id: r.id, tema_id: r.tema_id, arquivo: null }; $('redCorrecao').innerHTML = htmlCorrecao(r.correcao); $('redTema').value = r.tema_livre || ''; $('redTituloInp').value = r.titulo || ''; $('redTexto').value = r.texto; $('redMsg').textContent = ''; contarRed(); abaRed('escrever'); }));
    $$('#redMinhas [data-baixar]').forEach((b) => b.addEventListener('click', async () => { try { const r = await api('/redacoes/arquivo?id=' + b.dataset.baixar); window.open(r.url, '_blank', 'noopener'); } catch (e) { avisar(e.message); } }));
    $$('#redMinhas [data-excluir]').forEach((b) => b.addEventListener('click', async () => { if (!(await confirmar('Excluir esta redação?'))) return; await api('/redacoes/excluir', { body: { id: b.dataset.excluir } }).catch(() => {}); if (RED.id === b.dataset.excluir) RED.id = null; carregarMinhasRed(); }));
  } catch (e) { box.innerHTML = emp(e.message); }
}

/* ---------------- DESEMPENHO ---------------- */
async function renderDesempenho() {
  $('despKpis').innerHTML = ''; $('despDisc').innerHTML = skel(4); $('despAss').innerHTML = '';
  try {
    const d = await api('/desempenho?' + cq());
    const pd = d.por_disciplina || {}, pa = d.por_assunto || {};
    const tot = Object.values(pd).reduce((o, x) => ({ acertos: o.acertos + x.acertos, total: o.total + x.total }), { acertos: 0, total: 0 });
    $('despKpis').innerHTML = `<div class="kpi"><span class="kpi-val">${tot.total}</span><span class="kpi-lbl">Questões resolvidas</span></div><div class="kpi"><span class="kpi-val">${pctOf(tot)}%</span><span class="kpi-lbl">Acerto geral</span></div><div class="kpi"><span class="kpi-val">${hm(d.tempo_s)}</span><span class="kpi-lbl">Tempo líquido no curso</span></div><div class="kpi"><span class="kpi-val">${Object.keys(pa).length}</span><span class="kpi-lbl">Assuntos praticados</span></div><div class="kpi"><span class="kpi-val">${Object.keys(S.ass).filter((id) => (S.dom[id] || 0) >= 4).length}</span><span class="kpi-lbl">Assuntos dominados</span></div>`;
    $('despDisc').innerHTML = S.est.map((di) => { const x = pd[di.nome]; const p = pctOf(x); return `<div class="prow"><div class="plabel" title="${esc(di.nome)}">${esc(di.nome)}</div><div class="pbar-bg"><div class="pbar" style="width:${p}%;background:${x ? corP(p) : 'transparent'}"></div></div><div class="ppct">${x ? p + '% · ' + x.total : '—'}</div></div>`; }).join('');
    const ks = Object.keys(pa).sort((a, b) => pctOf(pa[a]) - pctOf(pa[b]));
    $('despAss').innerHTML = ks.length ? ks.map((k) => { const p = pctOf(pa[k]); return `<div class="prow link-row" onclick="showView('assunto','${k}')"><div class="plabel" title="${esc(pa[k].assunto)}">${esc(pa[k].assunto)}</div><div class="pbar-bg"><div class="pbar" style="width:${p}%;background:${corP(p)}"></div></div><div class="ppct">${p}%</div></div>`; }).join('') : emp('Responda questões para ver o desempenho por assunto', 'As questões do curso ainda estão em preparação.');
  } catch (e) { $('despDisc').innerHTML = emp(e.message); }
}

/* ---------------- DOMÍNIO ---------------- */
async function renderDominio() {
  const box0 = $('domLista'); if (!box0.children.length) box0.innerHTML = skel(3);
  await carregarDominio();
  const f = $('domDisc').value; const box = $('domLista');
  box.innerHTML = S.est.filter((di) => !f || di.id === f).map((di) => `<div class="card"><div class="card-title">${esc(di.nome)}</div>${di.assuntos.map((a) => `<div class="dom-item"><div class="link-row" onclick="showView('assunto','${a.id}')"><strong>${esc(a.nome)}</strong></div><div class="flex gap1 mt1" style="flex-wrap:wrap" data-dom="${a.id}"></div></div>`).join('')}</div>`).join('');
  $$('#domLista [data-dom]').forEach((b) => renderDomBtns(b, b.dataset.dom));
}
$('domDisc').addEventListener('change', renderDominio);

/* ---------------- CRONOGRAMA ---------------- */
// A 1ª matéria de cada dia é a de maior peso na prova; a 2ª, de peso médio; a 3ª (se houver tempo), a de menor peso.
// O tempo que sobra vai para questões e revisão. Sábado: simulado + correção. Domingo: redação + revisão geral.
const num = (id, d, mn, mx) => { const v = parseFloat($(id).value); return Math.min(mx, Math.max(mn, Number.isFinite(v) ? v : d)); };
function lerCfgCrono() {
  return { h: num('cronoH', 3, 1, 14), hSab: num('cronoHSab', 4, 3.5, 12), hDom: num('cronoHDom', 3, 2, 12), dias: parseInt($('cronoDias').value, 10) || 6, sab: $('cronoSabSim').checked, dom: $('cronoDomRed').checked };
}
function gerarPlano(ctx) {
  const config = lerCfgCrono();
  const revsPend = ctx.revs.map((r) => ({ assunto_id: r.assunto_id, data: r.vence_em }));
  return { plano: Plano.cronograma(ctx.an, config, new Date(), revsPend), config };
}
$('btnCrono').addEventListener('click', async () => {
  $('cronoContainer').innerHTML = skel(5);
  let ctx; try { ctx = await ctxPlano(); } catch (e) { $('cronoContainer').innerHTML = emp(e.message); return; }
  const { plano, config } = gerarPlano(ctx); S.crono = { plano, config };
  desenharCronograma(plano, {}); renderPesos(ctx.an);
  try { await api('/cronograma/salvar', { body: { curso_id: S.curso.id, plano, config } }); } catch (e) { $('cronoContainer').insertAdjacentHTML('afterbegin', `<p class="err">O plano foi gerado, mas não foi salvo: ${esc(e.message)}</p>`); }
  carregarCronograma(true);
});
function renderPesos(an) {
  const ord = an.discs.slice().sort((x, y) => y.peso - x.peso || x.ord - y.ord), max = ord[0] ? ord[0].peso : 1;
  $('cronoPesos').innerHTML = ord.map((d) => `<div class="prow"><div class="plabel" title="${esc(d.di.nome)}">${esc(d.di.nome)}</div><div class="pbar-bg"><div class="pbar" style="width:${Math.round((d.peso / max) * 100)}%"></div></div><div class="ppct">${d.estimado ? '≈ ' : ''}${d.pct}% da prova</div><span class="badge">${esc(d.rotulo || Plano.ROTULO[d.tier])}</span></div>`).join('')
    + `<p class="muted small mt1">${an.estimado ? 'Este edital não informa quantas questões vêm de cada matéria; os pesos são estimativas baseadas em provas de guarda municipal e podem variar por município. ' : ''}No cronograma, a 1ª matéria do dia é sempre uma das que mais pesam e a 3ª é de menor peso.</p>`;
}
async function carregarCronograma(soReal) {
  let porDia = {};
  try { porDia = (await api('/cron/resumo')).por_dia || {}; } catch (e) {}
  if (!soReal) {
    try {
      const c = (await api('/cronograma?' + cq())).cronograma; S.crono = c;
      if (c && c.config) { $('cronoH').value = c.config.h; $('cronoDias').value = c.config.dias; $('cronoSabSim').checked = !!c.config.sab; $('cronoDomRed').checked = !!c.config.dom; $('cronoHSab').value = c.config.hSab || 4; $('cronoHDom').value = c.config.hDom || 3; }
    } catch (e) { S.crono = null; }
    // Sem plano salvo (primeiro acesso): gera o plano de 14 dias a partir de
    // hoje, com o desempenho atual, e salva — o aluno nunca vê um plano
    // encerrado nem uma tela vazia pedindo para gerar.
    if (!S.crono || !S.crono.plano || !S.crono.plano.length) {
      $('cronoContainer').innerHTML = skel(5);
      try {
        const ctx = await ctxPlano();
        const { plano, config } = gerarPlano(ctx); S.crono = { plano, config };
        desenharCronograma(plano, porDia); renderPesos(ctx.an);
        try { await api('/cronograma/salvar', { body: { curso_id: S.curso.id, plano, config } }); } catch (e) {}
        return;
      } catch (e) { $('cronoContainer').innerHTML = emp('Configure a agenda e clique em Gerar cronograma'); return; }
    }
    ctxPlano().then((ctx) => renderPesos(ctx.an)).catch(() => { $('cronoPesos').textContent = ''; });
  }
  if (!S.crono || !S.crono.plano || !S.crono.plano.length) { $('cronoContainer').innerHTML = emp('Configure a agenda e clique em Gerar cronograma'); return; }
  desenharCronograma(S.crono.plano, porDia);
}
function nomeItemCrono(it) {
  const a = it.assunto_id ? S.ass[it.assunto_id] : null, ass = a ? `${a.disciplina} — ${a.nome}` : 'Assunto removido';
  switch (it.tipo) {
    case 'simulado': return 'Simulado completo (60 questões, 3 h): faça sem consulta';
    case 'correcao': return 'Corrija o simulado: refaça os erros e leia cada comentário';
    case 'redacao': return 'Redação: escreva um texto completo (até 30 linhas)';
    case 'autocorrecao': return 'Corrija sua redação pelos critérios: Tema, Estrutura, Língua e Coesão';
    case 'revisao_geral': return 'Revisão geral: erros da semana, flashcards e lei seca';
    case 'questoes_fracas': return 'Questões dos seus pontos fracos (assuntos com menor acerto)';
    case 'questoes': return 'Questões de fixação — ' + ass;
    case 'revisao': return 'Revisão — ' + ass;
    default: return ass;
  }
}
function desenharCronograma(plano, porDia) {
  const cls = { revisao: 'is-rev', simulado: 'is-sim', redacao: 'is-red' };
  const tagDe = (it) => {
    if (it.tipo === 'estudo') return it.papel ? `<span class="crono-tag t-${it.papel}">${Plano.ROTULO[it.papel]}${it.reforco ? ' · reforço' : ''}</span>` : '';
    const t = { revisao: ['rev', 'revisão'], simulado: ['sim', 'simulado'], redacao: ['red', 'redação'], correcao: ['q', 'correção'], autocorrecao: ['q', 'correção'], questoes: ['q', 'questões'], questoes_fracas: ['q', 'pontos fracos'], revisao_geral: ['rev', 'revisão geral'] }[it.tipo];
    return t ? `<span class="crono-tag t-${t[0]}">${t[1]}</span>` : '';
  };
  const alvo = (it) => {
    if (it.assunto_id && S.ass[it.assunto_id]) return ` data-cass="${it.assunto_id}"`;
    return { simulado: ' data-go="simulados"', correcao: ' data-go="simulados"', redacao: ' data-go="redacao"', autocorrecao: ' data-go="redacao"', questoes_fracas: ' data-go="desempenho"', revisao_geral: ' data-go="revisoes"' }[it.tipo] || '';
  };
  // Semana sempre de segunda a domingo; o plano (gerado a partir do dia em que foi criado) é encaixado nos dias certos.
  const porData = {}; plano.forEach((d) => { porData[d.data] = d; });
  const datas = plano.map((d) => d.data).sort();
  const segDe = (isoD) => { const [a, m, dd] = isoD.split('-').map(Number); const dt = new Date(a, m - 1, dd); dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7)); return diaISO(dt); };
  const somaDias = (isoD, n) => { const [a, m, dd] = isoD.split('-').map(Number); return diaISO(new Date(a, m - 1, dd + n)); };
  const hojeI = diaISO(new Date()), primeira = segDe(datas[0]), ultima = segDe(datas[datas.length - 1]);
  if (!CRONO_SEM.ini || CRONO_SEM.plano !== datas[0]) { CRONO_SEM.plano = datas[0]; CRONO_SEM.ini = hojeI >= primeira && hojeI <= somaDias(ultima, 6) ? segDe(hojeI) : primeira; }
  if (CRONO_SEM.ini < primeira) CRONO_SEM.ini = primeira;
  if (CRONO_SEM.ini > ultima) CRONO_SEM.ini = ultima;
  const ini = CRONO_SEM.ini, fim = somaDias(ini, 6);
  const fmt = (x) => nomeDia(x, { day: '2-digit', month: '2-digit' });
  const venceu = hojeI > datas[datas.length - 1];
  const nav = `<div class="crono-nav" role="group" aria-label="Semanas do cronograma">
      <button type="button" class="btn-ghost btn-sm" data-sem="-1"${ini <= primeira ? ' disabled' : ''} aria-label="Semana anterior">‹ Anterior</button>
      <div class="crono-nav-tit"><strong>Semana de ${fmt(ini)} a ${fmt(fim)}</strong>${hojeI >= ini && hojeI <= fim ? '<span class="badge">semana atual</span>' : ''}</div>
      <button type="button" class="btn-ghost btn-sm" data-sem="1"${ini >= ultima ? ' disabled' : ''} aria-label="Próxima semana">Próxima ›</button>
    </div>${venceu ? '<p class="muted small crono-aviso">Este plano já terminou. <button type="button" class="btn-blue btn-sm" id="btnCronoNovo">Gerar novo plano</button></p>' : ''}`;
  const semana = []; for (let k = 0; k < 7; k++) { const dt = somaDias(ini, k); semana.push(porData[dt] || { data: dt, fora: true, itens: [] }); }
  $('cronoContainer').innerHTML = nav + semana.map((d) => {
    // Dias fora do plano não aparecem como "Antes do início deste plano":
    // a semana mostra só os dias do plano vigente.
    if (d.fora) return '';
    const plan = d.itens.reduce((n, i) => n + i.min, 0) * 60, real = porDia[d.data] || 0;
    return `<div class="crono-card${d.data === hojeI ? ' crono-hoje' : ''}"><div class="crono-dia">${esc(nomeDia(d.data))}</div>
      ${d.foco && d.foco.length ? `<div class="crono-foco">${esc(d.foco.join(' · '))}</div>` : ''}
      ${plan && d.data <= diaISO(new Date()) ? `<div class="crono-real"><span>Real ${hm(real)} / plano ${hm(plan)}</span><div class="pbar-bg" style="flex:1"><div class="pbar" style="width:${Math.min(100, Math.round((real / plan) * 100))}%;background:${corP(Math.round((real / plan) * 100))}"></div></div></div>` : ''}
      ${d.folga ? '<p class="muted small">Folga</p>' : d.itens.map((it) => `<div class="crono-sess ${cls[it.tipo] || ''}${alvo(it) ? ' link-row' : ''}"${alvo(it)}><span class="crono-t">${it.min}min</span><span>${esc(nomeItemCrono(it))}${tagDe(it)}</span></div>`).join('')}</div>`;
  }).join('');
  const bn = $('btnCronoNovo'); if (bn) bn.addEventListener('click', () => $('btnCrono').click());
}
const CRONO_SEM = { ini: null, plano: null };
$('cronoContainer').addEventListener('click', (e) => {
  const nb = e.target.closest('[data-sem]');
  if (nb && !nb.disabled) {
    const [a, m, d] = CRONO_SEM.ini.split('-').map(Number); CRONO_SEM.ini = diaISO(new Date(a, m - 1, d + 7 * Number(nb.dataset.sem)));
    carregarCronograma(true); return;
  }
  const c = e.target.closest('[data-cass]'); if (c) showView('assunto', c.dataset.cass);
});

/* ---------------- CALENDÁRIO ---------------- */
let CAL = { ano: new Date().getFullYear(), mes: new Date().getMonth(), sel: diaISO(new Date()), eventos: [] };
async function renderCalendario() {
  const ini = new Date(CAL.ano, CAL.mes, 1), fim = new Date(CAL.ano, CAL.mes + 1, 0);
  $('calMes').textContent = ini.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase());
  const deC = diaISO(new Date(CAL.ano, CAL.mes, -6)), ateC = diaISO(new Date(CAL.ano, CAL.mes + 1, 7));
  const [evs0, revs0] = await Promise.all([
    api(`/eventos?de=${deC}&ate=${ateC}`).then((r) => r.eventos).catch(() => []),
    api(`/revisoes?${cq()}&de=${deC}&ate=${ateC}`).then((r) => r.revisoes || []).catch(() => []),
  ]);
  CAL.eventos = evs0;
  // Revisões agendadas (24h, 7 e 30 dias) entram no calendário como compromissos do dia (vencidas aparecem em hoje).
  const hojeC = diaISO(new Date());
  CAL.revs = revs0.map((r) => ({ ...r, dia: r.vence_em < hojeC ? hojeC : r.vence_em }));
  if (S.crono === undefined) { try { S.crono = (await api('/cronograma?' + cq())).cronograma; } catch (e) { S.crono = null; } }
  const plano = {}; ((S.crono && S.crono.plano) || []).forEach((d) => { if (d.itens.length) plano[d.data] = d; });
  const hoje = diaISO(new Date());
  let h = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => `<div class="cal-h">${d}</div>`).join('');
  const start = new Date(CAL.ano, CAL.mes, 1 - ini.getDay());
  const semanas = Math.ceil((ini.getDay() + fim.getDate()) / 7);
  for (let i = 0; i < semanas * 7; i++) {
    const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), iso = diaISO(dt);
    const evs = [...CAL.eventos.filter((e) => e.data === iso), ...(CAL.revs || []).filter((r) => r.dia === iso)];
    h += `<button type="button" class="cal-cell${dt.getMonth() !== CAL.mes ? ' fora' : ''}${iso === hoje ? ' hoje' : ''}${iso === CAL.sel ? ' sel' : ''}" data-dia="${iso}" aria-label="${esc(nomeDia(iso))}: ${evs.length} compromissos"><span class="n">${dt.getDate()}</span><span class="cal-dots">${plano[iso] ? '<span class="cal-dot t-plano" title="Cronograma"></span>' : ''}${evs.map((e) => `<span class="cal-dot t-${e.tipo}"></span>`).join('')}</span></button>`;
  }
  $('calGrid').innerHTML = h;
  $$('#calGrid [data-dia]').forEach((b) => b.addEventListener('click', () => { CAL.sel = b.dataset.dia; $$('#calGrid .cal-cell').forEach((x) => x.classList.toggle('sel', x === b)); renderDia(plano); }));
  renderDia(plano);
}
function renderDia(plano) {
  $('calDiaTitulo').textContent = nomeDia(CAL.sel, { weekday: 'long', day: '2-digit', month: 'long' });
  const evs = CAL.eventos.filter((e) => e.data === CAL.sel);
  const revsDia = (CAL.revs || []).filter((r) => r.dia === CAL.sel);
  const p = plano[CAL.sel];
  $('calDiaLista').innerHTML = (p ? `<div class="ev-row"><span class="badge">cronograma</span><span class="grow">${plural(p.itens.length, 'bloco planejado', 'blocos planejados')}</span><button type="button" class="btn-ghost btn-sm" data-go="cronograma">Ver</button></div>` : '') +
    (evs.map((e) => `<div class="ev-row${e.feito ? ' feito' : ''}"><input type="checkbox" ${e.feito ? 'checked' : ''} data-feito="${e.id}" aria-label="Concluído"><span class="badge">${esc(e.tipo)}</span><span class="grow">${esc(e.titulo)}</span><button type="button" class="btn-ghost btn-sm" data-del="${e.id}">Excluir</button></div>`).join('') +
    revsDia.map((r) => `<div class="ev-row"><span class="badge">revisão ${esc(r.tipo === '24h' ? '24 h' : r.tipo === '7dias' ? '7 dias' : r.tipo === '30dias' ? '30 dias' : r.tipo)}</span><span class="grow">${esc(r.assunto || '')}${r.disciplina ? ` <span class="muted small">· ${esc(r.disciplina)}</span>` : ''}${r.vence_em < diaISO(new Date()) ? ' <span class="badge berr">atrasada</span>' : ''}</span><button type="button" class="btn-ghost btn-sm" data-go="revisoes">Revisar</button></div>`).join('') ||
    (p || evs.length ? '' : '<p class="muted small">Nenhum compromisso neste dia.</p>'));
  $$('#calDiaLista [data-feito]').forEach((c) => c.addEventListener('change', async () => { const e = CAL.eventos.find((x) => x.id === c.dataset.feito); await api('/eventos/salvar', { body: { ...e, feito: c.checked } }).catch(() => {}); renderCalendario(); }));
  $$('#calDiaLista [data-del]').forEach((b) => b.addEventListener('click', async () => { await api('/eventos/excluir', { body: { id: b.dataset.del } }).catch(() => {}); renderCalendario(); }));
}
$('calPrev').addEventListener('click', () => { CAL.mes--; if (CAL.mes < 0) { CAL.mes = 11; CAL.ano--; } renderCalendario(); });
$('calNext').addEventListener('click', () => { CAL.mes++; if (CAL.mes > 11) { CAL.mes = 0; CAL.ano++; } renderCalendario(); });
$('btnCalAdd').addEventListener('click', async () => {
  const t = $('calTitulo').value.trim(); if (!t) { $('calTitulo').focus(); return; }
  try { await api('/eventos/salvar', { body: { data: CAL.sel, titulo: t, tipo: $('calTipo').value } }); $('calTitulo').value = ''; renderCalendario(); } catch (e) { avisar(e.message); }
});

/* ---------------- CRONÔMETRO X ---------------- */
let CRON = null, CRON_T = null, CRON_OFF = 0;
function cronLiquido() {
  if (!CRON) return 0;
  const agora = Date.now() + CRON_OFF;
  let pausa = CRON.pausas_s || 0;
  if (CRON.pausado_em) pausa += (agora - Date.parse(CRON.pausado_em)) / 1000;
  return Math.min(16 * 3600, (agora - Date.parse(CRON.inicio)) / 1000 - pausa);
}
function cronTick() {
  const l = cronLiquido(), rod = CRON && !CRON.pausado_em;
  $('cronDisplay').textContent = hms(CRON ? l : 0);
  $('cronDisplay').className = 'cron-display' + (CRON ? (rod ? ' rodando' : ' pausado') : '');
  const pill = $('cronPill'); pill.className = 'cron-pill' + (CRON ? (rod ? ' rodando' : ' pausado') : ' vazio');
  $('cronPillTxt').textContent = CRON ? hms(l) : 'Estudar';
}
function cronUI() {
  const on = !!CRON;
  $('cronEstado').textContent = on ? (CRON.pausado_em ? 'Sessão pausada' : 'Estudando') : 'Nenhuma sessão em andamento';
  const a = on && CRON.assunto_id ? S.ass[CRON.assunto_id] : null, d = on && CRON.disciplina_id ? S.disc[CRON.disciplina_id] : null;
  $('cronAlvo').textContent = on ? [a ? a.disciplina : d ? d.nome : '', a ? a.nome : '', CRON.atividade].filter(Boolean).join(' · ') : '';
  $('cronSetup').classList.toggle('hidden', on);
  $('btnCronIniciar').classList.toggle('hidden', on);
  $('btnCronPausar').classList.toggle('hidden', !on || !!CRON.pausado_em);
  $('btnCronRetomar').classList.toggle('hidden', !on || !CRON.pausado_em);
  $('btnCronEncerrar').classList.toggle('hidden', !on);
  clearInterval(CRON_T); if (on) CRON_T = setInterval(cronTick, 1000);
  cronTick();
}
async function cronRecuperar() { try { const d = await api('/cron/ativa'); CRON = d.sessao; CRON_OFF = Date.parse(d.agora) - Date.now(); } catch (e) { CRON = null; } cronUI(); }
async function cronAcao(p, body) { $('cronMsg').textContent = ''; try { const d = await api('/cron/' + p, { body: body || {} }); CRON = d.sessao && d.sessao.ativa ? d.sessao : null; if (p === 'encerrar') $('cronMsg').textContent = (d.sessao.liquido_s || 0) < 60 ? 'Sessão com menos de 1 minuto: não entra no seu tempo de estudo.' : 'Sessão registrada: ' + hm(d.sessao.liquido_s) + ' de estudo líquido.'; cronUI(); carregarCronometro(true); } catch (e) { $('cronMsg').textContent = e.message; } }
$('btnCronIniciar').addEventListener('click', () => cronAcao('iniciar', { curso_id: S.curso.id, disciplina_id: $('cronDisc').value || null, assunto_id: $('cronAss').value || null, atividade: $('cronAtiv').value }));
$('btnCronPausar').addEventListener('click', () => cronAcao('pausar'));
$('btnCronRetomar').addEventListener('click', () => cronAcao('retomar'));
$('btnCronEncerrar').addEventListener('click', () => cronAcao('encerrar'));
async function carregarCronometro(soResumo) {
  if (!soResumo) cronRecuperar();
  try {
    const r = await api('/cron/resumo');
    $('cronKHoje').textContent = hm(r.hoje_s); $('cronKSess').textContent = r.sessoes_hoje; $('cronKSem').textContent = hm(r.semana_s); $('cronKTotal').textContent = hm(r.total_s);
    const fe = r.sessoes.filter((s) => !s.ativa && (s.liquido_s || 0) >= 60); // mínimo de 1 minuto
    $('cronHist').innerHTML = fe.length ? fe.map((s) => { const a = S.ass[s.assunto_id], d = S.disc[s.disciplina_id]; return `<div class="crono-sess"><span class="crono-t">${hm(s.liquido_s)}</span><span>${esc(new Date(s.inicio).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))} · ${esc([a ? a.disciplina : d ? d.nome : 'Sem disciplina', a ? a.nome : '', s.atividade].filter(Boolean).join(' · '))}</span></div>`; }).join('') : emp('Nenhuma sessão registrada ainda');
  } catch (e) { $('cronHist').innerHTML = emp(e.message); }
}

/* ---------------- MINHA CONTA ---------------- */
const CONTA = { dados: null, pausas: [], foto: null };
const dtBR = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—');
const iniciais = (n) => { const p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase(); };
function desenharAvatar(foto) {
  const nome = ($('cApelido').value || $('cNome').value || S.perfil.full_name || S.email || '?');
  $('avatarConta').innerHTML = foto ? `<img src="${esc(foto)}" alt="Foto de perfil">` : esc(iniciais(nome));
}
function pausaLinha(p = {}, i = 0) {
  return `<div class="pausa-row" data-i="${i}"><div class="fgroup"><label>De</label><input type="date" class="p-de" value="${esc(p.de || '')}"></div><div class="fgroup"><label>Até</label><input type="date" class="p-ate" value="${esc(p.ate || '')}"></div><div class="fgroup pausa-motivo"><label>Motivo (opcional)</label><input class="p-mot" maxlength="120" value="${esc(p.motivo || '')}"></div><button type="button" class="btn-ghost btn-sm p-rm" aria-label="Remover período">Remover</button></div>`;
}
function desenharPausas() {
  const box = $('cPausas'); box.innerHTML = CONTA.pausas.length ? CONTA.pausas.map((p, i) => pausaLinha(p, i)).join('') : '<div class="muted small mb1">Nenhum período informado.</div>';
  $$('#cPausas .p-rm').forEach((b) => b.addEventListener('click', () => { lerPausas(); CONTA.pausas.splice(+b.closest('.pausa-row').dataset.i, 1); desenharPausas(); }));
}
function lerPausas() { CONTA.pausas = $$('#cPausas .pausa-row').map((r) => ({ de: $$('.p-de', r)[0].value, ate: $$('.p-ate', r)[0].value || null, motivo: $$('.p-mot', r)[0].value.trim() || null })); }
function dicaTempo() {
  const ini = $('cInicio').value; let t = '';
  if (ini) { const m = Math.floor((Date.now() - Date.parse(ini + 'T12:00:00')) / (86400000 * 30.4375)); t = m >= 0 ? `Há ${m} ${m === 1 ? 'mês' : 'meses'}` : ''; }
  $('cInicioDica').textContent = t;
  const h = parseFloat($('cHorasDia').value), d = parseInt($('cDiasSemana').value);
  $('cMetaDica').textContent = h > 0 && d > 0 ? `Sugestão pela sua rotina: ${Math.round(h * d * 10) / 10} h por semana` : '';
}
async function renderConta() {
  CONTA.carregado = false; $('v-conta').dataset.ok = ''; $('contaEmail').textContent = S.email; $('contaMsg').textContent = '';
  ['msgPessoais', 'msgEmail', 'msgPrep', 'fotoMsg'].forEach((id) => { $(id).textContent = id === 'fotoMsg' ? 'JPEG, PNG ou WebP. A imagem é reduzida automaticamente.' : ''; });
  try {
    const d = await api('/perfil/dados'); CONTA.dados = d; const p = d.perfil || {};
    $('cNome').value = p.nome || S.perfil.full_name || ''; $('cApelido').value = p.apelido || '';
    $('cCelular').value = fmtCel(p.celular); $('cCidade').value = p.cidade || '';
    $('cEscolaridade').innerHTML = '<option value="">—</option>' + d.opcoes.escolaridades.map((x) => `<option${x === p.escolaridade ? ' selected' : ''}>${esc(x)}</option>`).join('');
    $('cEstado').innerHTML = '<option value="">—</option>' + d.opcoes.estados.map((x) => `<option${x === p.estado ? ' selected' : ''}>${esc(x)}</option>`).join('');
    $('cEmail').value = d.email || ''; $('cCriada').value = dtBR(d.conta_criada_em);
    $('cConcurso').value = p.concurso_pretendido || ''; $('cCargo').value = p.cargo_pretendido || ''; $('cMunicipio').value = p.municipio_interesse || '';
    $('cCursoSel').innerHTML = S.cursos.map((c) => `<option value="${esc(c.id)}"${c.id === (S.curso && S.curso.id) ? ' selected' : ''}>${esc(c.nome)}</option>`).join('');
    $('cDataProva').value = p.data_prova || ''; $('cHorasDia').value = p.horas_dia ?? ''; $('cDiasSemana').value = p.dias_semana ?? '';
    $('cMeta').value = p.meta_semanal_horas ?? ''; $('cNivel').value = p.nivel_atual || ''; $('cInicio').value = p.inicio_estudos || '';
    $('cTotalMeses').value = p.tempo_preparacao_meses ?? ''; $('cRetomada').value = p.retomada_em || '';
    CONTA.pausas = Array.isArray(p.pausas) ? p.pausas : []; desenharPausas();
    const dif = new Set(p.materias_dificuldade || []);
    $('cDificuldades').innerHTML = S.est.map((di) => `<label class="check"><input type="checkbox" class="c-dif" value="${esc(di.nome)}"${dif.has(di.nome) ? ' checked' : ''}> ${esc(di.nome)}</label>`).join('') + [...dif].filter((n) => !S.est.some((di) => di.nome === n)).map((n) => `<label class="check"><input type="checkbox" class="c-dif" value="${esc(n)}" checked> ${esc(n)}</label>`).join('');
    CONTA.foto = p.foto || null; desenharAvatar(CONTA.foto); $('fotoPrevia').classList.add('hidden');
    const ac = d.acesso, box = $('contaAcesso');
    if (ac) { box.classList.remove('hidden'); box.classList.toggle('venc', !!ac.bloqueado); box.innerHTML = ac.situacao === 'sem_acesso' ? `<div class="card-title">Seu acesso</div><div class="small">Sem acesso liberado. Procure o administrador.</div>` : `<div class="card-title">Seu acesso</div><div class="small">Ativado em <strong>${dtBR(ac.ativado_em)}</strong> · válido até <strong>${dtBR(ac.expira_em)}</strong>${ac.dias_restantes != null ? ` (${ac.dias_restantes > 0 ? ac.dias_restantes + ' dias restantes' : 'encerrado'})` : ''} · situação: <strong>${esc(ac.situacao)}</strong></div>`; } else box.classList.add('hidden');
    // Assinatura: plano atual, validade e cancelamento. Sem assinatura ativa,
    // a seção diz isso, em vez de ficar vazia.
    const ab = $('assinaturaBox');
    renderCompras();
    if (ab) {
      if (ac && ac.expira_em) {
        const canc = ac.cancelamento_solicitado_em;
        ab.innerHTML = `<p class="small">Plano: <strong>${esc(ac.plano || 'Acesso à plataforma')}</strong> · válido até <strong>${dtBR(ac.expira_em)}</strong>${ac.dias_restantes != null && ac.dias_restantes > 0 ? ` (${ac.dias_restantes} dias restantes)` : ''}</p>
        <p class="muted small">Direito de arrependimento em até 7 dias da compra (art. 49 do CDC). A assinatura pode ser cancelada a qualquer momento, sem multa, mantendo o acesso até o fim do período pago.</p>
        ${canc ? `<p class="small">Cancelamento solicitado em <strong>${dtBR(canc)}</strong>. Seu acesso continua até o fim do período pago.</p>`
          : `<div class="flex gap2 wrap mt1"><button type="button" class="btn-ghost btn-sm" id="btnAssinaturaCancelar">Cancelar assinatura</button><span class="muted small" id="assinaturaMsg" role="status"></span></div>`}`;
        const bc = $('btnAssinaturaCancelar');
        if (bc) bc.addEventListener('click', async () => {
          if (!(await confirmar('Cancelar a assinatura? Seu acesso continua até o fim do período já pago.'))) return;
          const m = $('assinaturaMsg'); m.textContent = 'Enviando...';
          try { await api('/assinatura/cancelar', { method: 'POST' }); renderConta(); }
          catch (e) { m.textContent = e.message; }
        });
      } else {
        ab.innerHTML = `<p class="small"><strong>Você ainda não tem uma assinatura ativa.</strong></p><p class="muted small">O acesso é liberado depois da compra do plano anual. <a href="/venda.html">Conheça o plano e a reserva do pré-lançamento</a>. Dúvidas: ${esc((window.BIZU_CONFIG && window.BIZU_CONFIG.contatoEmail) || 'suporte@bizudoconcurseirox.com.br')}.</p>`;
      }
    }
    if (d.email_pendente) $('msgEmail').textContent = 'Troca pendente de confirmação para ' + d.email_pendente + '.';
    dicaTempo(); CONTA.carregado = true; $('v-conta').dataset.ok = '1';
  } catch (e) { $('msgPessoais').textContent = e.message; }
}
// Compras do pré-lançamento (Minha conta): pedido, situação, liberação e "Desistir da compra" (art. 49 do CDC).
async function renderCompras() {
  const box = $('comprasBox'); if (!box) return;
  let d; try { d = await api('/venda/minhas-compras'); } catch (e) { box.classList.add('hidden'); return; }
  const cs = (d.compras || []).filter((c) => c.status !== 'recusado' && c.status !== 'expirado');
  if (!cs.length) { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  const reais = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
  const ST = { reservado: 'Reserva confirmada (nada cobrado)', pendente: 'Aguardando pagamento', pago: 'Pago', reembolso_solicitado: 'Desistência em andamento', reembolsado: 'Cancelada e reembolsada', contestado: 'Contestada no cartão', cancelado: 'Cancelada' };
  const pg = cs.find((c) => c.status === 'pago'), dentroPrazo = !!(pg && pg.arrependimento_ate && Date.now() <= Date.parse(pg.arrependimento_ate));
  const rs = cs.find((c) => ['reservado', 'pendente', 'expirado'].includes(c.status));
  box.innerHTML = `<div class="card-title">Minha compra</div>` + cs.map((c) => `<div class="small" style="margin-bottom:10px">
      <strong>${esc(d.plano_nome)}</strong><br>
      ${c.status === 'reservado' ? `Preço garantido: 12× de ${reais(c.preco_atual.parcelaCentavos)} no cartão (total ${reais(c.preco_atual.totalCentavos)}) ou ${reais(c.preco_atual.pixCentavos)} no Pix` : c.metodo === 'cartao' ? `${c.parcelas}× no cartão (total ${reais(c.valor_centavos)})` : `${reais(c.valor_centavos)} ${c.metodo === 'pix' ? 'no Pix' : ''}`} · <strong>${ST[c.status] || esc(c.status)}</strong>
      ${c.status === 'pago' && c.acesso_inicio ? `<br>Acesso de ${dtBR(c.acesso_inicio)} até ${dtBR(c.acesso_fim)}.` : ''}
      ${c.status === 'reservado' ? `<br>${c.pode_pagar ? `A cobrança está aberta: pague até <strong>${dtBR(d.reserva_pagar_ate)}</strong> para manter o preço do pré-lançamento.` : `A cobrança abre em <strong>${dtBR(d.cobranca_inicio)}</strong>; pague até ${dtBR(d.reserva_pagar_ate)} para manter o preço.`}` : ''}
      ${c.status === 'pendente' && c.pix_copia_cola ? `<br>Pix copia e cola: <code style="overflow-wrap:anywhere">${esc(c.pix_copia_cola)}</code>` : ''}
      ${c.status === 'pendente' && c.invoice_url ? `<br><a href="${esc(c.invoice_url)}" target="_blank" rel="noopener">Abrir a página de pagamento</a>` : ''}
      ${c.protocolo ? `<br>Protocolo: <strong>${esc(c.protocolo)}</strong>` : ''}
    </div>`).join('') + (rs ? `<div class="flex gap2 wrap mb2">${rs.pode_pagar ? '<a class="btn-blue btn-sm" href="/venda.html">Concluir o pagamento</a>' : ''}${rs.status === 'reservado' ? '<button type="button" class="btn-ghost btn-sm" id="btnCancReserva">Cancelar a reserva</button>' : ''}</div>` : '') + (pg ? (dentroPrazo
      ? `<p class="muted small">Direito de arrependimento: você pode desistir até <strong>${dtBR(pg.arrependimento_ate)}</strong> e recebe o valor integral de volta.</p>
         <div class="flex gap2 wrap"><button type="button" class="btn-ghost btn-sm" id="btnDesistir">Desistir da compra</button><span class="muted small" id="desistirMsg" role="status"></span></div>`
      : `<p class="muted small">O prazo de arrependimento terminou em ${dtBR(pg.arrependimento_ate)}. Dúvidas sobre cobrança: ${esc(d.emails.financeiro)}.</p>`) : '');
  const bcr = $('btnCancReserva');
  if (bcr) bcr.addEventListener('click', async () => {
    if (!(await confirmar('Cancelar a reserva? Nada foi cobrado; você perde o preço do pré-lançamento.'))) return;
    try { const r = await api('/venda/cancelar-reserva', { method: 'POST', body: JSON.stringify({}) }); await avisar(r.mensagem); location.reload(); } catch (e) { await avisar(e.message); }
  });
  const b = $('btnDesistir');
  if (b) b.addEventListener('click', async () => {
    if (!(await confirmar('Desistir da compra? O acesso é encerrado agora e devolvemos o valor integral (no cartão, estorno pela administradora; no Pix, pelo mesmo meio).'))) return;
    const m = $('desistirMsg'); m.textContent = 'Enviando…'; b.disabled = true;
    try { const r = await api('/venda/arrependimento', { method: 'POST', body: JSON.stringify({}) }); await avisar(r.mensagem); location.reload(); }
    catch (e) { m.textContent = e.message; b.disabled = false; }
  });
}
function fmtCel(v) { const d = String(v || '').replace(/\D/g, ''); if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`; return d; }
['cInicio', 'cHorasDia', 'cDiasSemana'].forEach((id) => $(id).addEventListener('input', dicaTempo));
['cNome', 'cApelido'].forEach((id) => $(id).addEventListener('input', () => { if (!CONTA.foto) desenharAvatar(null); }));
$('btnSalvarPessoais').addEventListener('click', async () => {
  const m = $('msgPessoais'); if (!CONTA.carregado) { m.textContent = 'Aguarde o carregamento dos seus dados.'; return; } m.textContent = 'Salvando...';
  try {
    await api('/perfil', { body: { nome: $('cNome').value, apelido: $('cApelido').value, celular: $('cCelular').value, escolaridade: $('cEscolaridade').value, cidade: $('cCidade').value, estado: $('cEstado').value } });
    S.perfil.full_name = $('cNome').value; S.prep = { ...(S.prep || {}), nome: $('cNome').value, apelido: $('cApelido').value }; $('painelNome').textContent = nomePainel();
    m.textContent = 'Dados pessoais salvos.';
  } catch (e) { m.textContent = e.message; }
});
$('btnSalvarPrep').addEventListener('click', async () => {
  const m = $('msgPrep'); if (!CONTA.carregado) { m.textContent = 'Aguarde o carregamento dos seus dados.'; return; } m.textContent = 'Salvando...'; lerPausas();
  const num = (id) => { const v = $(id).value; return v === '' ? null : Number(v); };
  try {
    await api('/perfil', { body: { concurso_pretendido: $('cConcurso').value, cargo_pretendido: $('cCargo').value, municipio_interesse: $('cMunicipio').value, data_prova: $('cDataProva').value || null,
      horas_dia: num('cHorasDia'), dias_semana: num('cDiasSemana'), meta_semanal_horas: num('cMeta'), nivel_atual: $('cNivel').value, inicio_estudos: $('cInicio').value || null,
      tempo_preparacao_meses: num('cTotalMeses'), retomada_em: $('cRetomada').value || null, pausas: CONTA.pausas.filter((p) => p.de), materias_dificuldade: $$('.c-dif').filter((c) => c.checked).map((c) => c.value) } });
    S.prep = null;
    if ($('cCursoSel').value && S.curso && $('cCursoSel').value !== S.curso.id) await trocarCurso($('cCursoSel').value);
    m.textContent = 'Preparação salva. O cronograma e as metas passam a usar esses dados.';
  } catch (e) { m.textContent = e.message; }
});
$('btnPausaAdd').addEventListener('click', () => { lerPausas(); if (CONTA.pausas.length >= 20) return; CONTA.pausas.push({}); desenharPausas(); });
/* foto: escolher, ver prévia (reduzida a 256 px) e salvar */
let FOTO_NOVA = null;
$('btnFotoEscolher').addEventListener('click', () => $('fotoArq').click());
$('fotoArq').addEventListener('change', () => {
  const f = $('fotoArq').files[0]; if (!f) return; const m = $('fotoMsg');
  if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { m.textContent = 'Escolha uma imagem JPEG, PNG ou WebP.'; return; }
  if (f.size > 8 * 1024 * 1024) { m.textContent = 'Imagem muito grande (máximo 8 MB).'; return; }
  const img = new Image(), url = URL.createObjectURL(f);
  img.onload = () => {
    const L = Math.min(img.width, img.height), cv = document.createElement('canvas'); cv.width = cv.height = 256;
    cv.getContext('2d').drawImage(img, (img.width - L) / 2, (img.height - L) / 2, L, L, 0, 0, 256, 256);
    FOTO_NOVA = cv.toDataURL('image/jpeg', 0.82); URL.revokeObjectURL(url);
    $('fotoPreviaImg').src = FOTO_NOVA; $('fotoPrevia').classList.remove('hidden'); m.textContent = 'Confira a prévia e clique em Salvar foto.';
  };
  img.onerror = () => { m.textContent = 'Não foi possível ler essa imagem.'; };
  img.src = url;
});
$('btnFotoCancelar').addEventListener('click', () => { FOTO_NOVA = null; $('fotoArq').value = ''; $('fotoPrevia').classList.add('hidden'); $('fotoMsg').textContent = 'Alteração cancelada.'; });
$('btnFotoSalvar').addEventListener('click', async () => {
  if (!FOTO_NOVA) return;
  try { await api('/perfil/foto', { body: { foto: FOTO_NOVA } }); CONTA.foto = FOTO_NOVA; desenharAvatar(FOTO_NOVA); $('fotoPrevia').classList.add('hidden'); $('fotoArq').value = ''; FOTO_NOVA = null; $('fotoMsg').textContent = 'Foto atualizada.'; } catch (e) { $('fotoMsg').textContent = e.message; }
});
$('btnFotoRemover').addEventListener('click', async () => {
  try { await api('/perfil/foto', { body: { remover: true } }); CONTA.foto = null; desenharAvatar(null); $('fotoMsg').textContent = 'Foto removida.'; } catch (e) { $('fotoMsg').textContent = e.message; }
});
$('btnEmail').addEventListener('click', async () => {
  const m = $('msgEmail'); m.textContent = 'Enviando...';
  try { const r = await api('/perfil/email', { body: { email: $('cEmailNovo').value, password: $('cEmailSenha').value, redirect_to: location.origin } }); $('cEmailSenha').value = ''; m.textContent = r.mensagem; } catch (e) { m.textContent = e.message; }
});
$('btnContaSenha').addEventListener('click', async () => {
  const at = $('contaSenhaAtual').value, p1 = $('contaSenha').value, p2 = $('contaSenha2').value, m = $('contaMsg');
  if (!at) { m.textContent = 'Informe a senha atual.'; return; }
  if (p1.length < 8) { m.textContent = 'A nova senha deve ter no mínimo 8 caracteres.'; return; }
  if (p1 !== p2) { m.textContent = 'As senhas não coincidem.'; return; }
  try { await api('/senha/alterar', { body: { atual: at, password: p1 } }); $('contaSenhaAtual').value = $('contaSenha').value = $('contaSenha2').value = ''; $('bannerSenha').classList.add('hidden'); if (S.acesso) S.acesso.trocar_senha = false; m.textContent = 'Senha alterada.'; } catch (e) { m.textContent = e.message; }
});

/* ---------------- CENTRAL ADMINISTRATIVA ---------------- */
$$('#admTabs .tab').forEach((t) => t.addEventListener('click', () => {
  $$('#admTabs .tab').forEach((x) => x.classList.toggle('on', x === t));
  $$('#v-admin [data-ap]').forEach((p) => p.classList.toggle('hidden', p.dataset.ap !== t.dataset.at));
  ({ estrutura: renderAdmEstrutura, cobertura: renderAdmCobertura, banco: renderAdmBanco, simulados: renderAdmSimulados, comentarios: renderAdmComentarios, videos: renderAdmVideos, usuarios: renderAdmUsuarios, acessos: renderAdmAcessos, uso: renderAdmUso, apostilas: renderAdmApostilas, noticias: renderAdmNoticias, ia: renderAdmIA, feedback: renderAdmFeedback, lixeira: renderAdmLixeira, loja: renderAdmLoja, vendas: renderAdmVendas })[t.dataset.at]();
}));
async function renderAdmNoticias() {
  const box = $('admNoticias'); box.innerHTML = ld();
  try {
    const ns = (await api('/admin/noticias')).noticias;
    box.innerHTML = `<div class="card mb2"><div class="card-title">Adicionar notícia</div>
      <p class="muted small">Só publique o que estiver confirmado na fonte. Notícias repetidas (mesmo concurso, link e título) são atualizadas, não duplicadas.</p>
      <div class="filters">
        <div class="fgroup"><label for="anCurso">Curso</label><select id="anCurso"><option value="">Todos</option>${S.cursos.map((c) => `<option value="${esc(c.id)}">${esc(c.nome)}</option>`).join('')}</select></div>
        <div class="fgroup"><label for="anConc">Concurso</label><input id="anConc" placeholder="ex.: PM-SP Aluno-Soldado 2026"></div>
        <div class="fgroup"><label for="anTipo">Tipo</label><select id="anTipo">${Object.entries(NOT_TIPO).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div class="fgroup"><label for="anData">Data na fonte</label><input id="anData" type="date"></div>
        <div class="fgroup fgrow"><label for="anTit">Título</label><input id="anTit"></div>
        <div class="fgroup fgrow"><label for="anRes">Resumo</label><input id="anRes"></div>
        <div class="fgroup fgrow"><label for="anUrl">Link da fonte (https)</label><input id="anUrl"></div>
        <div class="fgroup"><label for="anFonte">Nome da fonte</label><input id="anFonte"></div>
        <label class="check"><input type="checkbox" id="anOficial"> Fonte oficial</label>
        <button type="button" class="btn-blue" id="anSalvar">Publicar</button>
      </div><div class="small" id="anMsg" role="status"></div></div>
      <div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Data</th><th>Concurso</th><th>Título</th><th>Fonte</th><th>Situação</th></tr></thead><tbody>${ns.map((n) => `<tr><td>${esc(n.publicado_em)}</td><td>${esc(n.concurso)}</td><td>${esc(n.titulo)}</td><td><a href="${esc(n.fonte_url)}" target="_blank" rel="noopener">${esc(n.fonte_nome)}</a>${n.oficial ? ' · oficial' : ''}</td><td><button type="button" class="btn-ghost btn-sm" data-npub="${esc(n.id)}" data-v="${n.publicado ? '0' : '1'}">${n.publicado ? 'Publicada (ocultar)' : 'Oculta (publicar)'}</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Nenhuma notícia cadastrada.</td></tr>'}</tbody></table></div>`;
    $('anSalvar').addEventListener('click', async () => {
      const it = { curso_id: $('anCurso').value || null, concurso: $('anConc').value.trim(), tipo: $('anTipo').value, publicado_em: $('anData').value, titulo: $('anTit').value.trim(), resumo: $('anRes').value.trim(), fonte_url: $('anUrl').value.trim(), fonte_nome: $('anFonte').value.trim() || undefined, oficial: $('anOficial').checked };
      try { const r = await api('/admin/noticias', { body: { itens: [it] } }); if (r.rejeitadas.length) { $('anMsg').textContent = 'Não publicada: ' + r.rejeitadas.join('; '); return; } renderAdmNoticias(); } catch (e) { $('anMsg').textContent = e.message; }
    });
    $$('#admNoticias [data-npub]').forEach((b) => b.addEventListener('click', async () => { await api('/admin/noticias', { body: { acao: 'publicar', id: b.dataset.npub, publicado: b.dataset.v === '1' } }).catch(() => {}); renderAdmNoticias(); }));
  } catch (e) { box.innerHTML = emp(e.message); }
}
const FB_TIPO = { erro: 'Erro no site', conteudo: 'Erro em questão ou material', sugestao: 'Sugestão', outro: 'Outro' };
const LX_NOME = { cx_materiais: 'Material', cx_questoes: 'Questão', cx_questoes_comentarios: 'Comentário', cx_simulados_drive: 'Simulado', cx_videos: 'Vídeo', cx_noticias: 'Notícia', cx_redacao_temas: 'Tema de redação' };
async function renderAdmLixeira() {
  const box = $('admLixeira'); box.innerHTML = ld();
  try {
    const filtro = box.dataset.tabela || '';
    const itens = (await api('/admin/lixeira' + (filtro ? '?tabela=' + encodeURIComponent(filtro) : ''))).itens;
    box.innerHTML = `<div class="card mb2"><div class="card-title">Lixeira</div><p class="muted small">Tudo o que for apagado do conteúdo fica guardado aqui e pode ser restaurado. Mostra os 200 mais recentes.</p>
      <div class="fgroup" style="max-width:260px"><label for="lxTab">Tipo</label><select id="lxTab"><option value="">Todos</option>${Object.keys(LX_NOME).map((k) => `<option value="${k}"${k === filtro ? ' selected' : ''}>${LX_NOME[k]}</option>`).join('')}</select></div><div class="muted small" id="lxMsg" role="status"></div></div>` +
      (itens.length ? `<div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Apagado em</th><th>Tipo</th><th>Conteúdo</th><th></th></tr></thead><tbody>${itens.map((i) => `<tr><td>${esc(new Date(i.apagado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))}</td><td>${esc(LX_NOME[i.tabela] || i.tabela)}${i.tipo ? `<div class="muted small">${esc(i.tipo)}</div>` : ''}</td><td style="min-width:240px">${esc(i.resumo)}</td><td><button type="button" class="btn-ghost btn-sm" data-lx="${i.id}">Restaurar</button></td></tr>`).join('')}</tbody></table></div>` : emp('A lixeira está vazia.'));
    $('lxTab').addEventListener('change', (e) => { box.dataset.tabela = e.target.value; renderAdmLixeira(); });
    $$('#admLixeira [data-lx]').forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true;
      try { await api('/admin/lixeira/restaurar', { body: { id: Number(b.dataset.lx) } }); renderAdmLixeira(); }
      catch (e) { b.disabled = false; $('lxMsg').textContent = e.message; }
    }));
  } catch (e) { box.innerHTML = emp(e.message); }
}
async function renderAdmFeedback() {
  const box = $('admFeedback'); box.innerHTML = ld();
  try {
    const fs = (await api('/admin/feedback')).feedback;
    const abertos = fs.filter((f) => !f.resolvido).length;
    box.innerHTML = `<div class="card mb2"><div class="card-title">Feedback dos alunos</div><p class="muted small">${abertos} em aberto · ${plural(fs.length - abertos, 'resolvido', 'resolvidos')}. As mensagens chegam pelo botão "Feedback" no topo do site.</p></div>` +
      (fs.length ? `<div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Data</th><th>Aluno</th><th>Tipo</th><th>Tela</th><th>Mensagem</th><th></th></tr></thead><tbody>${fs.map((f) => `<tr${f.resolvido ? ' style="opacity:.55"' : ''}><td>${esc(new Date(f.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))}</td><td>${esc(f.email || '—')}</td><td>${esc(FB_TIPO[f.tipo] || f.tipo)}</td><td>${esc(f.tela || '—')}${f.curso_id ? `<div class="muted small">${esc(f.curso_id)}</div>` : ''}</td><td style="white-space:pre-wrap;min-width:240px">${esc(f.mensagem)}</td><td><button type="button" class="btn-ghost btn-sm" data-fb="${esc(f.id)}" data-v="${f.resolvido ? '0' : '1'}">${f.resolvido ? 'Reabrir' : 'Resolvido'}</button></td></tr>`).join('')}</tbody></table></div>` : emp('Nenhuma mensagem ainda.'));
    $$('#admFeedback [data-fb]').forEach((b) => b.addEventListener('click', async () => { await api('/admin/feedback', { body: { id: b.dataset.fb, resolvido: b.dataset.v === '1' } }).catch(() => {}); renderAdmFeedback(); }));
  } catch (e) { box.innerHTML = emp(e.message); }
}
// Botão "Feedback" (beta): o aluno conta um erro, um problema de conteúdo ou uma sugestão; vai para a aba do admin.
function abrirFeedback() {
  if ($('fbModal')) return;
  const ov = document.createElement('div'); ov.id = 'fbModal'; ov.className = 'escolha-curso'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'fbTit');
  const tela = (document.querySelector('.topbar-page')?.textContent || S.view || '').trim();
  ov.innerHTML = `<div class="escolha-box"><h2 id="fbTit">Enviar feedback</h2>
    <p class="muted small">Você está na versão de testes. Conte o que deu errado, o que está confuso ou o que poderia melhorar: cada mensagem é lida.</p>
    <div class="form-group mt1"><label class="form-label" for="fbTipo">Sobre o quê?</label><select id="fbTipo">${Object.entries(FB_TIPO).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
    <div class="form-group"><label class="form-label" for="fbMsg">Mensagem</label><textarea id="fbMsg" rows="5" maxlength="4000" placeholder="Ex.: na questão sobre regra de três, o gabarito parece errado porque..."></textarea></div>
    <p class="muted small">Tela atual: <strong>${esc(tela || '—')}</strong> (enviada junto para ajudar a achar o problema).</p>
    <p class="small" id="fbRes" role="status"></p>
    <div class="flex gap1" style="justify-content:flex-end;flex-wrap:wrap"><button type="button" class="btn-ghost" id="fbCancelar">Cancelar</button><button type="button" class="btn-primary" id="fbEnviar" style="width:auto">Enviar</button></div></div>`;
  document.body.appendChild(ov);
  const fecha = () => { ov.parentNode && ov.parentNode.removeChild(ov); const bt = $('btnFeedback'); (bt.offsetParent ? bt : $('btnFeedbackNav')).focus(); };
  $('fbCancelar').addEventListener('click', fecha);
  ov.addEventListener('click', (e) => { if (e.target === ov) fecha(); });
  ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecha(); });
  $('fbEnviar').addEventListener('click', async () => {
    const msg = $('fbMsg').value.trim();
    if (msg.length < 3) { $('fbRes').textContent = 'Escreva o que aconteceu ou a sua sugestão.'; return; }
    $('fbEnviar').disabled = true; $('fbRes').textContent = 'Enviando...';
    try {
      await api('/feedback', { body: { tipo: $('fbTipo').value, mensagem: msg, tela, curso_id: S.curso && S.curso.id } });
      ov.querySelector('.escolha-box').innerHTML = '<h2 id="fbTit">Obrigado!</h2><p class="muted">Sua mensagem foi enviada. Ela ajuda a deixar a plataforma melhor para todos.</p><div class="flex" style="justify-content:flex-end"><button type="button" class="btn-primary" id="fbOk" style="width:auto">Fechar</button></div>';
      $('fbOk').addEventListener('click', fecha); $('fbOk').focus();
    } catch (e) { $('fbRes').textContent = e.message; $('fbEnviar').disabled = false; }
  });
  $('fbMsg').focus();
}
$('btnFeedback').addEventListener('click', abrirFeedback);
$('btnFeedbackNav').addEventListener('click', () => { if ($('sidebar').classList.contains('open')) fecharDrawer(); abrirFeedback(); });
async function renderAdmIA() {
  const box = $('admIA'); box.innerHTML = ld();
  try {
    const r = await api('/admin/ia'); const st = r.status; const sa = r.saude || {};
    const faixa = sa.alerta
      ? `<div class="card mb2 ia-alerta" role="alert"><strong>Atenção: ${sa.erros_24h} de ${sa.total_24h} tentativas de IA falharam nas últimas 24 h.</strong> <span class="muted small">(Inclui tentativas que o site refez em outro modelo.) Clique em "Testar modelos agora" para ver qual está com problema.</span></div>`
      : (sa.total_24h ? `<p class="muted small">Últimas 24 h: ${sa.total_24h - sa.erros_24h} de ${sa.total_24h} tentativas de IA funcionaram.</p>` : '');
    box.innerHTML = faixa + `<div class="card mb2"><div class="card-title">Testar modelos agora</div>
      <p class="muted small">Faz uma chamada mínima a cada modelo configurado (não gasta o limite de nenhum aluno). Leva até 20 segundos.</p>
      <button type="button" class="btn-blue btn-sm" id="iaTestar">Testar modelos agora</button><div id="iaTestarRes" class="mt1" role="status"></div></div>
      <div class="card mb2"><div class="card-title">Provedores</div>
      <p class="muted small">As chaves ficam só nos segredos da função no Supabase (Edge Functions → Secrets): GEMINI_API_KEY e GROQ_API_KEY (os dois grátis), ANTHROPIC_API_KEY e OPENAI_API_KEY (pagos, opcionais). Nenhuma chave é enviada ao navegador.</p>
      <div class="flex gap1" style="flex-wrap:wrap">${st.provedores.map((p) => `<span class="badge ${p.ativo ? 'bok' : ''}">${esc(p.nome)}: ${p.ativo ? 'ativo' : 'sem chave'}</span>`).join('')}</div></div>
      <div class="card mb2"><div class="card-title">Funções</div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Função</th><th>Disponível</th><th>Modelos (ordem de uso)</th><th>Limite por aluno</th></tr></thead><tbody>${st.funcoes.map((f) => `<tr><td>${({ chatx: 'Chat X', redacao: 'Correção de redação', transcricao: 'Leitura de redação manuscrita', explicar: 'Explicar por que errei' })[f.funcao] || f.funcao}</td><td>${f.disponivel ? 'Sim' : 'Não'}</td><td>${esc(f.modelos.join(' → ') || '—')}</td><td>${f.limite_aluno} por ${f.periodo}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted small mt1">Orçamento diário: ${st.orcamento_dia_usd ? 'US$ ' + st.orcamento_dia_usd : 'não definido'} · preços para estimar custo: ${st.precos_configurados ? 'configurados' : 'não configurados (custo não é estimado)'}.</p></div>
      <div class="card"><div class="card-title">Uso nos últimos 30 dias</div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Função</th><th>Modelo</th><th>Hoje</th><th>30 dias</th><th>Erros</th><th>Tokens (entrada/saída)</th><th>Custo estimado</th></tr></thead><tbody>${r.uso.map((u) => `<tr><td>${esc(u.funcao)}</td><td>${esc(u.modelo)}</td><td>${u.chamadas_hoje}</td><td>${u.chamadas_30d}</td><td>${u.erros_30d}</td><td>${u.tokens_in} / ${u.tokens_out}</td><td>${u.custo_usd ? 'US$ ' + u.custo_usd.toFixed(4) : '—'}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">Nenhum uso registrado.</td></tr>'}</tbody></table></div></div>`;
    $('iaTestar').addEventListener('click', async () => {
      const b = $('iaTestar'), res = $('iaTestarRes'); b.disabled = true; res.innerHTML = ld('Testando cada modelo...');
      try {
        const x = await api('/admin/ia/testar', { body: {} });
        const nOk = x.resultados.filter((m) => m.ok).length;
        res.innerHTML = `<p class="small ${nOk ? '' : 'err'}"><strong>${nOk ? `IA funcionando: ${nOk} de ${x.resultados.length} modelos responderam.` : 'Nenhum modelo respondeu agora.'}</strong> ${nOk ? 'O Chat X, a redação e a explicação usam o primeiro modelo da fila que responder; modelo lento ou congestionado é pulado sozinho e fica fora da fila por 10 minutos.' : 'Confira as chaves de IA e tente de novo em alguns minutos.'}</p><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Modelo</th><th>Resultado</th><th>Tempo</th><th>Detalhe</th></tr></thead><tbody>${x.resultados.map((m) => `<tr><td>${esc(m.provedor + ':' + m.modelo)}</td><td><span class="badge ${m.ok ? 'bok' : /HTTP (429|500|503)/.test(m.erro || '') || /timed out|timeout/i.test(m.erro || '') ? '' : 'berr'}">${m.ok ? 'funciona' : /HTTP (429|500|503)/.test(m.erro || '') ? 'congestionado (temporário)' : /timed out|timeout/i.test(m.erro || '') ? 'lento (passou de 20 s)' : 'falhou'}</span></td><td>${(m.ms / 1000).toFixed(1)} s</td><td class="small">${esc(m.ok ? (m.resposta || '') : (m.erro || ''))}</td></tr>`).join('')}</tbody></table></div><p class="muted small mt1">Modelos que falham aqui são pulados pelo site, que tenta o próximo da lista. O site só fica sem IA se todos falharem.</p>`;
      } catch (e) { res.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
      finally { b.disabled = false; }
    });
  } catch (e) { box.innerHTML = emp(e.message); }
}
function renderAdmin() { if (!S.admin) { showView('painel'); return; } const t = $$('#admTabs .tab.on')[0]; t.click(); }
function renderAdmEstrutura() {
  const box = $('admEstrutura');
  const btn = (acao, nivel, id, pai, rot) => `<button type="button" class="btn-ghost" data-ae="${acao}" data-nivel="${nivel}" data-id="${id || ''}" data-pai="${pai || ''}">${rot}</button>`;
  box.innerHTML = `<div class="card"><div class="flex between center"><div class="card-title">${esc(S.curso.nome)}</div>${btn('criar', 'disciplina', '', S.curso.id, '+ Disciplina')}</div><p class="muted small">Curso → Disciplina → Assunto → Subassunto. Alterações valem só para o Bizu do Concurseiro X.</p></div>
    <div class="adm-tree">${S.est.map((di) => `<div class="cob-mat"><div class="cob-hdr"><span class="cob-nome">${esc(di.nome)}</span><span class="adm-acts">${btn('criar', 'assunto', '', di.id, '+ Assunto')}${btn('renomear', 'disciplina', di.id, '', 'Renomear')}${btn('excluir', 'disciplina', di.id, '', 'Excluir')}</span><span aria-hidden="true">▾</span></div>
      <div class="cob-temas">${di.assuntos.map((a) => `<div class="cob-tema-row"><span>${esc(a.nome)}</span><span class="adm-acts">${btn('criar', 'subassunto', '', a.id, '+ Sub')}${btn('renomear', 'assunto', a.id, '', 'Renomear')}${btn('excluir', 'assunto', a.id, '', 'Excluir')}</span></div>
        ${a.subassuntos.length ? `<ul class="adm-sub">${a.subassuntos.map((s) => `<li><span>• ${esc(s.nome)}</span><span class="adm-acts">${btn('renomear', 'subassunto', s.id, '', 'Renomear')}${btn('excluir', 'subassunto', s.id, '', 'Excluir')}</span></li>`).join('')}</ul>` : ''}`).join('')}</div></div>`).join('')}</div>`;
  $$('#admEstrutura .cob-hdr').forEach((h) => h.addEventListener('click', (e) => { if (!e.target.closest('button')) h.parentElement.classList.toggle('exp'); }));
  $$('#admEstrutura [data-ae]').forEach((b) => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    const { ae, nivel, id, pai } = b.dataset; let nome = '';
    if (ae === 'criar') { nome = (await pedir(`Nome do novo ${nivel}:`)); if (!nome) return; }
    if (ae === 'renomear') { nome = (await pedir('Novo nome:', b.closest('.cob-hdr,.cob-tema-row,li').querySelector('span').textContent.replace(/^•\s*/, ''))); if (!nome) return; }
    if (ae === 'excluir' && !(await confirmar(`Excluir este ${nivel} e tudo o que estiver dentro dele?`))) return;
    try { await api('/admin/estrutura', { body: { acao: ae, nivel, id, pai_id: pai, nome } }); const abertos = $$('#admEstrutura .cob-mat.exp').map((m) => m.querySelector('.cob-nome').textContent); await carregarEstrutura(); renderAdmEstrutura(); $$('#admEstrutura .cob-mat').forEach((m) => { if (abertos.includes(m.querySelector('.cob-nome').textContent)) m.classList.add('exp'); }); } catch (er) { avisar(er.message); }
  }));
}
async function renderAdmCobertura() {
  const box = $('admCobertura'); box.innerHTML = ld();
  try {
    const est = (await api('/admin/cobertura?' + cq())).disciplinas;
    box.innerHTML = `<div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Disciplina / assunto</th>${SLOTS.map(([, n]) => `<th>${n}</th>`).join('')}</tr></thead><tbody>${est.map((di) => `<tr><td colspan="${SLOTS.length + 1}"><strong>${esc(di.nome)}</strong></td></tr>${di.assuntos.map((a) => `<tr><td>${esc(a.nome)}</td>${SLOTS.map(([k]) => `<td>${a.conteudo[k] || 0}</td>`).join('')}</tr>`).join('')}`).join('')}</tbody></table><p class="muted small mt1">Inclui material ainda não publicado.</p></div>`;
  } catch (e) { box.innerHTML = emp(e.message); }
}
/* ---------------- ADMIN: BANCO DE QUESTÕES E SIMULADOS ---------------- */
const FAIXA = { verde: '🟢', amarelo: '🟡', vermelho: '🔴' };
const FLAG_TXT = { sem_questoes: 'sem questões', poucas: 'poucas questões', excesso: 'excesso', sem_banca_alvo: 'sem questão real da banca-alvo', sem_recente: 'sem questão recente', sem_nivel_adequado: 'sem nível adequado', precisa_complemento_autoral: 'precisa de complemento autoral' };
let ADM_REV = { status: 'revisao', pagina: 0 };
async function renderAdmBanco() {
  await renderAdmBanco0();
  const box = $('admBanco'); if (!box.firstChild || box.querySelector('.empty')) return;
  box.insertAdjacentHTML('afterbegin', '<div class="card mb2" id="admDup"><div class="card-title">Controle de duplicidade (uma questão, um uso)</div><div class="muted small">Verificando...</div></div>');
  try {
    const d = await api('/admin/banco/duplicidade');
    const prov = Object.entries(d.questoes_ligadas_a_prova_real || {}).map(([k, v]) => `<span class="badge">${esc(k)}: ${v}</span>`).join(' ');
    $('admDup').innerHTML = `<div class="card-title">Controle de duplicidade (uma questão, um uso)</div>
      <div class="qmeta"><span class="badge">Questões no banco: ${d.total_questoes}</span><span class="badge ${d.hash_repetido ? 'berr' : 'bok'}">Hash repetido: ${d.hash_repetido}</span><span class="badge ${d.grupos_texto_repetido ? 'berr' : 'bok'}">Grupos de texto repetido: ${d.grupos_texto_repetido}</span><span class="badge">Provas reais cadastradas: ${d.provas_reais_cadastradas}</span><span class="badge">Simulados cadastrados: ${d.simulados_cadastrados}</span></div>
      <p class="small mt1">${esc(d.regra)}</p>${prov ? `<p class="small"><strong>Questões do banco por prova de origem:</strong> ${prov}</p>` : ''}
      <p class="muted small">Ao publicar um novo simulado ou prova com questões do banco, rode esta verificação antes: o conjunto de cada simulado deve ser exclusivo.</p>`;
  } catch (e) { $('admDup').innerHTML = '<div class="card-title">Controle de duplicidade</div>' + emp(e.message); }
}
async function renderAdmBanco0() {
  const box = $('admBanco'); box.innerHTML = ld('Calculando indicadores do banco...');
  try {
    const r = await api('/admin/banco/resumo?' + cq()); const c = r.cursos[S.curso.id]; const t = r.totais;
    if (!c) { box.innerHTML = emp('Sem dados para este curso'); return; }
    const kv = (o) => Object.entries(o || {}).sort((x, y) => y[1] - x[1]).map(([k, v]) => `<span class="badge">${esc(k)}: ${v}</span>`).join(' ');
    const e = c.edital;
    box.innerHTML = `<div class="card mb2"><div class="card-title">Banco de Questões — ${esc(S.curso.nome)}</div>
      <div class="qmeta"><span class="badge q-real">🟦 Reais: ${c.reais}</span><span class="badge q-aut">🟨 Autorais: ${c.autorais}</span><span class="badge">Total: ${c.total}</span><span class="badge berr">Em revisão administrativa: ${c.sem_classificacao}</span><span class="badge">Desatualizadas: ${c.desatualizadas}</span><span class="badge">Possíveis duplicadas: ${c.duplicadas_possiveis}</span><span class="badge">Assuntos sem questões: ${c.assuntos_sem_questoes}</span></div>
      <p class="small mt1"><strong>Edital:</strong> ${e.disciplinas_com_questoes_pct}% das disciplinas · ${e.assuntos_com_questoes_pct}% dos assuntos com questões · ${e.assuntos_banca_alvo_pct === null ? 'banca-alvo (' + esc(c.banca_alvo) + '): ainda sem provas reais da banca no banco' : e.assuntos_banca_alvo_pct + '% dos assuntos com questão real da banca-alvo (' + esc(c.banca_alvo) + ')'} · ${e.assuntos_precisam_complemento} assunto(s) precisam de complementação · 🟢 ${e.verde} 🟡 ${e.amarelo} 🔴 ${e.vermelho}</p>
      <p class="small">Por status: ${kv(c.por_status)}</p><p class="small">Por banca: ${kv(c.por_banca)}</p><p class="small">Por nível: ${kv(c.por_nivel)} · Compatibilidade: ${kv(c.por_compat)}</p><p class="small">Por ano (reais): ${kv(c.por_ano)}</p>
      <p class="small">Por disciplina: ${Object.entries(c.por_disciplina).map(([d, o]) => `<span class="badge">${esc(d)}: ${o.total} (${o.reais} reais · ${o.autorais} autorais)</span>`).join(' ')}</p>
      <p class="muted small">Total geral no banco (todos os cursos): ${t.total} questões — ${t.reais} reais, ${t.autorais} autorais${typeof t.publicadas === 'number' ? `. Publicadas para os alunos: <strong>${t.publicadas}</strong> (é o número da página pública); as outras ${t.total - t.publicadas} estão anuladas, desatualizadas, duplicadas ou em revisão e não aparecem para o aluno` : ''}${t.por_curso ? ' (' + t.por_curso.map((x) => `${esc((S.cursos.find((k) => k.id === x.curso) || {}).nome || x.curso)}: ${x.total}`).join(' + ') + ')' : ''}.</p></div>
    <div class="card tbl-wrap mb2"><div class="card-title">Cobertura por assunto</div><table class="tbl"><thead><tr><th></th><th>Disciplina / assunto</th><th>Reais</th><th>Banca-alvo</th><th>Recentes</th><th>Autorais</th><th>Total</th><th>Revisão</th><th>Alertas</th></tr></thead><tbody>${c.cobertura.map((l) => `<tr><td>${FAIXA[l.faixa]}</td><td><span class="muted small">${esc(l.disciplina)}</span><br>${esc(l.assunto)}</td><td>${l.reais}</td><td>${l.reais_alvo}</td><td>${l.recentes}</td><td>${l.autorais}</td><td><strong>${l.total}</strong></td><td>${l.em_revisao + l.desatualizadas}</td><td class="small">${l.flags.map((f) => FLAG_TXT[f] || f).join('; ')}</td></tr>`).join('')}</tbody></table><p class="muted small mt1">🟢 boa (≥ 10 questões e questões reais da banca-alvo quando existem provas) · 🟡 média · 🔴 insuficiente (&lt; 6). Contam apenas questões publicadas, atualizadas e compatíveis com o nível do cargo.</p></div>
    <div class="card mb2"><div class="card-title">Fila de revisão administrativa</div><div class="filters"><div class="fgroup"><label for="admRevSt">Status</label><select id="admRevSt"><option value="revisao">Em revisão</option><option value="desatualizada">Desatualizadas</option><option value="anulada">Anuladas</option><option value="duplicada">Duplicadas</option></select></div></div><div id="admRevLista"></div></div>
    <div class="card tbl-wrap"><div class="card-title">Arquivos do Drive processados</div><div id="admFontes">${ld()}</div></div>`;
    $('admRevSt').value = ADM_REV.status; $('admRevSt').addEventListener('change', () => { ADM_REV = { status: $('admRevSt').value, pagina: 0 }; carregarRev(); });
    carregarRev();
    api('/admin/fontes').then((f) => { $('admFontes').innerHTML = `<table class="tbl"><thead><tr><th>Arquivo</th><th>Pasta</th><th>Tipo</th><th>Questões</th><th>Status</th></tr></thead><tbody>${f.fontes.filter((x) => !x.curso_id || x.curso_id === S.curso.id).map((x) => `<tr><td>${esc(x.nome)}</td><td>${esc(x.pasta || '')}</td><td>${esc(x.categoria)}</td><td>${x.qtd_questoes || '—'}</td><td>${esc(x.status)}${x.obs ? `<br><span class="muted small">${esc(x.obs)}</span>` : ''}</td></tr>`).join('')}</tbody></table>`; }).catch(() => { $('admFontes').innerHTML = ''; });
  } catch (e) { box.innerHTML = emp(e.message); }
}
async function carregarRev() {
  const box = $('admRevLista'); box.innerHTML = ld();
  try {
    const r = await api(`/admin/banco/revisao?${cq()}&status=${ADM_REV.status}&pagina=${ADM_REV.pagina}`);
    box.innerHTML = `<p class="muted small">${plural(r.total, 'questão', 'questões')} · página ${ADM_REV.pagina + 1}</p>` + (r.questoes.length ? r.questoes.map((q) => `<div class="qcard" data-q="${q.id}"><div class="qmeta"><span class="badge ${q.tipo === 'real' ? 'q-real' : 'q-aut'}">${q.tipo === 'real' ? '🟦 REAL' : '🟨 AUTORAL'}</span><span class="badge">${esc(q.concurso || q.origem || '')}${q.numero_questao ? ' · Q' + q.numero_questao : ''}</span><span class="badge">${esc(q.disciplina)} › ${esc(q.assunto)}</span></div>
      <div class="qenunciado small">${esc((q.enunciado || '').slice(-600))}</div><ol type="A" class="small">${(q.opcoes || []).map((o, i) => `<li${i === q.gabarito ? ' class="bold"' : ''}>${esc(o)}</li>`).join('')}</ol>
      <p class="small"><strong>Motivo:</strong> ${esc(q.motivo_status || '—')}</p>${q.legislacao_considerada ? `<p class="small muted">Legislação considerada: ${esc(q.legislacao_considerada)}</p>` : ''}
      <div class="sim-acoes"><button type="button" class="btn-blue btn-sm" data-st="publicada">Publicar</button><button type="button" class="btn-ghost btn-sm" data-st="revisao">Revisão</button><button type="button" class="btn-ghost btn-sm" data-st="desatualizada">Desatualizada</button><button type="button" class="btn-ghost btn-sm" data-st="anulada">Anulada</button><button type="button" class="btn-ghost btn-sm" data-st="excluir">Excluir</button></div></div>`).join('') : emp('Nada nesta fila')) +
      `<div class="sim-acoes">${ADM_REV.pagina > 0 ? '<button type="button" class="btn-ghost btn-sm" id="revAnt">‹ Anterior</button>' : ''}${(ADM_REV.pagina + 1) * 30 < r.total ? '<button type="button" class="btn-ghost btn-sm" id="revProx">Próxima ›</button>' : ''}</div>`;
    $$('#admRevLista [data-st]').forEach((b) => b.addEventListener('click', async () => {
      const id = b.closest('.qcard').dataset.q, st = b.dataset.st;
      try {
        if (st === 'excluir') { if (!(await confirmar('Excluir definitivamente esta questão?'))) return; await api('/admin/banco/questao', { body: { id, acao: 'excluir' } }); }
        else { const motivo = st === 'publicada' ? null : (await pedir('Motivo (opcional):')) || null; await api('/admin/banco/questao', { body: { id, acao: 'status', status: st, motivo } }); }
        carregarRev();
      } catch (e) { avisar(e.message); }
    }));
    if ($('revAnt')) $('revAnt').addEventListener('click', () => { ADM_REV.pagina--; carregarRev(); });
    if ($('revProx')) $('revProx').addEventListener('click', () => { ADM_REV.pagina++; carregarRev(); });
  } catch (e) { box.innerHTML = emp(e.message); }
}
let ADM_SIM_ED = null;
async function renderAdmSimulados() {
  const box = $('admSimulados'); box.innerHTML = ld();
  try {
    const l = (await api('/admin/simulados?' + cq())).simulados; ADM_SIM_ED = null;
    const f = (id, rot, v, ph) => `<div class="fgroup"><label for="${id}">${rot}</label><input id="${id}" value="${esc(v || '')}" placeholder="${esc(ph || '')}"></div>`;
    box.innerHTML = `<div class="card mb2"><div class="card-title" id="asTit">Novo simulado — ${esc(S.curso.nome)}</div><p class="muted small">Cole os links de compartilhamento do Google Drive (“qualquer pessoa com o link”). O simulado só aparece para os alunos depois de publicado.</p>
      <div class="filters">${f('asTitulo', 'Título')}${f('asCargo', 'Cargo')}${f('asBanca', 'Banca')}${f('asAno', 'Ano')}<div class="fgroup"><label for="asCat">Categoria</label><select id="asCat"><option value="prova_real">Prova real</option><option value="simulado">Simulado</option></select></div>${f('asNum', 'Número')}<div class="fgroup"><label for="asData">Data da prova</label><input id="asData" type="date"></div>${f('asTipo', 'Tipo', 'Prova real', 'Prova real / Simulado autoral')}${f('asProva', 'Link da prova')}${f('asGab', 'Link do gabarito')}${f('asCom', 'Link do gabarito comentado')}${f('asDesc', 'Descrição (opcional)')}
      <div class="fgroup"><label><input type="checkbox" id="asPub"> Publicado</label></div><button type="button" class="btn-blue" id="asSalvar">Salvar simulado</button><button type="button" class="btn-ghost hidden" id="asCancel">Cancelar edição</button></div><div class="muted small" id="asMsg" role="status"></div></div>
    <div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Simulado</th><th>Categoria</th><th>Banca / ano</th><th>Links</th><th>Status</th><th></th></tr></thead><tbody>${l.map((s) => `<tr data-id="${s.id}"><td>${esc(s.titulo)}<br><span class="muted small">${esc(s.tipo || '')} · ${esc(s.cargo || '')}</span></td><td>${s.categoria === 'simulado' ? 'Simulado' : 'Prova real'}${s.numero ? ' nº ' + s.numero : ''}</td><td>${esc(s.banca || '')} ${esc(s.ano || '')}</td><td class="small">${s.prova_url ? '✔ prova ' : '✘ prova '}${s.gabarito_url ? '✔ gabarito ' : '✘ gabarito '}${s.comentario_url ? '✔ comentado' : '✘ comentado'}</td><td>${s.publicado ? '<span class="badge bok">Publicado</span>' : '<span class="badge">Rascunho</span>'}</td><td class="adm-acts"><button type="button" class="btn-ghost btn-sm" data-ed="${s.id}">Editar</button><button type="button" class="btn-ghost btn-sm" data-pub="${s.id}" data-v="${s.publicado ? 0 : 1}">${s.publicado ? 'Despublicar' : 'Publicar'}</button><button type="button" class="btn-ghost btn-sm" data-del="${s.id}">Excluir</button></td></tr>`).join('')}</tbody></table></div>`;
    const corpo = () => ({ titulo: $('asTitulo').value, cargo: $('asCargo').value, banca: $('asBanca').value, ano: $('asAno').value, tipo: $('asTipo').value || ($('asCat').value === 'simulado' ? 'Simulado autoral' : 'Prova real'), categoria: $('asCat').value, numero: parseInt($('asNum').value, 10) || null, data_prova: $('asData').value || null, prova_url: $('asProva').value.trim(), gabarito_url: $('asGab').value.trim(), comentario_url: $('asCom').value.trim(), descricao: $('asDesc').value, publicado: $('asPub').checked });
    $('asSalvar').addEventListener('click', async () => {
      try { await api('/admin/simulados', { body: { ...corpo(), acao: ADM_SIM_ED ? 'editar' : 'criar', id: ADM_SIM_ED, curso_id: S.curso.id } }); renderAdmSimulados(); } catch (e) { $('asMsg').textContent = e.message; }
    });
    $('asCancel').addEventListener('click', renderAdmSimulados);
    $$('#admSimulados [data-ed]').forEach((b) => b.addEventListener('click', () => {
      const s = l.find((x) => x.id === b.dataset.ed); ADM_SIM_ED = s.id; $('asTit').textContent = 'Editar simulado'; $('asCancel').classList.remove('hidden');
      [['asTitulo', 'titulo'], ['asCargo', 'cargo'], ['asBanca', 'banca'], ['asAno', 'ano'], ['asTipo', 'tipo'], ['asProva', 'prova_url'], ['asGab', 'gabarito_url'], ['asCom', 'comentario_url'], ['asDesc', 'descricao'], ['asNum', 'numero'], ['asData', 'data_prova']].forEach(([i, k]) => { $(i).value = s[k] || ''; }); $('asCat').value = s.categoria || 'prova_real'; $('asPub').checked = !!s.publicado; window.scrollTo(0, 0);
    }));
    $$('#admSimulados [data-pub]').forEach((b) => b.addEventListener('click', async () => { await api('/admin/simulados', { body: { acao: 'publicar', id: b.dataset.pub, publicado: b.dataset.v === '1' } }).catch((e) => avisar(e.message)); renderAdmSimulados(); }));
    $$('#admSimulados [data-del]').forEach((b) => b.addEventListener('click', async () => { if ((await confirmar('Excluir este simulado?'))) { await api('/admin/simulados', { body: { acao: 'excluir', id: b.dataset.del } }).catch((e) => avisar(e.message)); renderAdmSimulados(); } }));
  } catch (e) { box.innerHTML = emp(e.message); }
}
async function renderAdmComentarios() {
  const box = $('admComentarios'); box.innerHTML = ld();
  try {
    const f = box.dataset.f || 'denunciados'; const r = await api('/admin/comentarios?filtro=' + f);
    box.innerHTML = `<div class="card mb2"><div class="card-title">Comentários dos alunos (${r.total} no total)</div><div class="filters"><div class="fgroup"><label for="acFiltro">Mostrar</label><select id="acFiltro"><option value="denunciados"${f === 'denunciados' ? ' selected' : ''}>Denunciados ou ocultos</option><option value="todos"${f === 'todos' ? ' selected' : ''}>Mais recentes</option></select></div></div>
      <p class="muted small">Comentários com 3 denúncias de alunos diferentes ficam ocultos automaticamente. Você pode liberar, ocultar ou excluir.</p></div>
      <div class="card">${r.comentarios.length ? r.comentarios.map((c) => `<div class="cob-tema-row" data-id="${c.id}"><span><strong>${esc(c.autor)}</strong> ${c.oculto ? '<span class="badge berr">oculto</span>' : ''}${c.denuncias ? `<span class="badge">${c.denuncias} denúncia(s)</span>` : ''}<br>${esc(c.texto)}<br><span class="muted small">Questão: ${esc(c.enunciado)}…</span></span><span class="adm-acts">${c.oculto || c.denuncias ? '<button type="button" class="btn-ghost btn-sm" data-ac="liberar">Liberar</button>' : '<button type="button" class="btn-ghost btn-sm" data-ac="ocultar">Ocultar</button>'}<button type="button" class="btn-ghost btn-sm" data-ac="excluir">Excluir</button></span></div>`).join('') : emp('Nenhum comentário para moderar')}</div>`;
    $('acFiltro').addEventListener('change', () => { box.dataset.f = $('acFiltro').value; renderAdmComentarios(); });
    $$('#admComentarios [data-ac]', box).forEach((b) => b.addEventListener('click', async () => {
      if (b.dataset.ac === 'excluir' && !(await confirmar('Excluir este comentário?'))) return;
      await api('/admin/comentarios', { body: { id: b.closest('[data-id]').dataset.id, acao: b.dataset.ac } }).catch((e) => avisar(e.message)); renderAdmComentarios();
    }));
  } catch (e) { box.innerHTML = emp(e.message); }
}
async function renderAdmVideos() {
  const box = $('admVideos'); box.innerHTML = ld();
  try {
    const vs = (await api('/admin/videos?' + cq())).videos;
    box.innerHTML = `<div class="card mb2"><div class="card-title">Adicionar vídeo do YouTube — ${esc(S.curso.nome)}</div><p class="muted small">Só vídeos reais, que permitem incorporação. O vídeo é validado no YouTube antes de salvar; nada é baixado nem hospedado aqui.</p>
      <div class="filters"><div class="fgroup"><label for="avAss">Assunto</label><select id="avAss">${S.est.map((d) => `<optgroup label="${esc(d.nome)}">${d.assuntos.map((x) => `<option value="${x.id}">${esc(x.nome)}</option>`).join('')}</optgroup>`).join('')}</select></div>
      <div class="fgroup"><label for="avUrl">Link do vídeo</label><input id="avUrl" placeholder="https://www.youtube.com/watch?v=..."></div><div class="fgroup"><label for="avOrd">Ordem</label><input id="avOrd" type="number" min="1" value="1"></div><button type="button" class="btn-blue" id="avAdd">Adicionar</button></div><div class="muted small" id="avMsg" role="status"></div></div>
    <div class="card tbl-wrap"><div class="card-title">${plural(vs.length, 'vídeo', 'vídeos')} neste curso</div><table class="tbl"><thead><tr><th>Disciplina / assunto</th><th>Vídeo</th><th>Status</th><th></th></tr></thead><tbody>${vs.map((v) => `<tr><td>${esc(v.disciplina)}<br><span class="muted small">${esc(v.assunto)}</span></td><td><a href="https://www.youtube.com/watch?v=${encodeURIComponent(v.video_id)}" target="_blank" rel="noopener noreferrer">${esc(v.titulo)}</a><br><span class="muted small">${esc(v.canal || '')}</span></td><td>${v.publicado ? '<span class="badge bok">Publicado</span>' : '<span class="badge">Oculto</span>'}</td><td class="adm-acts"><button type="button" class="btn-ghost btn-sm" data-pub="${v.id}" data-v="${v.publicado ? 0 : 1}">${v.publicado ? 'Ocultar' : 'Publicar'}</button><button type="button" class="btn-ghost btn-sm" data-del="${v.id}">Excluir</button></td></tr>`).join('')}</tbody></table></div>`;
    $('avAdd').addEventListener('click', async () => { $('avMsg').textContent = 'Validando...'; try { await api('/admin/videos', { body: { acao: 'criar', assunto_id: $('avAss').value, url: $('avUrl').value.trim(), ordem: $('avOrd').value } }); renderAdmVideos(); } catch (e) { $('avMsg').textContent = e.message; } });
    $$('#admVideos [data-pub]').forEach((b) => b.addEventListener('click', async () => { await api('/admin/videos', { body: { acao: 'publicar', id: b.dataset.pub, publicado: b.dataset.v === '1' } }).catch((e) => avisar(e.message)); renderAdmVideos(); }));
    $$('#admVideos [data-del]').forEach((b) => b.addEventListener('click', async () => { if ((await confirmar('Excluir este vídeo?'))) { await api('/admin/videos', { body: { acao: 'excluir', id: b.dataset.del } }).catch((e) => avisar(e.message)); renderAdmVideos(); } }));
  } catch (e) { box.innerHTML = emp(e.message); }
}
/* ---- Admin: acessos por prazo, uso das questões e apostilas ---- */
async function renderAdmAcessos() {
  const box = $('admAcessos'); box.innerHTML = ld();
  try {
    const l = (await api('/admin/acessos')).acessos;
    const f = (id, rot, v, tp) => `<div class="fgroup"><label for="${id}">${rot}</label><input id="${id}" type="${tp || 'text'}" value="${esc(v || '')}"></div>`;
    box.innerHTML = `<div class="card mb2"><div class="card-title">Nova conta de aluno com prazo</div><p class="muted small">Cria a conta no sistema de autenticação (somente perfil de aluno) e registra o prazo de acesso. O prazo é aplicado no servidor.</p>
      <div class="filters">${f('acEmail', 'E-mail', '', 'email')}${f('acSenha', 'Senha inicial', '', 'password')}${f('acNome', 'Nome')}<div class="fgroup fgroup-sm"><label for="acMeses">Meses</label><input id="acMeses" type="number" min="1" max="36" value="6"></div><div class="fgroup"><label for="acCursos">Cursos do plano</label><select id="acCursos"><option value="">Todos os cursos</option>${S.cursos.map((c) => `<option value="${esc(c.id)}">Só ${esc(c.nome)}</option>`).join('')}</select></div><button type="button" class="btn-blue" id="acCriar">Criar conta</button></div><div class="muted small" id="acMsg" role="status"></div></div>
      <div class="card tbl-wrap"><table class="tbl adm-tbl-sm"><thead><tr><th>E-mail</th><th>Nome</th><th>Ativada em</th><th>Expira em</th><th>Dias</th><th>Situação</th><th>Cursos</th><th>Último acesso</th><th>Ações</th></tr></thead><tbody>${l.map((a) => `<tr data-u="${a.user_id}"><td>${esc(a.email || '—')}</td><td>${esc(a.nome || '—')}</td><td>${dtBR(a.ativado_em)}</td><td>${dtBR(a.expira_em)}</td><td>${a.dias_restantes ?? '—'}</td><td><span class="badge${a.situacao === 'ativo' ? ' bgold' : ''}">${esc(a.situacao)}</span></td><td class="small td-cursos">${a.cursos && a.cursos.length ? a.cursos.map((c) => esc((S.cursos.find((x) => x.id === c) || {}).nome || c)).join(', ') : 'Todos'}</td><td>${a.ultimo_login ? dtBR(a.ultimo_login) : '—'}</td><td><button type="button" class="btn-ghost btn-sm" data-ac="renovar">Renovar +6m</button> <button type="button" class="btn-ghost btn-sm" data-ac="${a.situacao === 'suspenso' ? 'reativar' : 'suspender'}">${a.situacao === 'suspenso' ? 'Reativar' : 'Suspender'}</button> <button type="button" class="btn-ghost btn-sm" data-ac="historico">Histórico</button> <button type="button" class="btn-ghost btn-sm" data-ac="senha">Nova senha</button> <button type="button" class="btn-ghost btn-sm" data-ac="cursos">Cursos</button></td></tr>`).join('') || '<tr><td colspan="9" class="muted">Nenhuma conta com prazo.</td></tr>'}</tbody></table></div><div id="acHist"></div>`;
    $('acCriar').addEventListener('click', async () => {
      try { const r = await api('/admin/acessos/criar', { body: { email: $('acEmail').value, password: $('acSenha').value, nome: $('acNome').value, meses: +$('acMeses').value || 6, curso_id: $('acCursos').value || (S.curso && S.curso.id), cursos: $('acCursos').value ? [$('acCursos').value] : [] } }); $('acMsg').textContent = r.ja_existia ? 'Conta já existia; prazo registrado se ainda não havia.' : 'Conta criada.'; renderAdmAcessos(); } catch (e) { $('acMsg').textContent = e.message; }
    });
    $$('#admAcessos [data-ac]').forEach((b) => b.addEventListener('click', async () => {
      const uid = b.closest('tr').dataset.u, ac = b.dataset.ac;
      if (ac === 'historico') { const a = l.find((x) => x.user_id === uid); $('acHist').innerHTML = `<div class="card"><div class="card-title">Histórico — ${esc(a.email)}</div>${(a.historico || []).map((h) => `<div class="small">${esc(new Date(h.em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))} · <strong>${esc(h.evento)}</strong>${h.ate ? ' · até ' + dtBR(h.ate) : ''}${h.motivo ? ' · ' + esc(h.motivo) : ''}${h.por ? ' · por ' + esc(h.por) : ''}</div>`).join('') || '<div class="muted small">Sem eventos.</div>'}</div>`; return; }
      if (ac === 'cursos') {
        const a = l.find((x) => x.user_id === uid);
        const atual = a && a.cursos && a.cursos.length === 1 ? a.cursos[0] : '';
        const r = await dialogo({ titulo: 'Cursos do plano', texto: `Escolha o que ${a ? a.email : 'este aluno'} pode acessar:`, opcoes: [{ v: '*', t: 'Todos os cursos' }, ...S.cursos.map((c) => ({ v: c.id, t: 'Só ' + c.nome }))], atual: atual || '*' });
        if (r === null) return;
        try {
          await api('/admin/acessos', { body: { user_id: uid, acao: 'cursos', cursos: r === '*' ? [] : [r] } });
          if (a) a.cursos = r === '*' ? null : [r];
          const td = b.closest('tr').querySelector('td.td-cursos'); if (td) td.textContent = r === '*' ? 'Todos' : ((S.cursos.find((x) => x.id === r) || {}).nome || r);
          $('acMsg').textContent = 'Cursos do plano atualizados.';
        } catch (e) { $('acMsg').textContent = e.message; }
        return;
      }
      if (ac === 'senha') {
        const a = l.find((x) => x.user_id === uid);
        const nova = (await pedir(`Senha temporária para ${a ? a.email : 'este aluno'} (mínimo 8 caracteres). Ele será obrigado a trocá-la ao entrar:`));
        if (!nova) return;
        try { await api('/admin/acessos', { body: { user_id: uid, acao: 'senha', senha: nova } }); $('acMsg').textContent = 'Senha temporária definida. Envie ao aluno; ele troca no próximo acesso.'; } catch (e) { $('acMsg').textContent = e.message; }
        return;
      }
      if (ac === 'renovar' && !(await confirmar('Renovar o acesso por mais 6 meses?'))) return;
      if (ac === 'suspender' && !(await confirmar('Suspender o acesso desta conta?'))) return;
      try { await api('/admin/acessos', { body: { user_id: uid, acao: ac, meses: 6 } }); renderAdmAcessos(); } catch (e) { $('acMsg').textContent = e.message; }
    }));
  } catch (e) { box.innerHTML = emp(e.message); }
}
// Central → Vendas do pré-lançamento: pedidos, eventos do gateway e e-mails enviados (mesma base do checkout).
async function renderAdmVendas() {
  const box = $('admVendas'); box.innerHTML = ld();
  try {
    const d = await api('/admin/vendas');
    const reais = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
    const of = d.oferta || {};
    const quando = (x) => x ? new Date(x).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—';
    box.innerHTML = `<div class="card mb2"><div class="card-title">Pré-lançamento${of.teste ? ' · AMBIENTE DE TESTE' : ''}</div>
      <p class="small">Fase: <strong>${esc(of.fase || '?')}</strong> · pagamento: <strong>${esc(of.pagamento || '?')}</strong> · checkout ${of.checkout_aberto ? '<strong>aberto</strong>' : '<strong>fechado</strong>'}${of.fornecedor_completo ? '' : ' · <span style="color:#f3746a">falta preencher fornecedor (nome, CPF/CNPJ, endereço)</span>'}</p>
      ${d.config ? `<p class="small">Configuração (${esc(d.config.ambiente)}): Asaas <strong>${esc(d.config.asaas)}</strong> · token do webhook <strong>${d.config.webhook_token ? 'ok' : 'falta'}</strong> · e-mail (Resend) <strong>${d.config.resend ? 'ok' : 'falta'}</strong>${d.config.ambiente === 'producao' ? ` · cobrança real <strong>${d.config.cobranca_real_liberada ? 'LIBERADA' : 'travada (aguarda reauditoria)'}</strong>` : ''}</p>` : ''}
      <p class="small">Lista de espera: <strong>${d.pedidos.filter((p) => p.origem === 'lista_espera').length}</strong> link(s) gerado(s) · <button class="btn-ghost btn-sm" type="button" data-vdl="gerar_lista">Gerar links da lista de espera</button> <button class="btn-ghost btn-sm" type="button" data-vdl="enviar_lista">Enviar links da lista (bloqueado até liberar)</button></p>
      <p class="small">Reservas abertas: <strong>${d.resumo.reservas}</strong> · pedidos: <strong>${d.resumo.pedidos}</strong> · pagos: <strong>${d.resumo.pagos}</strong> · receita bruta: <strong>${reais(d.resumo.receita_centavos)}</strong></p></div>
      <div class="card mb2"><div class="card-title">Reservas do pré-lançamento (${d.pedidos.filter((p) => p.preco_garantido).length})</div>
        <div class="flex gap2 wrap mb2"><button class="btn-ghost btn-sm" type="button" id="vdCsv">Exportar reservas (CSV)</button><button class="btn-ghost btn-sm" type="button" id="vdConc">Exportar conciliação (CSV)</button><span class="muted small">Dados pessoais: uso só para a reserva e o link de pagamento (LGPD).</span></div>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Data/hora</th><th>Nome</th><th>E-mail</th><th>CPF</th><th>Celular</th><th>Situação</th></tr></thead><tbody>
        ${d.pedidos.filter((p) => p.preco_garantido).map((p) => `<tr><td>${quando(p.reservado_em || p.criado_em)}</td><td>${esc(p.nome)}</td><td>${esc(p.email)}</td><td>${esc(p.cpf || '')}</td><td>${esc(p.telefone || '')}</td><td>${esc(p.status)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nenhuma reserva ainda.</td></tr>'}
        </tbody></table></div></div>
      <div class="card mb2"><div class="card-title">Pedidos</div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Quando</th><th>Aluno</th><th>Forma</th><th>Valor</th><th>Situação</th><th></th></tr></thead><tbody>
      ${d.pedidos.map((p) => `<tr><td>${quando(p.criado_em)}</td><td>${esc(p.nome)}<br><span class="muted small">${esc(p.email)}</span></td><td>${esc(p.metodo)}${p.parcelas > 1 ? ' ' + p.parcelas + '×' : ''} · ${esc(p.gateway)}<br><span class="muted small">origem: ${esc(p.origem || '')}</span></td><td>${reais(p.valor_centavos)}</td><td>${esc(p.estado || p.status)}${p.protocolo ? '<br><span class="muted small">' + esc(p.protocolo) + '</span>' : ''}${p.conferencia_motivo ? '<br><strong style="color:#f3746a">Conferência manual:</strong> <span class="small">' + esc(p.conferencia_motivo) + '</span>' : ''}</td>
        <td>${p.status === 'pendente' && (p.gateway === 'link' || p.gateway === 'manual') ? `<button class="btn-ghost btn-sm" data-vd="marcar_pago" data-id="${p.id}">Confirmar pagamento</button>` : ''}${['pago', 'reembolso_solicitado'].includes(p.status) ? `<button class="btn-ghost btn-sm" data-vd="reembolsar" data-id="${p.id}">Reembolsar</button>` : ''}
        ${of.teste && p.status === 'pendente' ? `<button class="btn-ghost btn-sm" data-sim="pago" data-id="${p.id}">Simular pago</button><button class="btn-ghost btn-sm" data-sim="recusado" data-id="${p.id}">Simular recusa</button>` : ''}
        ${of.teste && p.token ? `<br><a class="small" href="/venda.html?r=${esc(p.token)}" target="_blank" rel="noopener">Link do e-mail (reserva/pagamento)</a>` : ''}${of.teste && p.senha_token ? `<br><a class="small" href="/venda.html?senha=${esc(p.senha_token)}" target="_blank" rel="noopener">Link do comprovante (criar senha)</a>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nenhum pedido ainda.</td></tr>'}
      </tbody></table></div><p class="small" id="vdAdmMsg" role="status"></p></div>
      <div class="card mb2"><div class="card-title">Últimos eventos do gateway</div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Quando</th><th>Origem</th><th>Evento</th><th>Resultado</th></tr></thead><tbody>
      ${d.eventos.map((e) => `<tr><td>${quando(e.recebido_em)}</td><td>${esc(e.gateway)}</td><td>${esc(e.tipo)}</td><td>${esc(e.resultado || '')}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Nenhum evento.</td></tr>'}</tbody></table></div></div>
      <div class="card mb2"><div class="card-title">E-mails transacionais</div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Quando</th><th>Para</th><th>Modelo</th><th>Situação</th></tr></thead><tbody>
      ${d.emails.map((e) => `<tr><td>${quando(e.criado_em)}</td><td>${esc(e.para)}</td><td>${esc(e.modelo)}</td><td>${esc(e.status === 'sem_provedor' ? 'não enviado (falta configurar o envio)' : e.status)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Nenhum e-mail.</td></tr>'}</tbody></table></div></div>`;
    const csv = $('vdCsv');
    if (csv) csv.addEventListener('click', () => {
      const cel = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const linhas = [['data_hora', 'nome', 'email', 'cpf', 'celular', 'situacao', 'aceite_termos_em'].join(';')]
        .concat(d.pedidos.filter((p) => p.preco_garantido).map((p) => [quando(p.reservado_em || p.criado_em), p.nome, p.email, p.cpf, p.telefone, p.status, quando(p.aceite_termos_em)].map(cel).join(';')));
      const blob = new Blob(['\ufeff' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'reservas-bizu-' + new Date().toISOString().slice(0, 10) + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
    const conc = $('vdConc');
    if (conc) conc.addEventListener('click', () => {
      // conciliação: reserva, nome, e-mail, CPF (mascarado), valor, meio, estado, liberação e fim do acesso, conferência
      const cel = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const linhas = [['origem_preco', 'protocolo', 'pedido', 'referencia_cobranca', 'nome', 'email', 'cpf', 'valor', 'meio', 'parcelas', 'estado', 'pago_em', 'liberacao_acesso', 'expiracao_acesso', 'reembolsado_em', 'conferencia_manual'].join(';')]
        .concat(d.pedidos.map((p) => [p.origem, p.protocolo, p.id, p.gateway_ref || '', p.nome, p.email, p.cpf, (p.valor_centavos / 100).toFixed(2).replace('.', ','), p.metodo, p.parcelas, p.estado || p.status, quando(p.pago_em), quando(p.acesso_inicio), quando(p.acesso_fim), quando(p.reembolsado_em), p.conferencia_motivo || ''].map(cel).join(';')));
      const blob = new Blob(['\ufeff' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'conciliacao-bizu-' + new Date().toISOString().slice(0, 10) + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
    box.querySelectorAll('[data-vd]').forEach((b) => b.addEventListener('click', async () => {
      const txt = b.dataset.vd === 'reembolsar' ? 'Reembolsar este pedido? O valor é devolvido integralmente e o acesso é cancelado na hora.' : 'Confirmar que este pagamento foi recebido? O acesso do aluno será liberado conforme o plano.';
      if (!(await confirmar(txt))) return;
      try { await api('/admin/vendas/acao', { body: { id: b.dataset.id, acao: b.dataset.vd } }); renderAdmVendas(); } catch (e) { $('vdAdmMsg').textContent = e.message; }
    }));
    box.querySelectorAll('[data-vdl]').forEach((b) => b.addEventListener('click', async () => {
      if (b.dataset.vdl === 'enviar_lista' && !(await confirmar('Enviar agora o link com o preço da lista de espera para os registros da lista?'))) return;
      try { const r = await api('/admin/vendas/acao', { body: { acao: b.dataset.vdl } }); await renderAdmVendas(); $('vdAdmMsg').textContent = b.dataset.vdl === 'gerar_lista' ? `Links gerados: ${r.criados} (já existiam: ${r.ja_existiam}). Nada foi enviado.` : `Enviados: ${r.enviados}.`; } catch (e) { $('vdAdmMsg').textContent = e.message; }
    }));
    box.querySelectorAll('[data-sim]').forEach((b) => b.addEventListener('click', async () => {
      try { await api('/venda/teste/evento', { body: { pedido_id: b.dataset.id, classe: b.dataset.sim } }); renderAdmVendas(); } catch (e) { $('vdAdmMsg').textContent = e.message; }
    }));
  } catch (e) { box.innerHTML = emp(e.message); }
}
async function renderAdmLoja() {
  const box = $('admLoja'); box.innerHTML = ld();
  try {
    const ps = (await api('/admin/loja')).produtos;
    const reais = (c) => (c ? (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : 'a definir');
    box.innerHTML = `<div class="card mb2"><div class="card-title">Loja avulsa</div><p class="muted small">Produtos avulsos aparecem em /loja.html só quando estiverem ativos. "Vendidos" e "avaliação" só aparecem quando existirem pedidos pagos e avaliações de quem comprou — nunca números inventados. A venda fica fechada até o provedor Pix, os preços e o CNPJ dos Termos serem definidos.</p>
      <div class="filters"><div class="fgroup fgrow"><label for="ljNome">Nome</label><input id="ljNome" maxlength="120"></div><div class="fgroup fgroup-sm"><label for="ljPreco">Preço (R$, opcional)</label><input id="ljPreco" inputmode="decimal" placeholder="a definir"></div>
      <div class="fgroup"><label for="ljCurso">Curso</label><select id="ljCurso"><option value="">Os dois</option>${S.cursos.map((c) => `<option value="${esc(c.id)}">${esc(c.nome)}</option>`).join('')}</select></div></div>
      <div class="fgroup mt1"><label for="ljDesc">Descrição</label><textarea id="ljDesc" rows="2" maxlength="1000"></textarea></div>
      <label class="small mt1" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="ljAtivo"> Mostrar na loja pública</label>
      <div class="flex gap1 mt1"><button type="button" class="btn-blue" id="ljSalvar">Salvar produto</button><button type="button" class="btn-ghost hidden" id="ljNovo">Novo produto</button></div><p class="muted small" id="ljMsg" role="status"></p></div>
      <div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Produto</th><th>Curso</th><th>Preço</th><th>Na loja</th><th></th></tr></thead><tbody>${ps.map((x) => `<tr data-id="${x.id}"><td>${esc(x.nome)}</td><td class="small">${esc(x.curso_id ? ((S.cursos.find((c) => c.id === x.curso_id) || {}).nome || x.curso_id) : 'Os dois')}</td><td>${reais(x.preco_centavos)}</td><td>${x.ativo ? 'sim' : 'não'}</td><td><button type="button" class="btn-ghost btn-sm" data-lj="editar">Editar</button> <button type="button" class="btn-ghost btn-sm" data-lj="excluir">Excluir</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Nenhum produto cadastrado.</td></tr>'}</tbody></table></div>`;
    let editando = null;
    const preencher = (x) => { editando = x ? x.id : null; $('ljNome').value = x ? x.nome : ''; $('ljPreco').value = x && x.preco_centavos ? (x.preco_centavos / 100).toFixed(2).replace('.', ',') : ''; $('ljCurso').value = x ? x.curso_id || '' : ''; $('ljDesc').value = x ? x.descricao || '' : ''; $('ljAtivo').checked = !!(x && x.ativo); $('ljNovo').classList.toggle('hidden', !x); };
    $('ljNovo').addEventListener('click', () => preencher(null));
    $('ljSalvar').addEventListener('click', async () => {
      const pr = $('ljPreco').value.trim().replace(/\./g, '').replace(',', '.');
      try { await api('/admin/loja', { body: { id: editando, nome: $('ljNome').value, preco_centavos: pr ? Math.round(parseFloat(pr) * 100) : null, curso_id: $('ljCurso').value || null, descricao: $('ljDesc').value, ativo: $('ljAtivo').checked } }); renderAdmLoja(); }
      catch (e) { $('ljMsg').textContent = e.message; }
    });
    $$('#admLoja [data-lj]').forEach((b) => b.addEventListener('click', async () => {
      const x = ps.find((y) => y.id === b.closest('tr').dataset.id);
      if (b.dataset.lj === 'editar') { preencher(x); $('ljNome').focus(); return; }
      if (!(await confirmar(`Excluir o produto "${x.nome}"?`, 'Excluir'))) return;
      try { await api('/admin/loja', { body: { acao: 'excluir', id: x.id } }); renderAdmLoja(); } catch (e) { $('ljMsg').textContent = e.message; }
    }));
  } catch (e) { box.innerHTML = emp(e.message); }
}
async function renderAdmUso() {
  const box = $('admUso'); box.innerHTML = ld();
  try {
    const [r, mont] = await Promise.all([api('/admin/uso/resumo?' + cq()), api('/admin/simulados/montados?' + cq())]);
    const ctxNome = { prova_real: 'Prova real', simulado_pdf: 'Simulado (PDF)', simulado: 'Simulado montado' };
    const discs = [...new Map(r.por_assunto.map((x) => [x.disciplina_id, x.disciplina])).entries()];
    box.innerHTML = `<div class="card mb2"><div class="card-title">Histórico de uso — ${esc(S.curso.nome)}</div><p class="muted small">Cada questão de prova real ou simulado fica registrada. Ao montar um simulado, o sistema só usa questões autorais ainda inéditas; se faltar, avisa e não completa com repetidas.</p>
      <div class="res-grid"><div class="card"><div class="muted small">Itens no histórico</div><strong>${r.historico_total}</strong></div>${Object.entries(r.por_contexto).map(([k, n]) => `<div class="card"><div class="muted small">${ctxNome[k] || k}</div><strong>${n}</strong></div>`).join('')}<div class="card"><div class="muted small">Autorais inéditas</div><strong>${r.autorais_ineditas}</strong> <span class="muted small">de ${r.autorais_publicadas}</span></div><div class="card"><div class="muted small">Autorais já usadas</div><strong>${r.autorais_ja_usadas}</strong></div></div></div>
      <div class="card mb2"><div class="card-title">Montar simulado inédito</div>
        <div class="filters"><div class="fgroup fgrow"><label for="muTitulo">Título</label><input id="muTitulo" placeholder="Ex.: Simulado Inédito 11"></div><div class="fgroup fgroup-sm"><label for="muDur">Duração (min)</label><input id="muDur" type="number" min="10" max="600" value="180"></div></div>
        <div class="tbl-wrap"><table class="tbl adm-tbl-sm"><thead><tr><th>Disciplina</th><th>Inéditas disponíveis</th><th>Quantidade</th></tr></thead><tbody>${discs.map(([id, nome]) => { const disp = r.por_assunto.filter((x) => x.disciplina_id === id).reduce((t, x) => t + x.ineditas, 0); return `<tr><td>${esc(nome)}</td><td>${disp}</td><td><input class="mu-q" data-d="${id}" type="number" min="0" max="${disp}" value="0" style="width:80px"></td></tr>`; }).join('')}</tbody></table></div>
        <div class="flex gap2 wrap mt1"><button type="button" class="btn-ghost" id="muSim">Simular (sem criar)</button><button type="button" class="btn-blue" id="muMontar">Montar simulado</button><span class="muted small" id="muMsg" role="status"></span></div></div>
      <div class="card tbl-wrap mb2"><div class="card-title">Simulados montados pelo sistema</div><table class="tbl adm-tbl-sm"><thead><tr><th>Título</th><th>Questões</th><th>Criado em</th><th>Publicado</th></tr></thead><tbody>${mont.simulados.map((x) => `<tr><td>${esc(x.titulo)}</td><td>${x.total}</td><td>${dtBR(x.criado_em)}</td><td>${x.publicado ? 'sim' : 'não'}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Nenhum simulado montado ainda. Os simulados em PDF continuam disponíveis na aba Simulados do aluno.</td></tr>'}</tbody></table></div>
      <div class="card tbl-wrap"><div class="card-title">Origens registradas</div><table class="tbl adm-tbl-sm"><thead><tr><th>Tipo</th><th>Origem</th><th>Itens</th></tr></thead><tbody>${r.por_origem.map((o) => `<tr><td>${ctxNome[o.contexto] || o.contexto}</td><td>${esc(o.ref)}</td><td>${o.itens}</td></tr>`).join('')}</tbody></table></div>`;
    const plano = () => $$('.mu-q').map((i) => ({ disciplina_id: i.dataset.d, qtd: +i.value || 0 })).filter((x) => x.qtd > 0);
    const rodar = async (salvar) => {
      const m = $('muMsg'); m.textContent = 'Verificando...';
      if (!$('muTitulo').value.trim()) { m.textContent = 'Informe o título.'; return; }
      if (!plano().length) { m.textContent = 'Informe a quantidade de questões por disciplina.'; return; }
      try { const x = await api('/admin/simulados/montar', { body: { curso_id: S.curso.id, titulo: $('muTitulo').value, duracao_min: +$('muDur').value || null, plano: plano(), salvar } });
        if (!x.ok) m.textContent = x.mensagem + ' Faltam: ' + x.faltam.map((f) => `${f.item} (precisa ${f.necessario}, há ${f.disponivel})`).join('; ');
        else { m.textContent = salvar ? `Simulado criado com ${x.total} questões inéditas (não publicado).` : `Há questões inéditas suficientes (${x.total}).`; if (salvar) renderAdmUso(); } } catch (e) { m.textContent = e.message; }
    };
    $('muSim').addEventListener('click', () => rodar(false)); $('muMontar').addEventListener('click', () => rodar(true));
  } catch (e) { box.innerHTML = emp(e.message); }
}
async function renderAdmApostilas() {
  const box = $('admApostilas'); box.innerHTML = ld();
  try {
    const r = await api('/admin/apostilas?' + cq());
    const nome = { pendente: 'Pendente', em_producao: 'Em produção', em_revisao: 'Em revisão', aprovado: 'Aprovado', publicado: 'Publicado', necessita_correcao: 'Necessita correção' };
    box.innerHTML = `<div class="card mb2"><div class="card-title">Apostilas em PDF — ${esc(S.curso.nome)}</div><div class="flex gap2 wrap">${Object.keys(nome).map((k) => `<span class="apostila-st ${k}">${nome[k]}: ${r.por_status[k] || 0}</span>`).join('')}<span class="muted small">Total de assuntos: ${r.total}</span></div></div>
      <div class="card tbl-wrap"><table class="tbl adm-tbl-sm"><thead><tr><th>Disciplina</th><th>Assunto</th><th>Status</th><th>Versão</th><th>Páginas</th><th>KB</th><th>Arquivo</th></tr></thead><tbody>${r.apostilas.map((a) => `<tr><td>${esc(a.disciplina)}</td><td>${esc(a.assunto)}</td><td><span class="apostila-st ${a.status}">${nome[a.status] || a.status}</span></td><td>${esc(a.versao || '—')}</td><td>${a.paginas ?? '—'}</td><td>${a.bytes ? Math.round(a.bytes / 1024) : '—'}</td><td>${a.arquivo && a.status === 'publicado' ? `<a href="${esc(a.arquivo)}" target="_blank" rel="noopener">abrir</a>` : '—'}</td></tr>`).join('')}</tbody></table></div>`;
  } catch (e) { box.innerHTML = emp(e.message); }
}

async function renderAdmUsuarios() {
  $('admUCurso').innerHTML = S.cursos.map((c) => `<option value="${esc(c.id)}">${esc(c.nome)}</option>`).join('');
  const box = $('admUsuarios'); box.innerHTML = ld();
  try {
    const us = (await api('/admin/usuarios')).usuarios;
    const nomeC = (id) => (S.cursos.find((c) => c.id === id) || {}).nome || '—';
    box.innerHTML = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>E-mail</th><th>Nome</th><th>Curso</th><th>XP</th><th>Último acesso</th></tr></thead><tbody>${us.map((u) => `<tr><td>${esc(u.email)}${u.admin ? ' <span class="badge bgold">admin</span>' : ''}</td><td>${esc(u.nome || '—')}</td><td>${esc(nomeC(u.curso_id))}</td><td>${u.xp}</td><td>${u.ultimo_login ? new Date(u.ultimo_login).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—'}</td></tr>`).join('')}</tbody></table></div>`;
  } catch (e) { box.innerHTML = emp(e.message); }
}
$('btnAdmUCriar').addEventListener('click', async () => {
  try { await api('/admin/usuarios/criar', { body: { nome: $('admUNome').value, email: $('admUEmail').value, password: $('admUSenha').value, curso_id: $('admUCurso').value } }); $('admUMsg').textContent = 'Usuário criado.'; ['admUNome', 'admUEmail', 'admUSenha'].forEach((i) => { $(i).value = ''; }); renderAdmUsuarios(); } catch (e) { $('admUMsg').textContent = e.message; }
});

/* ---------------- PARTIDA ---------------- */
window.showView = showView; window.estudarNoCronometro = estudarNoCronometro;
if (location.hash.includes('type=recovery') && location.hash.includes('access_token')) {
  $('loginPanel').classList.add('hidden'); $('resetPanel').classList.remove('hidden');
} else {
  api('/session').then(() => iniciar()).catch(() => { lsSet('cx-sess', '0'); document.documentElement.classList.remove('cx-sess'); });
}
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));

/* ---------------- LEITOR DE APOSTILAS NA TELA ----------------
   A apostila é desenhada dentro do site com o mesmo padrão editorial do PDF (editorial.js):
   sumário clicável, caixas Bizu/Atenção/Pegadinha, tabelas e questões interativas. */
const LEITOR = { url: null };
function leitorCss() {
  if (document.getElementById('bxCss') || !window.BizuEditorial) return;
  const st = document.createElement('style'); st.id = 'bxCss'; st.textContent = window.BizuEditorial.css; document.head.appendChild(st);
  const f = document.createElement('link'); f.rel = 'stylesheet'; f.href = window.BizuEditorial.fontesCss; document.head.appendChild(f);
}
function leitorLinks(raiz) {
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT); const nos = [];
  while (w.nextNode()) if (/https?:\/\//.test(w.currentNode.nodeValue) && !w.currentNode.parentElement.closest('a')) nos.push(w.currentNode);
  nos.forEach((t) => {
    const frag = document.createDocumentFragment(); let ult = 0; const re = /https?:\/\/[^\s<>"')]+/g; let m;
    while ((m = re.exec(t.nodeValue))) {
      frag.appendChild(document.createTextNode(t.nodeValue.slice(ult, m.index)));
      const a = document.createElement('a'); a.href = m[0].replace(/[.,;]$/, ''); a.textContent = /youtu/.test(m[0]) ? 'Assistir vídeo' : m[0]; a.target = '_blank'; a.rel = 'noopener'; frag.appendChild(a);
      ult = m.index + m[0].length;
    }
    frag.appendChild(document.createTextNode(t.nodeValue.slice(ult))); t.replaceWith(frag);
  });
}
const leitorChave = (u) => 'cx-leitor:' + u;
function leitorSalvar() { try { const c = $('leitorCorpo'); if (LEITOR.url && c) localStorage.setItem(leitorChave(LEITOR.url), String(c.scrollTop)); } catch (e) {} }
async function abrirLeitor(url, titulo, assunto) {
  leitorCss();
  let ov = $('leitor');
  if (!ov) {
    ov = document.createElement('div'); ov.id = 'leitor'; ov.className = 'leitor'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = `<div class="leitor-barra"><button type="button" class="btn-ghost btn-sm" id="leitorFechar" aria-label="Fechar leitor">← Voltar</button>
      <div class="leitor-tit" id="leitorTit"></div>
      <div class="leitor-acoes"><button type="button" class="btn-ghost btn-sm" data-lfonte="-1" aria-label="Diminuir letra">A−</button><button type="button" class="btn-ghost btn-sm" data-lfonte="1" aria-label="Aumentar letra">A+</button>
      <button type="button" class="btn-ghost btn-sm" id="leitorSum">Sumário</button><button type="button" class="btn-ghost btn-sm" id="leitorVid">Vídeos</button><button type="button" class="btn-blue btn-sm" id="leitorPdf">Baixar PDF</button></div></div>
      <div class="leitor-prog"><span id="leitorProg"></span></div><div class="leitor-corpo" id="leitorCorpo"><div class="leitor-pag" id="leitorPag"></div></div>`;
    document.body.appendChild(ov);
    $('leitorFechar').addEventListener('click', fecharLeitor);
    $('leitorSum').addEventListener('click', () => { const s = $('leitorPag').querySelector('.bx-sumario'); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    $('leitorVid').addEventListener('click', () => { const v = $('leitorPag').querySelector('.ap-videos'); if (v) v.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    $('leitorPdf').addEventListener('click', () => { if (LEITOR.assunto) pdfAoVivo(LEITOR.assunto, true); else if (LEITOR.url) window.open(LEITOR.url, '_blank', 'noopener'); });
    ov.querySelectorAll('[data-lfonte]').forEach((b) => b.addEventListener('click', () => {
      let t = 0; try { t = Number(localStorage.getItem('cx-leitor-fonte')) || 0; } catch (e) {}
      t = Math.max(-2, Math.min(4, t + Number(b.dataset.lfonte))); try { localStorage.setItem('cx-leitor-fonte', String(t)); } catch (e) {}
      $('leitorPag').style.fontSize = (100 + t * 8) + '%';
    }));
    let pend = null;
    $('leitorCorpo').addEventListener('scroll', () => {
      const c = $('leitorCorpo'); const p = c.scrollHeight > c.clientHeight ? c.scrollTop / (c.scrollHeight - c.clientHeight) : 0;
      $('leitorProg').style.width = Math.round(p * 100) + '%';
      clearTimeout(pend); pend = setTimeout(leitorSalvar, 400);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('leitor') && !$('leitor').classList.contains('hidden')) fecharLeitor(); });
  }
  LEITOR.url = url; LEITOR.assunto = assunto || null;
  $('leitorVid').classList.toggle('hidden', !LEITOR.assunto);
  ov.classList.remove('hidden'); document.body.classList.add('leitor-aberto');
  $('leitorTit').textContent = titulo || 'Apostila';
  const pag = $('leitorPag'); pag.innerHTML = '<p class="muted" style="padding:24px">Carregando a apostila...</p>';
  let t = 0; try { t = Number(localStorage.getItem('cx-leitor-fonte')) || 0; } catch (e) {} pag.style.fontSize = (100 + t * 8) + '%';
  try {
    if (!window.BizuEditorial) throw new Error('leitor indisponível');
    const r = await fetch(url.replace(/^\/apostilas\//, '/apostilas/web/').replace(/\.pdf$/, '.json'));
    if (!r.ok) throw new Error('não encontrada');
    const d = await r.json();
    if (LEITOR.url !== url) return;
    const trilha = d.curso === 'gcm-geral' ? 'GCM · Guarda Civil Municipal' : 'PM-SP · Soldado PM 2ª Classe';
    // Os vídeos saem do texto fixo e entram ao vivo, com player no próprio site (como no Bizu Delta X).
    const md = LEITOR.assunto ? semSecaoVideos(d.md) : d.md;
    pag.innerHTML = window.BizuEditorial.html(md, { trilha, materia: d.materia, prefixo: 'bx-' });
    window.BizuEditorial.ativar(pag); leitorLinks(pag);
    if (LEITOR.assunto) { const av = document.createElement('div'); av.className = 'ap-videos leitor-videos'; av.dataset.apvid = LEITOR.assunto; pag.appendChild(av); videosDaApostila(av, true); }
    let pos = 0; try { pos = Number(localStorage.getItem(leitorChave(url))) || 0; } catch (e) {}
    $('leitorCorpo').scrollTop = pos;
  } catch (e) {
    pag.innerHTML = `<div style="padding:24px"><p>Não foi possível mostrar a apostila no site agora.</p><p><a class="btn-blue btn-sm" href="${esc(url)}" target="_blank" rel="noopener">Abrir o PDF</a></p></div>`;
  }
}
function fecharLeitor() { leitorSalvar(); const ov = $('leitor'); if (ov) ov.classList.add('hidden'); document.body.classList.remove('leitor-aberto'); LEITOR.url = null; }
document.addEventListener('click', (e) => { const b = e.target.closest('[data-ler]'); if (b) { e.preventDefault(); abrirLeitor(b.dataset.ler, b.dataset.lerTit || '', b.dataset.lerAss || ''); } });

/* ---------------- PDF DA APOSTILA GERADO NA HORA (como no Bizu Delta X) ----------------
   /apostila-pdf (função cx-apostila-pdf): apostila + parte complementar montada do banco na hora —
   mapa mental, lei seca, jurisprudência, TODAS as questões publicadas, revisão rápida e TODOS os vídeos
   publicados do assunto (cartões clicáveis no PDF). Assunto grande vem em duas partes. */
function semSecaoVideos(md) {
  const ls = String(md || '').split('\n'); const out = []; let pula = false;
  for (const l of ls) {
    if (/^##\s+Vídeos complementares/i.test(l.trim())) { pula = true; continue; }
    if (pula && /^#{1,2}\s+/.test(l.trim())) pula = false;
    if (!pula) out.push(l);
  }
  return out.join('\n');
}
async function pdfAoVivo(assunto, baixar, parte) {
  const url = '/apostila-pdf?assunto_id=' + encodeURIComponent(assunto) + (parte ? '&parte=' + parte : '');
  // a aba é aberta já no clique (o navegador bloqueia janela aberta depois de esperar a resposta)
  const aba = baixar ? null : window.open('', '_blank');
  if (aba) aba.document.write('<p style="font:16px system-ui;padding:24px">Gerando o PDF com o material atualizado do assunto...</p>');
  const aviso = document.createElement('div'); aviso.className = 'pdf-gerando'; aviso.setAttribute('role', 'status'); aviso.textContent = 'Gerando o PDF com as questões e os vídeos atualizados...'; document.body.appendChild(aviso);
  try {
    const r = await fetch(url, { credentials: 'same-origin' });
    if (r.status === 409) {
      const d = await r.json().catch(() => ({})); if (aba) aba.close();
      const v = await dialogo({ titulo: 'PDF em duas partes', texto: (d.message || 'Este assunto é grande demais para um PDF só.') + ' Escolha a parte:', opcoes: [{ v: 'apostila', t: 'Parte 1 — Apostila', sub: 'Teoria, quadros e questões comentadas' }, { v: 'complemento', t: 'Parte 2 — Estudo completo', sub: 'Mapa mental, lei seca, jurisprudência, todas as questões, revisão e vídeos' }] });
      if (v) pdfAoVivo(assunto, baixar, v);
      return;
    }
    if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.message || 'Não foi possível gerar o PDF agora (erro ' + r.status + ').'); }
    const blob = await r.blob();
    const nome = ((r.headers.get('content-disposition') || '').match(/filename="([^"]+)"/) || [])[1] || 'Bizu_apostila.pdf';
    const link = URL.createObjectURL(blob);
    if (aba) aba.location.href = link;
    else { const a = document.createElement('a'); a.href = link; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); }
    setTimeout(() => URL.revokeObjectURL(link), 120000);
  } catch (e) { if (aba) aba.close(); avisar(e.message); }
  finally { aviso.remove(); }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pdf-abrir],[data-pdf-baixar]'); if (!b) return;
  e.preventDefault(); pdfAoVivo(b.dataset.pdfAbrir || b.dataset.pdfBaixar, !!b.dataset.pdfBaixar);
});
/* Vídeos do assunto junto da apostila: lista com "Assistir aqui" (player no site) e "Abrir no YouTube". */
const POL_VID = /pol[ií]cia|policia|\bpm\s*[-/]?\s*[a-z]{2}\b|soldado|guarda (civil )?municipal|\bgcm\b|\bgm\b/i;
async function videosDaApostila(box, aberto) {
  box.innerHTML = '';
  let vs = [];
  try { vs = ((await api('/videos?assunto_id=' + encodeURIComponent(box.dataset.apvid))).videos || []).filter((v) => /^[A-Za-z0-9_-]{11}$/.test(v.video_id || '')); } catch (e) { return; }
  if (!vs.length) { box.innerHTML = '<p class="muted small">Este assunto ainda não tem vídeo verificado.</p>'; return; }
  // o vídeo voltado a concursos de PM/GCM vem primeiro; os demais na ordem da curadoria
  vs = vs.map((v, i) => ({ v, i, p: POL_VID.test(v.titulo || '') ? 0 : 1 })).sort((a, b) => a.p - b.p || a.i - b.i).map((x) => x.v);
  const rot = (ab) => (ab ? 'Fechar vídeos' : 'Assistir vídeo deste assunto') + ' (' + vs.length + ')';
  box.innerHTML = `${aberto ? '<h2 class="ap-vid-h">Vídeos do assunto</h2>' : ''}<button type="button" class="btn-ghost btn-sm ap-vid-abrir" aria-expanded="false">${rot(false)}</button><div class="ap-vid-lista hidden"></div>`;
  const bt = box.querySelector('.ap-vid-abrir'), lista = box.querySelector('.ap-vid-lista');
  const montar = () => {
    lista.innerHTML = '<p class="muted small">Fonte: <b>YouTube</b>. Vídeos públicos de canais de terceiros, escolhidos pela curadoria do Bizu para este assunto (os direitos são dos autores).</p>';
    vs.forEach((v, n) => {
      const it = document.createElement('div'); it.className = 'ap-vid';
      it.innerHTML = `<div class="ap-vid-tit">${n === 0 && POL_VID.test(v.titulo || '') ? '<span class="badge ap-vid-pol">foco em PM/GCM</span> ' : ''}${esc(v.titulo || 'Vídeo')}</div><div class="muted small">${v.origem === 'proprio' ? 'Aula do Bizu do Concurseiro X' : 'Fonte: YouTube' + (v.canal ? ' · canal ' + esc(v.canal) : '')}</div><div class="ap-vid-player"></div><div class="ap-vid-acoes"><button type="button" class="btn-blue btn-sm ap-vid-play">▶ Assistir aqui</button><a class="btn-ghost btn-sm" target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/watch?v=${encodeURIComponent(v.video_id)}">Abrir no YouTube ↗</a></div>`;
      it.querySelector('.ap-vid-play').addEventListener('click', (ev) => {
        it.querySelector('.ap-vid-player').innerHTML = `<div class="vid-wrap"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(v.video_id)}?autoplay=1&rel=0" title="${esc(v.titulo || 'Vídeo')}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>`;
        ev.currentTarget.remove();
      });
      lista.appendChild(it);
    });
  };
  bt.addEventListener('click', () => {
    const fechado = lista.classList.toggle('hidden');
    bt.setAttribute('aria-expanded', String(!fechado)); bt.textContent = rot(!fechado);
    if (!fechado && !lista.dataset.ok) { lista.dataset.ok = '1'; montar(); }
  });
  if (aberto) bt.click();
}
