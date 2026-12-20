// Triagem de cada imóvel: natureza da venda, semáforo de risco, custos estimados e próximos passos.
// É uma TRIAGEM feita por regras sobre o texto do anúncio e do edital. Não é parecer jurídico:
// cada ponto mostra o trecho onde foi encontrado, para a pessoa conferir.
// Usado pelo app (navegador) e pela varredura (Node 22).
import { normalizar, moeda } from './util.js';

export const NATUREZAS = {
  judicial: {
    nome: 'Judicial',
    curto: 'Venda dentro de um processo na Justiça (penhora, execução, falência).',
    explica: 'O juiz manda vender o imóvel para pagar uma dívida do dono. As regras estão no Código de Processo Civil (arts. 879 a 903). O processo tem número público: dá para ler o andamento, ver se há recursos e quem é o devedor.'
  },
  extrajudicial: {
    nome: 'Extrajudicial',
    curto: 'Leilão do banco, sem processo, por falta de pagamento do financiamento.',
    explica: 'O comprador do financiamento parou de pagar e o banco retomou o imóvel pela alienação fiduciária (Lei 9.514/97). O leilão acontece fora da Justiça. O antigo dono às vezes contesta depois, por exemplo alegando que não foi avisado do leilão.'
  },
  dono: {
    nome: 'Venda pelo dono',
    curto: 'O banco ou o governo já é o dono e vende (venda direta, licitação ou leilão próprio).',
    explica: 'O imóvel já é do vendedor (banco ou União). Não há devedor no meio do caminho, o que costuma reduzir disputa. Ainda assim o imóvel pode estar ocupado ou com documentação a regularizar.'
  }
};

export const NIVEIS = {
  alto: { nome: 'Risco alto', cor: 'vermelho', peso: 30 },
  medio: { nome: 'Atenção', cor: 'amarelo', peso: 10 },
  info: { nome: 'Para saber', cor: 'cinza', peso: 0 },
  bom: { nome: 'Ponto a favor', cor: 'verde', peso: -5 }
};

const PARTE_COMPRADOR = '(adquirente|arrematante|comprador|licitante vencedor|proponente vencedor)';
const DIVIDA = '(debit|divid|despesa|cota|taxa|atrasad|em atraso|pagamento|encargo)\\w*';
const PARTE_VENDEDOR = '(uniao|vendedor|vendedora|caixa|banco|comitente|alienante|spu)';

