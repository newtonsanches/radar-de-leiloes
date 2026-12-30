// Leitor da planilha oficial de imóveis da Caixa (Lista_imoveis_UF.csv, baixada em venda-imoveis.caixa.gov.br).
// A planilha tem linhas de título antes do cabeçalho e usa ";" como separador. O leitor acha o cabeçalho
// pelo nome das colunas, então aguenta coluna nova ou fora de ordem.
// Usado no app (quando você envia a planilha pelo celular) e na varredura.
import { UFS, lerData, lerValor, normalizar, tipoDe } from './util.js';

export const PAGINA_DOWNLOAD = 'https://venda-imoveis.caixa.gov.br/sistema/download-lista.asp';
// Um arquivo só, com o Brasil inteiro. Endereço citado por outro projeto (docs/CAIXA.md), ainda não conferido por nós.
export const URL_GERAL = 'https://venda-imoveis.caixa.gov.br/listaweb/Lista_imoveis_geral.csv';
export const urlLista = (uf) => `https://venda-imoveis.caixa.gov.br/listaweb/Lista_imoveis_${uf}.csv`;
export const urlImovel = (numero) => `https://venda-imoveis.caixa.gov.br/sistema/detalhe-imovel.asp?hdnOrigem=index&hdnimovel=${encodeURIComponent(numero)}`;

// A planilha vem em Windows-1252 (Latin-1). Em bytes: decodificar com isto.
export function decodificar(bytes) {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  return utf8.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(bytes) : utf8;
}

function dividir(linha, sep) {
  const campos = []; let atual = ''; let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (c === '"') { if (aspas && linha[i + 1] === '"') { atual += '"'; i++; } else aspas = !aspas; }
    else if (c === sep && !aspas) { campos.push(atual.trim()); atual = ''; }
    else atual += c;
  }
  campos.push(atual.trim());
  return campos;
}

// Aspa solta no endereço (ex.: LOTE 5" A) juntaria colunas: se faltar coluna, divide só pelo separador.
function dividirLinha(linha, sep, colunas) {
  const c = dividir(linha, sep);
  return c.length < colunas && linha.includes('"') ? linha.split(sep).map((x) => x.trim()) : c;
}

// A Caixa às vezes responde "ok" com uma página de verificação ("não sou robô") no lugar da planilha.
export function pareceBloqueio(texto) {
  return /<html|<!doctype|captcha|radware/i.test(String(texto).slice(0, 3000));
}

function acharCabecalho(linhas) {
  for (let i = 0; i < Math.min(linhas.length, 30); i++) {
    const n = normalizar(linhas[i]);
    if (/imovel/.test(n) && /cidade/.test(n) && /(preco|valor)/.test(n)) return { iCab: i, sep: linhas[i].includes(';') ? ';' : ',' };
  }
  return { iCab: -1, sep: ';' };
}

// Data em que a Caixa gerou a lista ("Data de geração: dd/mm/aaaa", nas linhas de título) -> "aaaa-mm-dd" ou null.
function dataDeGeracao(titulo) {
  return lerData(titulo.find((l) => /gerac/.test(normalizar(l))) || '');
}

// Divide uma planilha com vários estados em uma por estado, repetindo título e cabeçalho: { SP: 'texto', ... }
export function separarPorUF(texto) {
  const linhas = String(texto).replace(/^\uFEFF/, '').split(/\r?\n/);
  const { iCab, sep } = acharCabecalho(linhas);
  if (iCab < 0) return {};
  const cab = dividir(linhas[iCab], sep).map((c) => normalizar(c));
  const iUF = cab.findIndex((c) => COLUNAS.uf.test(c));
  if (iUF < 0) return {};
  const porUF = {};
  for (const l of linhas.slice(iCab + 1)) {
    const uf = (dividirLinha(l, sep, cab.length)[iUF] || '').toUpperCase();
    if (UFS.includes(uf)) (porUF[uf] ||= []).push(l);
  }
  const topo = linhas.slice(0, iCab + 1);
  return Object.fromEntries(Object.entries(porUF).map(([uf, ls]) => [uf, [...topo, ...ls, ''].join('\n')]));
}

