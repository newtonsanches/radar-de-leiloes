// Leitores das fontes, com páginas reais salvas em 20/12/2026 (testes/amostras).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as bb from '../coletor/fontes/bb.mjs';
import * as vg from '../coletor/fontes/vendasgov.mjs';
import * as emgea from '../coletor/fontes/emgea.mjs';
import { linksDeEditais, datasPorExtenso, semDadosPessoais } from '../coletor/fontes/cehas.mjs';
import { lerPlanilhaCaixa, decodificar } from '../js/caixa.js';

const A = new URL('./amostras/', import.meta.url);
const ler = (n) => readFileSync(new URL(n, A), 'utf8');

test('BB: cartões do catálogo', () => {
  const c = bb.lerCartoes(JSON.parse(ler('bb-catalogo-pagina1-recorte.json')).lista);
  assert.equal(c.length, 3);
  assert.deepEqual({ id: c[0].id, cidade: c[0].cidade, uf: c[0].uf, preco: c[0].preco, modalidade: c[0].modalidade }, { id: '110', cidade: 'Valparaíso de Goiás', uf: 'GO', preco: 16860, modalidade: 'Venda direta' });
});

test('BB: ficha do imóvel (descrição, parceiro vendedor, coordenadas)', () => {
  const d = bb.lerDetalhe(ler('bb-detalhe.html'));
  assert.match(d.descricao, /Prédio Comercial situado Rua do Livramento/);
  assert.equal(d.parceiroUrl, 'http://www.lancenoleilao.com.br/loteVendaDireta.php?idLote=28020');
  assert.deepEqual(d.geo, { lat: -9.6644798, lng: -35.7388139 });
});

test('VendasGov: item + detalhe viram o formato do app', () => {
  const item = JSON.parse(ler('vendasgov-lista-leilao.json')).content[0];
  const im = vg.converter({ ...item, _sala: 'leilao' }, JSON.parse(ler('vendasgov-detalhe-2896.json')));
  assert.equal(im.id, 'vendasgov-2896');
  assert.equal(im.uf, 'PE');
  assert.equal(im.preco, 29000);
  assert.equal(im.datas.sessao, '2027-02-01T10:00:00');
  assert.equal(im.url, 'https://imoveis.vendasgov.serpro.gov.br/imovel/2896/895');
  assert.match(im.url_edital, /^https:\/\/imoveis\.vendasgov\.serpro\.gov\.br\/api\/public\/editais\/.+\.pdf$/);
  assert.equal(im.titulo, 'Sala em Recife');
});

test('Emgea: reconhece o comunicado de vendas suspensas', () => {
  const c = emgea.lerComunicado(ler('emgea-home.html'));
  assert.equal(c.suspenso, true);
  assert.match(c.texto, /temporariamente suspensas/);
});

test('CEHAS: links de edital, datas por extenso e remoção de CPF/CNPJ', () => {
  const html = '<a href="/documentos/subsecoes/sp-cehas/Editais/Editais-2026/354_HPU_EDITAL.pdf">x</a><a href="/documentos/subsecoes/sp-cehas/Editais/Editais-2026/343-HPU-EDITAL.pdf">y</a><a href="/x/Ata-343a_HPU-2o_leilao.pdf">ata</a>';
  assert.deepEqual(linksDeEditais(html).map((e) => e.hasta), ['354', '343']);
  assert.deepEqual(datasPorExtenso('os dias 21 DE OUTUBRO DE 2026, e 28 DE OUTUBRO DE 2026'), ['2026-10-21', '2026-10-28']);
  assert.equal(semDadosPessoais('CPF: 123.456.789-00 e CNPJ 12.345.678/0001-90'), 'CPF: [CPF omitido] e CNPJ [CNPJ omitido]');
});

// ATENÇÃO: o arquivo abaixo foi INVENTADO no formato que se espera da planilha da Caixa (não foi possível baixar
// a planilha real: a Caixa recusa acesso pela nuvem). Quando chegar uma planilha real, troque esta amostra.
test('Caixa: lê a planilha em Windows-1252 com linhas de título antes do cabeçalho', () => {
  const { imoveis, avisos } = lerPlanilhaCaixa(decodificar(readFileSync(new URL('caixa-formato-suposto.csv', A))));
  assert.deepEqual(avisos, []);
  assert.equal(imoveis.length, 2);
  const [a, b] = imoveis;
  assert.equal(a.id, 'caixa-1444400000001');
  assert.equal(a.cidade, 'CAMPINAS');
  assert.equal(a.preco, 120000);
  assert.equal(a.avaliacao, 250000);
  assert.equal(a.desconto_pct, 52);
  assert.equal(a.tipo, 'Apartamento');
  assert.equal(a.aceita_financiamento, true);
  assert.equal(a.natureza, 'dono');
  assert.equal(b.natureza, 'extrajudicial');
  assert.equal(b.aceita_financiamento, false);
  assert.match(b.url, /hdnimovel=1444400000002$/);
});