// Cada regra: onde procurar (regex no texto normalizado, sem acento e em minúsculas),
// o que dizer e, quando houver, a base legal. "exceto" descarta a frase.
export const REGRAS = [
  { id: 'invadido', nivel: 'alto', re: /\binvadid[oa]|\binvasao\b|\besbulho/, titulo: 'Menção a invasão',
    explica: 'Imóvel invadido costuma exigir ação na Justiça para retomar, com tempo e custo incertos.' },
  { id: 'ocupado', nivel: 'alto', re: /\b(imovel|unidade|encontra se|esta|estar|consta como|situacao:?)\s+ocupad[oa]\b|\bocupad[oa] (por|pelo|pela|pelos|pelas)\b/,
    exceto: /desocupad|nao (se )?(encontra|esta) ocupad|livre de ocupa|ocupad[oa] pelo (proprio )?banco/, titulo: 'Imóvel ocupado',
    explica: 'Tirar quem mora lá fica por sua conta: pode ser um acordo ou uma ação de imissão na posse (despejo). Conte com meses e custo de advogado.' },
  { id: 'desocupado', nivel: 'bom', re: /\b(imovel|unidade|encontra se|esta)\s+desocupad[oa]|\blivre (e desembaracad[oa]|de pessoas|de ocupa)|\bimovel vago\b/, titulo: 'Anunciado como desocupado',
    explica: 'O anúncio diz que não há ocupantes. Confirme na visita: a situação pode mudar até a posse.' },
  { id: 'desocupacao-comprador', geral: true, nivel: 'medio',
    re: new RegExp(`desocupa\\w*.{0,200}${PARTE_COMPRADOR}|${PARTE_COMPRADOR}.{0,200}desocupa\\w*`),
    titulo: 'Se houver ocupante, a desocupação é por sua conta',
    explica: 'O edital põe a desocupação sob responsabilidade de quem compra. Antes do lance, descubra se alguém mora lá (visita, vizinhos, síndico).' },
  { id: 'condominio-vendedor', geral: true, nivel: 'bom',
    re: new RegExp(`(a cargo|por conta|responsabilidade) d[ao]s? ${PARTE_VENDEDOR}.{0,200}condomin|condomin.{0,200}(a cargo|por conta|responsabilidade) d[ao]s? ${PARTE_VENDEDOR}`),
    titulo: 'Dívidas antigas de condomínio ficam com o vendedor', explica: 'O edital diz que o vendedor paga o que venceu antes da venda. Mesmo assim, peça a declaração de débitos ao síndico.' },
  { id: 'condominio-comprador', geral: true, nivel: 'medio',
    re: new RegExp(`${DIVIDA}.{0,120}condomin.{0,200}${PARTE_COMPRADOR}|${PARTE_COMPRADOR}.{0,200}${DIVIDA}.{0,80}condomin|condomin\\w*.{0,40}(em atraso|atrasad|vencid).{0,200}${PARTE_COMPRADOR}`),
    exceto: new RegExp(`(a cargo|por conta|responsabilidade) d[ao]s? ${PARTE_VENDEDOR}`),
    titulo: 'Dívidas de condomínio podem ficar com você',
    explica: 'A dívida de condomínio acompanha o imóvel (obrigação "propter rem"): quem compra pode ter de pagar o atrasado. Peça a declaração de débitos ao síndico ou à administradora e some ao custo.' },
  { id: 'iptu-comprador', geral: true, nivel: 'medio',
    re: new RegExp(`(${DIVIDA}.{0,80}(iptu|tributos?|impostos?)|debitos? (fiscais|tributarios)|tributos? (municipais|incidentes)).{0,200}${PARTE_COMPRADOR}|${PARTE_COMPRADOR}.{0,200}(${DIVIDA}.{0,60}(iptu|tributos?)|debitos? (fiscais|tributarios)|tributos? municipais)`),
    exceto: new RegExp(`(a cargo|por conta|responsabilidade) d[ao]s? ${PARTE_VENDEDOR}|sub ?rog|transmissao|\\bitbi\\b`),
    titulo: 'IPTU atrasado pode ficar com você', explica: 'Consulte os débitos de IPTU no site da prefeitura com o número do imóvel (inscrição) e some ao custo.' },
  { id: 'iptu-vendedor', geral: true, nivel: 'bom',
    re: new RegExp(`(a cargo|por conta|responsabilidade) d[ao]s? ${PARTE_VENDEDOR}.{0,200}(iptu|impostos|tributos)|(iptu|impostos|tributos).{0,200}(a cargo|por conta|responsabilidade) d[ao]s? ${PARTE_VENDEDOR}`),
    exceto: /transmissao|\bitbi\b/, titulo: 'Impostos antigos ficam com o vendedor', explica: 'O edital diz que o vendedor paga os impostos anteriores à venda. Mesmo assim, tire a certidão de débitos na prefeitura.' },
  { id: 'tributos-subrogam', geral: true, nivel: 'bom', re: /sub ?rog\w*.{0,120}(preco|lance|arremata)/, titulo: 'Tributos antigos saem do valor do lance',
    explica: 'Em leilão judicial, os tributos anteriores são pagos com o dinheiro da arrematação (CTN, art. 130, parágrafo único). Confira se o edital não diz o contrário.' },
  { id: 'regularizacao', nivel: 'medio',
    re: /\bconstruc\w* (nao|sem) averbad|area (construida )?nao averbad|nao averbad|\btranscricao\b|sem matricula|divergencia de area|area (construida )?(nao|divergente)|\bhabite se\b|\bavcb\b|auto de vistoria do corpo de bombeiros/,
    titulo: 'Documentação a regularizar', explica: 'Há algo a acertar no cartório ou na prefeitura (construção não averbada, transcrição antiga, habite-se, AVCB). Isso custa e pode atrasar o registro ou um financiamento.' },
  { id: 'regularizacao-generica', geral: true, nivel: 'info', re: new RegExp(`regulariza\\w*.{0,200}${PARTE_COMPRADOR}|${PARTE_COMPRADOR}.{0,200}regulariza\\w*`),
    titulo: 'Regularização por sua conta (cláusula comum)', explica: 'O edital diz que acertos de documentação ficam com quem compra. Veja na matrícula e na prefeitura se há algo pendente.' },
  { id: 'acao-judicial', nivel: 'alto',
    re: /\bacao (judicial|anulatoria|revisional|de usucapiao|possessoria|reivindicatoria)|sub judice|\blitigio|\busucapiao|demanda judicial|embargos (a arrematacao|de terceiro)/,
    exceto: /\beventua\w*|caso (haja|exista|venha)|\bse houver\b/,
    titulo: 'Disputa na Justiça sobre o imóvel', explica: 'Há menção a processo que discute o imóvel ou o leilão. Uma decisão pode anular a venda ou atrasar a posse. Leia o processo antes do lance.' },
  { id: 'acao-generica', geral: true, nivel: 'medio',
    re: /\beventua\w*.{0,80}\b(acoes?|demandas?|processos?) (judicia\w*|em curso)|\b(acoes?|demandas?) judiciais.{0,80}\beventua/,
    titulo: 'O edital avisa sobre possíveis ações judiciais', explica: 'É cláusula comum, mas significa que o risco de processo fica com você. Pesquise o nome do antigo dono e o endereço no site do tribunal.' },
  { id: 'usufruto', nivel: 'alto', re: /\busufruto/, titulo: 'Usufruto registrado',
    explica: 'Outra pessoa tem o direito de usar o imóvel (às vezes pela vida toda). Você compra, mas pode não conseguir morar nem alugar enquanto o usufruto valer. Confira na matrícula se ele cai com a venda.' },
  { id: 'recurso-pendente', nivel: 'medio', re: /(processo|recurso|agravo|embargos?)\w* (pendente|aguardando) (de )?julgamento|pendente de julgamento/,
    titulo: 'Processo ou recurso ainda sem julgamento', explica: 'Uma decisão futura pode suspender ou anular o leilão. Leia o andamento do processo antes do lance.' },
  { id: 'meacao', nivel: 'info', re: /\bmeacao\b/, titulo: 'Meação do cônjuge', explica: 'Parte do valor vai para o cônjuge que não é devedor (CPC, art. 843). Não muda o que você paga, mas pode influir no preço mínimo.' },
  { id: 'onus', nivel: 'medio', re: /\b(penhoras?|arrolamentos?|indisponibilidades?)\b.{0,80}\b(outros?|demais|diversos) (processos?|feitos?|acoes)|\bhipoteca|\barresto\b|\bgravame|\bonus reais?|\bindisponibilidade (de bens|do imovel|averbad|registrad|decretad)|\bpenhora\b(?!.{0,60}(destes autos|deste processo|nestes autos))/,
    soNaturezas: ['dono', 'extrajudicial'],
    titulo: 'Penhora, hipoteca ou indisponibilidade citadas', explica: 'Confira na matrícula se esses registros são cancelados com a venda ou se continuam valendo contra você.' },
  { id: 'onus-outros', nivel: 'medio', re: /\b(penhoras?|arrolamentos?|indisponibilidades?)\b.{0,80}\b(outros?|demais|diversos) (processos?|feitos?|acoes)|\bhipoteca|\bindisponibilidade (de bens|do imovel|averbad|registrad|decretad)/,
    soNaturezas: ['judicial'], titulo: 'Penhoras de outros processos', explica: 'Além da penhora deste processo, há outras. Em geral elas passam a recair sobre o dinheiro do lance, mas confirme no edital e na matrícula se serão canceladas.' },
  { id: 'preferencia', geral: true, nivel: 'medio', re: /direito de prefer|preferencia (de|do|da|ao|para)\s+(ocupante|locatario|devedor|fiduciante|antigo|ex|inquilino|cessionario)/,
    titulo: 'Alguém pode ter preferência na compra', explica: 'O ocupante, o inquilino ou o antigo dono pode ter o direito de cobrir a sua proposta. No leilão de banco, a Lei 9.514/97 (art. 27) dá ao antigo devedor preferência para recomprar.' },
  { id: 'reforma', nivel: 'medio', re: /necessita (de )?reforma|precario|em ruinas|\bdanificad|\bsinistr|\bdeteriorad|inacabad|\bobra (parada|inacabada)/,
    titulo: 'Estado de conservação ruim citado', explica: 'Reserve dinheiro para obra. Uma visita (ou fotos recentes) ajuda a estimar o valor.' },
  { id: 'ambiental', nivel: 'medio', re: /preservacao permanente|\btombad|patrimonio historico|contaminad|passivo ambiental|area de risco/,
    titulo: 'Restrição ambiental ou de patrimônio', explica: 'Limita o que pode ser construído ou reformado e pode trazer custo de recuperação.' },
  { id: 'a-vista', geral: true, nivel: 'info', re: /(nao|sem) (aceita|admite|permite|sera aceito)\w*.{0,60}financiamento|somente a vista|pagamento (somente )?a vista|exclusivamente a vista/,
    titulo: 'Pagamento à vista', explica: 'Sem financiamento: o dinheiro precisa estar disponível no prazo do edital.' },
  { id: 'financiamento', geral: true, nivel: 'bom', re: /(aceita|admite|permite|possibilidade de)\w* (de )?(financiamento|uso do fgts|fgts)|financiamento habitacional|utilizacao do fgts/,
    exceto: /(nao|sem) (aceita|admite|permite)/, titulo: 'Aceita financiamento ou FGTS', explica: 'Confirme as condições com o vendedor: o imóvel precisa estar com a documentação em dia para o banco aprovar.' },
  { id: 'ad-corpus', geral: true, nivel: 'info', re: /\bad corpus\b/, titulo: 'Venda "ad corpus"',
    explica: 'As medidas são só referência: se a área for menor, não há desconto. Meça na visita.' },
  { id: 'locacao', nivel: 'info', re: /locacao simultanea|obrigatoriamente locado|venda com locacao/, titulo: 'Venda com locação',
    explica: 'O imóvel vem alugado (por exemplo, para o próprio banco). Bom para renda, não para morar.' },
  { id: 'rural', nivel: 'info', re: /imovel rural|\bccir\b|\bitr\b|georreferencia/, titulo: 'Imóvel rural',
    explica: 'Exige documentos próprios: CCIR, ITR, CAR e, em muitos casos, georreferenciamento.' },
  { id: 'transmissao-comprador', geral: true, nivel: 'info', re: new RegExp(`(itbi|imposto\\w* de transmissao|registros? cartorari|emolumentos).{0,200}${PARTE_COMPRADOR}|${PARTE_COMPRADOR}.{0,200}(itbi|imposto\\w* de transmissao)`),
    titulo: 'ITBI e registro por sua conta', explica: 'É o normal em qualquer compra: some o ITBI da prefeitura e as taxas do cartório ao custo.' },
  { id: 'comissao', geral: true, nivel: 'info', re: /comissao\w*.{0,80}leiloeir|leiloeir\w*.{0,80}comissao/, titulo: 'Comissão do leiloeiro',
    explica: 'Paga por quem arremata, além do lance. O app usa o percentual do edital quando encontra.' }
];