const COLUNAS = {
  numero: /^n.{0,3}(do )?imovel|^numero|^codigo/,
  uf: /^uf$|^estado$/,
  cidade: /^cidade|^municipio/,
  bairro: /^bairro/,
  endereco: /^endereco/,
  preco: /^preco|^valor de venda|^valor minimo|^valor$/,
  avaliacao: /avaliacao/,
  desconto: /^desconto/,
  descricao: /^descricao/,
  modalidade: /modalidade/,
  link: /^link/,
  financiamento: /financiamento/
};

// Devolve { imoveis, avisos, gerada_em }. Cada imóvel já vem no formato comum do app.
export function lerPlanilhaCaixa(texto, { visto_em } = {}) {
  const linhas = String(texto).replace(/^\uFEFF/, '').split(/\r?\n/);
  const avisos = [];
  const { iCab, sep } = acharCabecalho(linhas);
  if (iCab < 0) return { imoveis: [], avisos: ['Não achei o cabeçalho da planilha da Caixa (colunas Nº do imóvel, Cidade, Preço). O arquivo é mesmo a lista da Caixa?'] };
  const cab = dividir(linhas[iCab], sep).map((c) => normalizar(c));
  const pos = {};
  for (const [campo, re] of Object.entries(COLUNAS)) {
    const i = cab.findIndex((c) => re.test(c));
    if (i >= 0 && !Object.values(pos).includes(i)) pos[campo] = i;
  }
  for (const obrig of ['numero', 'uf', 'cidade', 'preco']) if (pos[obrig] == null) avisos.push(`Coluna não encontrada: ${obrig}`);
  if (avisos.length) return { imoveis: [], avisos };

  const gerada_em = dataDeGeracao(linhas.slice(0, iCab));
  const imoveis = []; let ignoradas = 0;
  for (let i = iCab + 1; i < linhas.length; i++) {
    if (!linhas[i].trim()) continue;
    const c = dividirLinha(linhas[i], sep, cab.length);
    const v = (campo) => (pos[campo] != null ? c[pos[campo]] ?? '' : '');
    const numero = v('numero').replace(/\D/g, '');
    if (!numero) { if (c.some(Boolean)) ignoradas++; continue; }
    const preco = lerValor(v('preco'));
    const avaliacao = lerValor(v('avaliacao'));
    const descontoTxt = lerValor(v('desconto'));
    const descricao = v('descricao');
    const modalidade = v('modalidade');
    const link = v('link');
    const fin = normalizar(v('financiamento'));
    imoveis.push({
      id: `caixa-${numero}`,
      fonte: 'caixa',
      numero,
      titulo: `${tipoDe(descricao)} em ${v('bairro') ? v('bairro') + ', ' : ''}${v('cidade')}`,
      tipo: tipoDe(descricao),
      uf: v('uf').toUpperCase(),
      cidade: v('cidade'),
      bairro: v('bairro'),
      endereco: v('endereco'),
      preco, avaliacao,
      // Calculado de preço e avaliação: a coluna da Caixa mostra 0,00 quando o preço passa da avaliação.
      desconto_pct: preco && avaliacao ? Math.round((1 - preco / avaliacao) * 100) : (descontoTxt != null ? Math.round(descontoTxt) : null),
      modalidade,
      natureza: /\bsfi\b/i.test(modalidade) ? 'extrajudicial' : 'dono',
      descricao,
      texto: descricao,
      url: /^https?:\/\//.test(link) ? link : urlImovel(numero),
      aceita_financiamento: fin ? /^sim|^s$/.test(fin) : null,
      ...(visto_em ? { visto_em } : {})
    });
  }
  if (!imoveis.length) avisos.push('A planilha não tem nenhum imóvel.');
  if (ignoradas) avisos.push(`${ignoradas} linha(s) sem número de imóvel foram ignoradas.`);
  return { imoveis, avisos, gerada_em };
}
