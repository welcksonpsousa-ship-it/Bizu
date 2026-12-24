/* ==========================================================================
   Bizu do Concurseiro X — configuração pública do site (sem segredos).
   Tudo que é texto "de negócio" (contato, planos, preços) vive aqui, num só
   lugar, para a landing, os termos e a área do aluno lerem a mesma fonte.
   Preços: definidos pelo dono em 07/12/2026, mas REMOVIDOS da exibição
   em 07/12/2026 — as vendas só abrem em janeiro de 2027. Os valores
   ficam guardados com o Mimo e voltam para cá quando as vendas abrirem.
   O botão do plano leva à lista de espera; o pagamento via Pix ainda
   depende da integração com um provedor de pagamento (a definir).
   ========================================================================== */
window.BIZU_CONFIG = {
  // E-mail público de contato (também usado nos Termos).
  contatoEmail: 'suporte@bizudoconcurseirox.com.br',
  // E-mails oficiais setoriais (24/12/2026): contato geral, suporte ao aluno,
  // financeiro (cobrança/reembolso) e privacidade (LGPD/encarregado).
  // nao-responda@ é só remetente transacional; postmaster@/abuse@ são técnicos.
  emails: {
    contato: 'contato@bizudoconcurseirox.com.br',
    suporte: 'suporte@bizudoconcurseirox.com.br',
    financeiro: 'financeiro@bizudoconcurseirox.com.br',
    privacidade: 'privacidade@bizudoconcurseirox.com.br',
  },
  // Responsável legal: PENDENTE — preencher com nome/razão social e CNPJ
  // antes de abrir as vendas. Enquanto estiver como 'A DEFINIR', os Termos
  // exibem o aviso de que os dados serão publicados antes das vendas.
  responsavel: { nome: 'A DEFINIR', documento: 'CNPJ A DEFINIR' },

  // Planos: sem preço exibido até as vendas abrirem (janeiro de 2027).
  // Quando abrir, voltam `preco` (mensalidade em centavos), `periodo`,
  // `precoPix` (à vista no Pix em centavos) e `periodoPix`.
  planos: [
    { id: 'anual', nome: 'Plano Anual — Estreia', descricao: 'Acesso completo por 12 meses: questões comentadas, apostilas, simulados, flashcards, cronograma, lei seca e redação.', destaque: true },
    { id: 'pos-edital', nome: 'Plano Pós-Edital', descricao: 'Para a reta final depois que o edital sai: 4 meses de acesso completo, com foco no que cai na prova.' },
  ],

  // Passe de 24 h (degustação paga): ESTRUTURA PRONTA E DESLIGADA. Só liga depois de o dono definir o
  // provedor Pix, o preço e o CNPJ dos Termos. Enquanto `ativo` for false, nada é cobrado nem exibido.
  passe24h: { ativo: false, horas: 24, preco: null },

  // Editais que o curso GCM Geral consolida (fonte: auditoria do site).
  gcmEditais: [
    { municipio: 'São Paulo (capital)', banca: 'VUNESP', questoes: 60, redacao: true, edital: '20/01/2026' },
    { municipio: 'Guarulhos', banca: 'IBAM', questoes: 40, redacao: false, edital: '2026' },
    { municipio: 'Diadema', banca: 'Instituto Mais', questoes: 50, redacao: true, edital: '2025' },
  ],
};