// Explicação de cada ponto pelo id (os dados gravados guardam só id, nível e trecho, para ficarem leves).
const EXTRAS = {
  'preco-vil': { titulo: 'Lance abaixo de 50% da avaliação', explica: 'Se o juiz não fixou um preço mínimo, lance abaixo de 50% da avaliação é considerado "preço vil" e pode ser recusado (CPC, art. 891, parágrafo único).' },
  'desconto-alto': { titulo: 'Desconto muito alto', explica: 'Desconto grande quase sempre tem motivo: ocupação, dívidas, estado ruim ou documentação. Descubra qual antes de se animar.' }
};
export function explicacao(id, natureza) {
  if (id === 'natureza') return NATUREZAS[natureza]?.explica || '';
  return REGRAS.find((r) => r.id === id)?.explica || EXTRAS[id]?.explica || '';
}

// Divide o texto em frases (para mostrar o trecho que disparou cada regra).
function frases(texto) {
  return String(texto || '').replace(/\r/g, '').split(/(?<=[.;:!?])\s+(?=[A-ZÀ-Ú0-9])|\n{2,}|\n(?=\s*(?:\d+(?:\.\d+)*[.)]|[a-z]\)|[-•]))/).map((f) => f.replace(/\s+/g, ' ').trim()).filter((f) => f.length > 3);
}