test('Caixa: arquivo que não é a planilha dá aviso claro', () => {
  const r = lerPlanilhaCaixa('a;b;c\n1;2;3');
  assert.equal(r.imoveis.length, 0);
  assert.match(r.avisos[0], /cabeçalho/);
});

// ---------- Coleta da Caixa pelo computador de casa (rede simulada) ----------
const CAB = 'N° do imóvel;UF;Cidade;Bairro;Endereço;Preço;Valor de avaliação;Desconto;Financiamento;Descrição;Modalidade de venda;Link de acesso';
const linhaCx = (n, uf, extra = {}) => `${n};${uf} ;CIDADE;BAIRRO;${extra.end || 'RUA A'};${extra.preco || '64.962,97'};${extra.aval || '164.000,00'};${extra.desc || '60.39'};Sim;Casa, 0.00 de área total;Venda Online;`;
const planilhaCx = (linhas) => new TextEncoder().encode(`\n Lista de Imóveis da Caixa;;Data de geração:;29/12/2026;;\n${CAB}\n\n${linhas.join('\n')}\n`);
const semPausa = async () => {};

test('Caixa: data de geração, UF com espaço, primeiro imóvel, aspa solta e desconto negativo', () => {
  const r = lerPlanilhaCaixa(decodificar(planilhaCx([linhaCx(1, 'RJ'), linhaCx(2, 'RJ', { end: 'LOTE 5" A' }), linhaCx(3, 'RJ', { preco: '110,00', aval: '100,00', desc: '0.00' })])));
  assert.deepEqual(r.avisos, []);
  assert.equal(r.gerada_em, '2026-12-29');
  assert.deepEqual(r.imoveis.map((i) => [i.numero, i.uf, i.preco, i.desconto_pct]), [['1', 'RJ', 64962.97, 60], ['2', 'RJ', 64962.97, 60], ['3', 'RJ', 110, -10]]);
});

test('Caixa: arquivo único do Brasil resolve com 1 pedido e é separado por estado', async () => {
  const { coletar } = await import('../coletor/fontes/caixa.mjs');
  const { UFS } = await import('../js/util.js');
  const urls = [];
  const r = await coletar({ dormir: semPausa, pedir: async (u) => { urls.push(u); return planilhaCx(UFS.flatMap((uf, i) => [linhaCx(100 + i, uf), linhaCx(200 + i, uf)])); } });
  assert.equal(r.status, 'ok'); assert.equal(urls.length, 1); assert.equal(Object.keys(r.planilhas).length, 27);
  assert.deepEqual(lerPlanilhaCaixa(r.planilhas.SP).imoveis.map((i) => i.uf), ['SP', 'SP']);
});

test('Caixa: recusa (403) ou página de verificação para na hora, sem insistir', async () => {
  const { coletar } = await import('../coletor/fontes/caixa.mjs');
  const { ErroFonte } = await import('../coletor/rede.mjs');
  for (const responder of [() => { throw new ErroFonte('x', { status: 403, bloqueado: true }); }, () => new TextEncoder().encode('<html>Radware Captcha</html>')]) {
    let n = 0;
    const r = await coletar({ dormir: semPausa, pedir: async () => { n++; return responder(); } });
    assert.equal(r.status, 'bloqueado'); assert.equal(n, 1);
  }
});

test('Caixa: sem o arquivo único, busca por estado; bloqueio no meio guarda o que já veio', async () => {
  const { coletar } = await import('../coletor/fontes/caixa.mjs');
  const { ErroFonte } = await import('../coletor/rede.mjs');
  let n = 0;
  const r = await coletar({ dormir: semPausa, pedir: async (u) => {
    n++;
    if (u.includes('geral')) throw new ErroFonte('erro 404', { status: 404 });
    if (n > 3) throw new ErroFonte('x', { status: 429, bloqueado: true });
    return planilhaCx([linhaCx(n, u.match(/_(..)\.csv/)[1])]);
  } });
  assert.equal(r.status, 'bloqueado'); assert.equal(n, 4); assert.deepEqual(Object.keys(r.planilhas), ['AC', 'AL']);
});

test('Caixa: recado da aba Fontes avisa planilha velha e coleta que falhou', async () => {
  const { recadoCaixa } = await import('../coletor/varrer.mjs');
  const agora = Date.parse('2026-12-30T12:00:00Z');
  assert.doesNotMatch(recadoCaixa({ planilhas: { SP: '2026-12-30T10:00:00Z' }, coleta: { status: 'ok' } }, agora), /⚠️/);
  assert.match(recadoCaixa({ planilhas: { SP: '2026-12-20T10:00:00Z' }, coleta: { status: 'bloqueado', quando: '2026-12-30T10:00:00Z', msg: 'recusou' } }, agora), /20\/12\/2026.*⚠️.*30\/12\/2026\): recusou/);
});
