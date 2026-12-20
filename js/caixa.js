// Leitor da planilha oficial de imóveis da Caixa (Lista_imoveis_UF.csv, baixada em venda-imoveis.caixa.gov.br).
// A planilha tem linhas de título antes do cabeçalho e usa ";" como separador. O leitor acha o cabeçalho
// pelo nome das colunas, então aguenta coluna nova ou fora de ordem.
// Usado no app (quando você envia a planilha pelo celular) e na varredura.
import { lerValor, normalizar, tipoDe } from './util.js';

export const PAGINA_DOWNLOAD = 'https://venda-imoveis.caixa.gov.br/sistema/download-lista.asp';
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

// Devolve { imoveis, avisos }. Cada imóvel já vem no formato comum do app.
export function lerPlanilhaCaixa(texto, { visto_em } = {}) {
  const linhas = String(texto).replace(/^\uFEFF/, '').split(/\r?\n/);
  const avisos = [];
  let iCab = -1; let sep = ';';
  for (let i = 0; i < Math.min(linhas.length, 30); i++) {
    const n = normalizar(linhas[i]);
    if (/imovel/.test(n) && /cidade/.test(n) && /(preco|valor)/.test(n)) { iCab = i; sep = linhas[i].includes(';') ? ';' : ','; break; }
  }
  if (iCab < 0) return { imoveis: [], avisos: ['Não achei o cabeçalho da planilha da Caixa (colunas Nº do imóvel, Cidade, Preço). O arquivo é mesmo a lista da Caixa?'] };
  const cab = dividir(linhas[iCab], sep).map((c) => normalizar(c));
  const pos = {};
  for (const [campo, re] of Object.entries(COLUNAS)) {
    const i = cab.findIndex((c) => re.test(c));
    if (i >= 0 && !Object.values(pos).includes(i)) pos[campo] = i;
  }
  for (const obrig of ['numero', 'uf', 'cidade', 'preco']) if (pos[obrig] == null) avisos.push(`Coluna não encontrada: ${obrig}`);
  if (avisos.length) return { imoveis: [], avisos };

  const imoveis = [];
  for (let i = iCab + 1; i < linhas.length; i++) {
    if (!linhas[i].trim()) continue;
    const c = dividir(linhas[i], sep);
    const v = (campo) => (pos[campo] != null ? c[pos[campo]] ?? '' : '');
    const numero = v('numero').replace(/\D/g, '');
    if (!numero) continue;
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
      desconto_pct: descontoTxt != null ? Math.round(descontoTxt) : (preco && avaliacao ? Math.round((1 - preco / avaliacao) * 100) : null),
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
  return { imoveis, avisos };
}