export function naturezaDe(im) {
  const t = normalizar(`${im.modalidade || ''} ${im.titulo || ''} ${(im.texto || '').slice(0, 4000)}`);
  if (im.fonte === 'cehas' || /hasta publica|leilao judicial|penhora .{0,40}(autos|processo)|\bexecucao fiscal\b|vara (civel|federal|do trabalho|de execucoes)/.test(t)) return 'judicial';
  if (/\bsfi\b|alienacao fiduciaria|lei 9 514|9514|consolidacao da propriedade|\bfiduciante\b/.test(t)) return 'extrajudicial';
  return 'dono';
}

// Percentual da comissão do leiloeiro, se o texto disser.
export function comissaoDe(texto) {
  const t = String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/(\d),(\d)/g, '$1 $2').replace(/[^a-z0-9%]+/g, ' ');
  const m = t.match(/comissao\w*[^.]{0,120}?\b(\d{1,2})(?: (\d{1,2}))? ?(%|por cento)/) || t.match(/\b(\d{1,2})(?: (\d{1,2}))? ?(%|por cento)[^.]{0,80}comissao/);
  if (!m) return null;
  const v = Number(`${m[1]}${m[2] ? '.' + m[2] : ''}`);
  return v > 0 && v <= 10 ? v : null;
}

