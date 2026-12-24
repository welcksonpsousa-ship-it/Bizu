/* Página do pré-lançamento. Preço, datas e regras vêm do servidor (/public/venda/oferta),
   a mesma fonte que o checkout usa — a página nunca mostra um valor que o servidor não cobraria. */
(function () {
  const API = '/api';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const reais = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
  const dataBR = (iso) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const horaBR = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
  // Relógio simulado (só o servidor de teste aceita): /venda.html?agora=2026-12-31T23:59:50-03:00
  const agoraParam = new URLSearchParams(location.search).get('agora');
  const qs = agoraParam ? '?agora=' + encodeURIComponent(agoraParam) : '';
  async function api(path, opts) {
    const o = Object.assign({ credentials: 'same-origin', headers: {} }, opts || {});
    if (o.body && typeof o.body !== 'string') { o.body = JSON.stringify(o.body); o.headers['Content-Type'] = 'application/json'; o.method = o.method || 'POST'; }
    const r = await fetch(API + path, o); const d = await r.json().catch(() => ({}));
    if (r.status >= 400 || d.error) { const e = new Error(d.message || 'Erro ' + r.status); e.status = r.status; throw e; }
    return d;
  }
  const show = (id, on) => $(id).classList.toggle('hidden', !on);
  let OF = null, desvio = 0, timer = null;

  api('/session').then(() => { $('pubEntrar').textContent = 'Área do aluno'; }).catch(() => {});
  api('/public/stats').then((s) => {
    $('vdNumeros').textContent = `${Number(s.questoes).toLocaleString('pt-BR')} questões publicadas, ${s.simulados} simulados e provas, ${s.apostilas} apostilas`;
  }).catch(() => {});

  function carregar() {
    // com relógio simulado, a nova consulta leva a hora simulada já avançada (no relógio real não muda nada)
    const q = agoraParam && OF ? '?agora=' + encodeURIComponent(new Date(agora()).toISOString()) : qs;
    api('/public/venda/oferta' + q).then((of) => {
      OF = of; desvio = Date.parse(of.agora) - Date.now();
      show('vdCarregando', false); show('vdTeste', !!of.teste);
      if (of.fase === 'antes') { show('vdAntes', true); show('vdOferta', false); return; }
      show('vdAntes', false); show('vdOferta', true); desenhar();
    }).catch((e) => { $('vdCarregando').textContent = 'Não foi possível carregar a oferta agora. ' + e.message; });
  }
  const agora = () => Date.now() + desvio;

  function desenhar() {
    const of = OF, p = of.plano, pre = of.fase === 'prelancamento';
    const mensal = reais(of.depois.mensalCentavos);
    const ini = of.acesso_inicio ? dataBR(of.acesso_inicio) : null;
    $('vdSelo').textContent = pre ? `PRÉ-LANÇAMENTO · até ${dataBR(of.termina_em)}, às 23h59` : 'O pré-lançamento terminou';
    $('vdPreco').innerHTML = pre
      ? `<div class="vd-parc">12× de <strong>${reais(p.parcelaCentavos)}</strong></div>
         <div class="muted">no cartão, sem juros · total ${reais(p.totalCentavos)} · ou ${reais(p.pixCentavos)} à vista no Pix</div>
         <div class="vd-ancora">Depois do pré-lançamento sobe para <strong>${mensal}/mês</strong>, a partir de ${dataBR(of.depois.aPartirDe + 'T12:00:00Z')}.</div>`
      : `<div class="vd-parc"><strong>${mensal}</strong>/mês</div><div class="muted">valor a partir de ${dataBR(of.depois.aPartirDe + 'T12:00:00Z')}</div>`;
    $('vdInicio').textContent = pre ? (ini ? `Acesso a partir de ${ini}.` : 'Acesso liberado na confirmação do pagamento.') : '';
    $('vdCta').textContent = pre ? 'Garantir minha vaga' : 'Entrar na lista de espera';
    $('vdCta').href = pre ? '#comprar' : '/#espera';

    const f = of.fornecedor, falta = '<em class="vd-falta">a preencher antes da abertura</em>';
    $('vdDl').innerHTML = [
      ['Fornecedor', f.nome ? esc(f.nome) : falta],
      ['CPF/CNPJ', f.documento ? esc(f.documento) : falta],
      ['Endereço', f.endereco ? esc(f.endereco) : falta],
      ['E-mail', `<a href="mailto:${of.emails.suporte}">${of.emails.suporte}</a> (suporte) · <a href="mailto:${of.emails.financeiro}">${of.emails.financeiro}</a> (financeiro)`],
      ['Serviço', 'Plataforma on-line de preparação para os concursos de Soldado PM SP e Guarda Civil Municipal de SP: questões, simulados, apostilas, aulas, cronograma e radar de editais. Sem garantia de aprovação.'],
      ['Preço', pre ? `Total ${reais(p.totalCentavos)}: no cartão, 12 parcelas de ${reais(p.parcelaCentavos)} sem juros; no Pix, ${reais(p.pixCentavos)} à vista.` : `${mensal}/mês`],
      ['Acesso', pre ? `${ini ? 'Liberado em ' + ini : 'Liberado na confirmação do pagamento'}, válido até ${dataBR(of.acesso_fim)}, com o e-mail e a senha do cadastro.` : '—'],
      ['Arrependimento', `Até ${dataBR(of.arrependimento_ate)}, por <a href="mailto:${of.emails.financeiro}">${of.emails.financeiro}</a> ou em Minha conta → Desistir da compra.`],
    ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
    $('vdGarantia').innerHTML = `Direito de arrependimento (art. 49 do CDC): você pode desistir em até 7 dias corridos da liberação do acesso, ou seja, até ${dataBR(of.arrependimento_ate)}, sem justificar. Envie e-mail para <a href="mailto:${of.emails.financeiro}">${of.emails.financeiro}</a> ou cancele na área do aluno. Devolvemos integralmente os valores pagos, sem multa e sem desconto de taxas: no cartão, estorno total via administradora; no Pix, devolução pelo mesmo meio.`;
    $('faqAcesso').textContent = ini ? `Seu acesso libera em ${ini}, com o e-mail e a senha que você criar na compra, e vale até ${dataBR(of.acesso_fim)}. Até lá, você já consegue entrar e ver o seu pedido em Minha conta.` : 'Assim que o pagamento é confirmado.';
    $('faqPagar').textContent = pre ? `No Pix, ${reais(p.pixCentavos)} à vista (QR Code ou copia e cola). No cartão de crédito, em até 12× de ${reais(p.parcelaCentavos)} sem juros (total ${reais(p.totalCentavos)}). Na fatura do cartão a compra aparece com um nome que identifica o Bizu do Concurseiro.` : 'As formas de pagamento das novas condições serão informadas aqui.';
    $('faqDesistir').textContent = `Você pode desistir até ${dataBR(of.arrependimento_ate)} (7 dias corridos da liberação do acesso) sem justificar, em Minha conta → Desistir da compra ou pelo e-mail ${of.emails.financeiro}. Devolvemos o valor integral.`;
    $('vdMPix').textContent = `Pix — ${reais(p.pixCentavos)} à vista`;
    $('vdMCartao').textContent = `Cartão — 12× de ${reais(p.parcelaCentavos)} sem juros (total ${reais(p.totalCentavos)})`;
    sumario();

    const aberto = pre && of.checkout_aberto;
    show('vdForm', aberto); show('vdFechado', !aberto);
    if (!aberto) $('vdFechado').innerHTML = pre
      ? 'As compras abrem em instantes. Enquanto isso, <a href="/#espera">entre na lista de espera</a> e avisamos você.'
      : `O pré-lançamento terminou em ${dataBR(of.termina_em)}, às 23h59. O plano agora é ${mensal}/mês. <a href="/#espera">Entre na lista de espera</a> para ser avisado da abertura.`;
    contagem();
  }

  function sumario() {
    if (!OF) return;
    const p = OF.plano, met = (document.querySelector('input[name="metodo"]:checked') || {}).value || 'pix';
    const ini = OF.acesso_inicio ? dataBR(OF.acesso_inicio) : 'a confirmação do pagamento';
    $('vdSumario').innerHTML = `<strong>Resumo do contrato</strong><ul>
      <li>Plano anual PM SP Soldado + GCM SP — ${met === 'pix' ? `${reais(p.pixCentavos)} à vista no Pix` : `12× de ${reais(p.parcelaCentavos)} no cartão, sem juros (total ${reais(p.totalCentavos)})`}.</li>
      <li>Acesso a partir de ${ini}, válido até ${dataBR(OF.acesso_fim)}. Uso pessoal: a conta não pode ser compartilhada.</li>
      <li>Arrependimento até ${dataBR(OF.arrependimento_ate)} com devolução integral (${OF.emails.financeiro}).</li>
      <li>Sem garantia de aprovação. Suporte: ${OF.emails.suporte}.</li></ul>`;
  }
  document.querySelectorAll('input[name="metodo"]').forEach((r) => r.addEventListener('change', sumario));

  // Contagem regressiva até 31/12/2026 23h59 (horário de Brasília). Ao zerar, a página busca a oferta de novo
  // e o servidor já devolve o preço novo (a virada vale também no checkout, que recusa o preço antigo).
  function contagem() {
    clearInterval(timer);
    const el = $('vdContagem');
    if (OF.fase !== 'prelancamento') { el.innerHTML = ''; el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const fim = Date.parse(OF.termina_em) + 1000;
    const tick = () => {
      const s = Math.max(0, Math.floor((fim - agora()) / 1000));
      if (s <= 0) { clearInterval(timer); el.innerHTML = ''; setTimeout(carregar, 1200); return; }
      const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
      el.innerHTML = `<span class="muted small">Termina em</span> ${[[d, 'dias'], [h, 'h'], [m, 'min'], [x, 's']].map(([n, u]) => `<b>${String(n).padStart(2, '0')}</b><small>${u}</small>`).join(' ')}`;
    };
    tick(); timer = setInterval(tick, 1000);
  }

  const cpfMask = (v) => v.replace(/\D/g, '').slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  const telMask = (v) => { const d = v.replace(/\D/g, '').slice(0, 11); return d.length > 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length > 6 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d; };
  $('fCpf').addEventListener('input', (e) => { e.target.value = cpfMask(e.target.value); });
  $('fTel').addEventListener('input', (e) => { e.target.value = telMask(e.target.value); });

  $('vdForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const m = $('fMsg'); m.textContent = '';
    if ($('fSenha').value !== $('fSenha2').value) { m.textContent = 'As senhas não conferem.'; return; }
    if (!$('fAceite').checked) { m.textContent = 'Para comprar, aceite os Termos de uso e a Política de privacidade.'; return; }
    const b = $('fBotao'); b.disabled = true; b.textContent = 'Criando o pedido…';
    try {
      const r = await api('/public/venda/checkout' + qs, { body: {
        nome: $('fNome').value, email: $('fEmail').value, cpf: $('fCpf').value, telefone: $('fTel').value,
        senha: $('fSenha').value, metodo: (document.querySelector('input[name="metodo"]:checked') || {}).value, aceite: true } });
      resultado(r);
    } catch (er) { m.textContent = er.message; b.disabled = false; b.textContent = 'Ir para o pagamento'; }
  });

  function resultado(r) {
    show('vdForm', false); show('vdResultado', true);
    const box = $('vdResultado');
    if (r.pix) {
      box.innerHTML = `<h3>Pague com Pix para concluir</h3>
        ${r.pix.qr_base64 ? `<img class="vd-qr" alt="QR Code do Pix" src="data:image/png;base64,${r.pix.qr_base64}">` : ''}
        <label class="small">Pix copia e cola<textarea id="vdPixCc" readonly rows="3">${esc(r.pix.copia_cola)}</textarea></label>
        <button class="btn" type="button" id="vdCopiar">Copiar código</button>
        <p class="muted small">Valor: ${reais(r.valor_centavos)}${r.pix.expira_em ? ` · pague até ${dataBR(r.pix.expira_em)}, ${horaBR(r.pix.expira_em)}` : ''}.</p>
        <p class="vd-status" id="vdStatus">Aguardando a confirmação do pagamento…</p>`;
      $('vdCopiar').addEventListener('click', () => { const t = $('vdPixCc'); t.select(); navigator.clipboard?.writeText(t.value); $('vdCopiar').textContent = 'Copiado!'; });
    } else if (r.pagar_em) {
      box.innerHTML = `<h3>Quase lá!</h3><p>Abrimos a página segura de pagamento. Se ela não abriu, <a href="${esc(r.pagar_em)}" target="_blank" rel="noopener">clique aqui para pagar</a>.</p><p class="vd-status" id="vdStatus">Aguardando a confirmação do pagamento…</p>`;
      window.open(r.pagar_em, '_blank', 'noopener');
    } else {
      box.innerHTML = `<h3>Pedido criado</h3><p class="vd-status" id="vdStatus">Aguardando a confirmação do pagamento…</p>`;
    }
    acompanhar(r.pedido);
  }
  // O acesso só é liberado pela confirmação do gateway (webhook) — a página apenas acompanha.
  function acompanhar(id) {
    let n = 0;
    const t = setInterval(async () => {
      if (++n > 360) { clearInterval(t); return; }
      try {
        const d = await api('/venda/minhas-compras');
        const p = (d.compras || []).find((c) => c.id === id); if (!p) return;
        const st = $('vdStatus'); if (!st) { clearInterval(t); return; }
        if (p.status === 'pago') {
          clearInterval(t);
          st.innerHTML = `<strong>Pagamento confirmado!</strong> ${p.acesso_inicio && Date.parse(p.acesso_inicio) > agora() ? `Seu acesso libera em ${dataBR(p.acesso_inicio)}.` : 'Seu acesso está liberado.'} Enviamos a confirmação para o seu e-mail. <a href="/">Ir para a área do aluno</a>`;
          st.classList.add('ok');
        } else if (['recusado', 'expirado'].includes(p.status)) {
          clearInterval(t); st.textContent = 'O pagamento não foi aprovado. Nada foi liberado nem cobrado. Você pode tentar de novo recarregando a página.'; st.classList.add('erro');
        }
      } catch (e) { /* segue tentando */ }
    }, 5000);
  }

  carregar();
})();
