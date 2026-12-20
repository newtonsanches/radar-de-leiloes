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