export const CUSTOS_PADRAO = { itbi_pct: 3, cartorio_pct: 1.5, comissao_pct: 5 };

// Custo total estimado: lance + comissão + ITBI + cartório + débitos conhecidos. Tudo ajustável no app.
export function custos(im, cfg = CUSTOS_PADRAO, extras = {}) {
  const lance = im.preco ?? null;
  if (lance == null) return null;
  const doEdital = comissaoDe(im.texto || '');
  const temLeiloeiro = im.natureza !== 'dono' || /leil/i.test(im.modalidade || '');
  const comissaoPct = doEdital ?? (temLeiloeiro ? cfg.comissao_pct : 0);
  const linhas = [
    { nome: 'Lance (preço anunciado)', valor: lance },
    { nome: `Comissão do leiloeiro (${comissaoPct}%${doEdital != null ? ', do edital' : temLeiloeiro ? ', estimativa' : ''})`, valor: lance * comissaoPct / 100 },
    { nome: `ITBI (${cfg.itbi_pct}%, varia por cidade)`, valor: lance * cfg.itbi_pct / 100 },
    { nome: `Cartório: escritura e registro (~${cfg.cartorio_pct}%)`, valor: lance * cfg.cartorio_pct / 100 }
  ];
  for (const [nome, v] of Object.entries(extras)) if (Number(v) > 0) linhas.push({ nome, valor: Number(v) });
  return { linhas, total: linhas.reduce((s, l) => s + l.valor, 0), comissaoDoEdital: doEdital != null };
}

// A análise completa de um imóvel.
export function analisar(im) {
  const natureza = im.natureza || naturezaDe(im);
  // texto = o que é deste imóvel (anúncio, lote); texto_geral = regras do edital que valem para todos os imóveis dele.
  // Riscos específicos (ocupado, usufruto, ação judicial…) só contam no texto do próprio imóvel.
  const texto = im.texto || '';
  const geral = im.texto_geral || '';
  const lista = frases(texto).map((f) => [f, true]).concat(frases(geral).map((f) => [f, false]));
  const pontos = [];
  const achou = new Set();
  for (const r of REGRAS) {
    if (r.soNaturezas && !r.soNaturezas.includes(natureza)) continue;
    for (const [f, doImovel] of lista) {
      if (!doImovel && !r.geral) continue;
      const n = normalizar(f);
      if (r.re.test(n) && !(r.exceto && r.exceto.test(n))) {
        pontos.push({ id: r.id, nivel: r.nivel, titulo: r.titulo, explica: r.explica, trecho: f.length > 280 ? f.slice(0, 277) + '…' : f });
        achou.add(r.id);
        break;
      }
    }
  }
  // Regras que se anulam: se o edital diz que o vendedor paga o condomínio, não alertar o contrário.
  const tira = (id) => { const i = pontos.findIndex((p) => p.id === id); if (i >= 0) pontos.splice(i, 1); };
  if (achou.has('condominio-vendedor')) tira('condominio-comprador');
  if (achou.has('desocupado') && achou.has('ocupado')) tira('desocupado');
  if (achou.has('iptu-vendedor')) tira('iptu-comprador');
  if (achou.has('ocupado')) tira('desocupacao-comprador'); // já está dito no ponto "Imóvel ocupado"

  // Regras de números
  const desconto = im.desconto_pct ?? (im.preco && im.avaliacao ? Math.round((1 - im.preco / im.avaliacao) * 100) : null);
  if (natureza === 'judicial' && im.preco && im.avaliacao && im.preco < im.avaliacao * 0.5) {
    pontos.push({ id: 'preco-vil', nivel: 'medio', ...EXTRAS['preco-vil'] });
  }
  if (desconto != null && desconto >= 60) {
    pontos.push({ id: 'desconto-alto', nivel: 'info', titulo: `Desconto muito alto (${desconto}%)`, explica: EXTRAS['desconto-alto'].explica });
  }
  pontos.push({ id: 'natureza', nivel: 'info', titulo: `Natureza: ${NATUREZAS[natureza].nome}`, explica: NATUREZAS[natureza].explica });

  const leuEdital = Boolean(im.tem_edital_lido);
  const completo = leuEdital || texto.length + geral.length >= 600;
  const temAlto = pontos.some((p) => p.nivel === 'alto');
  const medios = pontos.filter((p) => p.nivel === 'medio').length;
  const risco = temAlto ? 'vermelho' : medios >= 1 ? 'amarelo' : completo ? 'verde' : 'cinza';

  // Prioridade: desconto ajuda, riscos pesam. Só uma ordem de triagem, explicada na tela.
  let nota = 50 + Math.min(Math.max(desconto ?? 0, 0), 80) * 0.6;
  for (const p of pontos) nota -= NIVEIS[p.nivel].peso;
  if (!completo) nota -= 10;
  nota = Math.max(0, Math.min(100, Math.round(nota)));

  return {
    natureza, risco, nota, desconto_pct: desconto, completo, leu_edital: leuEdital,
    pontos: pontos.sort((a, b) => ordemNivel(a.nivel) - ordemNivel(b.nivel))
  };
}
const ordemNivel = (n) => ({ alto: 0, medio: 1, bom: 2, info: 3 }[n] ?? 9);

