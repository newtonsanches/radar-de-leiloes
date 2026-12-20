// Triagem por regras, testada com textos REAIS de editais (VendasGov e Justiça Federal) e do BB.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analisar, custos, naturezaDe, comissaoDe, proximosPassos, explicacao, REGRAS } from '../js/analise.js';
import { lerEdital, converter as cehasConverter } from '../coletor/fontes/cehas.mjs';
import { lerDetalhe } from '../coletor/fontes/bb.mjs';

const A = new URL('./amostras/', import.meta.url);
const ler = (n) => readFileSync(new URL(n, A), 'utf8');
const ids = (a) => a.pontos.map((p) => p.id);

test('edital da União (SPU/PE 21/2026): preferência, desocupação por conta do comprador e condomínio antigo com a União', () => {
  const a = analisar({ fonte: 'vendasgov', texto: 'Sala 23 do Edifício São Gabriel', texto_geral: ler('vendasgov-edital-spu-pe-021-2026.txt'), tem_edital_lido: true, preco: 29000, avaliacao: 29000 });
  assert.equal(a.natureza, 'dono');
  assert.equal(a.risco, 'amarelo');
  for (const id of ['preferencia', 'desocupacao-comprador', 'condominio-vendedor', 'iptu-vendedor', 'ad-corpus']) assert.ok(ids(a).includes(id), id);
  for (const id of ['condominio-comprador', 'iptu-comprador', 'acao-judicial', 'ocupado', 'onus']) assert.ok(!ids(a).includes(id), 'não deveria: ' + id);
});

test('cláusula geral do edital não vira risco específico do imóvel', () => {
  const a = analisar({ texto: 'Apartamento 2 quartos.', texto_geral: 'O imóvel encontra-se ocupado por terceiros.' });
  assert.ok(!ids(a).includes('ocupado'));
  const b = analisar({ texto: 'O imóvel encontra-se ocupado por terceiros.' });
  assert.ok(ids(b).includes('ocupado'));
  assert.equal(b.risco, 'vermelho');
});

test('Justiça Federal (354ª hasta): datas, só lotes de imóveis, sem CPF, usucapião e usufruto como risco alto', () => {
  const ed = lerEdital(ler('cehas-edital-354-recorte.txt'));
  assert.equal(ed.leilao1, '2026-10-21');
  assert.equal(ed.leilao2, '2026-10-28');
  assert.deepEqual(ed.lotes.map((l) => l.lote), ['009', '020']); // o lote 001 é um veículo
  assert.ok(!/\d{3}\.\d{3}\.\d{3}-\d{2}/.test(JSON.stringify(ed)));
  const [l9, l20] = ed.lotes.map((l) => cehasConverter({ ...l, hasta: '354', url_edital: 'x', leilao1: ed.leilao1, leilao2: ed.leilao2 }));
  const a9 = analisar({ ...l9, texto_geral: ed.regras });
  const a20 = analisar({ ...l20, texto_geral: ed.regras });
  assert.equal(a9.natureza, 'judicial');
  assert.ok(ids(a9).includes('acao-judicial'));
  assert.ok(ids(a20).includes('usufruto'));
  assert.equal(a20.risco, 'vermelho');
  assert.ok(l9.processo && /^\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}$/.test(l9.processo));
  assert.equal(l20.uf, 'MS');
});

test('BB: anúncio de imóvel ocupado e venda com locação', () => {
  const d = lerDetalhe(ler('bb-detalhe.html'));
  const a = analisar({ fonte: 'bb', texto: d.descricao + '\n' + d.observacoes, preco: 24365036.95 });
  assert.ok(ids(a).includes('locacao'));
  assert.ok(ids(a).includes('regularizacao'), 'transcrição e AVCB pendentes');
});

test('natureza: SFI da Caixa é extrajudicial; hasta é judicial; venda direta é do dono', () => {
  assert.equal(naturezaDe({ modalidade: 'Leilão SFI - Edital Único' }), 'extrajudicial');
  assert.equal(naturezaDe({ fonte: 'cehas' }), 'judicial');
  assert.equal(naturezaDe({ modalidade: 'Venda Direta Online' }), 'dono');
});

test('preço vil só em leilão judicial abaixo de 50% da avaliação', () => {
  assert.ok(ids(analisar({ natureza: 'judicial', preco: 40, avaliacao: 100 })).includes('preco-vil'));
  assert.ok(!ids(analisar({ natureza: 'dono', preco: 40, avaliacao: 100 })).includes('preco-vil'));
});

test('custos: usa a comissão do edital quando houver; sem leiloeiro na venda direta', () => {
  assert.equal(comissaoDe('O arrematante pagará comissão de 5% (cinco por cento) ao leiloeiro.'), 5);
  const c = custos({ preco: 100000, natureza: 'judicial', texto: 'comissão do leiloeiro de 6%' }, { itbi_pct: 3, cartorio_pct: 1.5, comissao_pct: 5 }, { 'Condomínio atrasado': 2000 });
  assert.equal(c.total, 100000 + 6000 + 3000 + 1500 + 2000);
  const d = custos({ preco: 100000, natureza: 'dono', modalidade: 'Venda Direta Online' });
  assert.equal(d.linhas[1].valor, 0);
});

test('próximos passos trazem links (edital, ONR, mapa) e passo do processo no judicial', () => {
  const p = proximosPassos({ natureza: 'judicial', url: 'https://x', url_edital: 'https://e', cidade: 'Bauru', uf: 'SP', processo: '123' });
  assert.ok(p.some((x) => x.link === 'https://registradores.onr.org.br/'));
  assert.ok(p.some((x) => /processo 123/.test(x.texto)));
  assert.ok(p.some((x) => x.link?.startsWith('https://www.google.com/maps/search/?api=1&query=')));
});

test('toda regra tem explicação', () => {
  for (const r of REGRAS) assert.ok(explicacao(r.id).length > 20, r.id);
  assert.ok(explicacao('preco-vil').includes('891'));
});

test('venda com locação ao próprio banco não é "ocupado por terceiros"', () => {
  const a = analisar({ texto: 'a) Do imóvel adquirido na presente licitação serão obrigatoriamente locados ao BANCO do Brasil S/A, por meio de Contrato de Locação (Anexo 8), a área a ser locada para o Banco corresponde área ocupada pelo Banco do Brasil.' });
  assert.ok(!ids(a).includes('ocupado'));
  assert.ok(ids(a).includes('locacao'));
});