export const RISCOS = {
  vermelho: { nome: 'Risco alto', emoji: '🔴', dica: 'Só siga se entender e aceitar o problema apontado.' },
  amarelo: { nome: 'Atenção', emoji: '🟡', dica: 'Dá para seguir, conferindo os pontos marcados.' },
  verde: { nome: 'Sem alertas', emoji: '🟢', dica: 'Nada preocupante no texto lido. Ainda confira matrícula e visita.' },
  cinza: { nome: 'Falta ler o edital', emoji: '⚪', dica: 'O anúncio é curto demais para julgar. Abra o edital (ou peça a análise por IA).' }
};

// Próximos passos, com o link de cada tela.
export function proximosPassos(im) {
  const natureza = im.analise?.natureza || im.natureza || naturezaDe(im);
  const mapa = im.endereco || im.cidade ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([im.endereco, im.bairro, im.cidade, im.uf].filter(Boolean).join(', '))}` : null;
  const passos = [
    { texto: 'Ler o edital inteiro (regras, prazos, quem paga o quê)', link: im.url_edital || im.url },
    { texto: 'Tirar a matrícula atualizada no cartório (pedido on-line pelo ONR, o serviço oficial dos cartórios de imóveis)', link: 'https://registradores.onr.org.br/' },
    { texto: 'Ver o lugar no mapa e, se puder, visitar e conversar com vizinhos ou síndico (descobrir se está ocupado)', link: mapa },
    { texto: 'Consultar débitos de IPTU no site da prefeitura e pedir a declaração de débitos de condomínio', link: null }
  ];
  if (natureza === 'judicial') passos.splice(1, 0, { texto: `Ler o processo${im.processo ? ' ' + im.processo : ''} no site do tribunal: recursos pendentes, intimação do devedor, outras penhoras`, link: null });
  if (natureza === 'extrajudicial') passos.splice(1, 0, { texto: 'Pesquisar no site do tribunal se o antigo dono move ação contra o banco por causa deste imóvel', link: null });
  passos.push({ texto: 'Calcular o custo total (aba "Custos") e definir o seu lance máximo', link: null });
  passos.push({ texto: 'Fazer a proposta ou dar o lance no site oficial', link: im.url });
  return passos;
}

export function resumoTexto(im) {
  const a = im.analise || analisar(im);
  return `${RISCOS[a.risco].emoji} ${RISCOS[a.risco].nome} · ${NATUREZAS[a.natureza].nome} · ${moeda(im.preco)}${a.desconto_pct ? ` (−${a.desconto_pct}%)` : ''}`;
}
