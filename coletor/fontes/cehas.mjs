// Justiça Federal de São Paulo – Central de Hastas Públicas Unificadas (CEHAS): https://www.jfsp.jus.br/servicos-judiciais/cehas
// Leilões JUDICIAIS. Cada edital (PDF) tem dezenas de lotes: veículos, máquinas e imóveis.
// O leitor pega os editais da página do ano, ignora hastas já encerradas e separa só os lotes de imóveis.
// Privacidade: o edital traz nome e CPF/CNPJ das partes. O app NÃO guarda esses dados: tira o "polo passivo"
// e qualquer número de CPF/CNPJ antes de gravar.
import { pedir, textoDoPdf } from '../rede.mjs';
import { lerValor, normalizar, tipoDe } from '../../js/util.js';

export const ID = 'cehas';
export const NOME = 'Justiça Federal SP (CEHAS – hastas unificadas)';
export const SITE = 'https://www.jfsp.jus.br/servicos-judiciais/cehas';
const PAGINAS = 'https://www.jfsp.jus.br/servicos-judiciais/cehas/editais-hastas-publicas-unificadas';
const BASE = 'https://www.jfsp.jus.br';
const RE_PROCESSO = /\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/;
const MESES = { janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12 };

export function linksDeEditais(html) {
  const links = new Map();
  for (const m of String(html).matchAll(/href="([^"]+\.pdf)"/gi)) {
    const num = m[1].match(/(\d{3})[-_ ]?HPU[-_ ]?EDITAL\.pdf$/i)?.[1];
    if (!num) continue;
    links.set(num, m[1].startsWith('http') ? m[1] : BASE + (m[1].startsWith('/') ? '' : '/') + m[1]);
  }
  return [...links.entries()].sort((a, b) => Number(b[0]) - Number(a[0])).map(([hasta, url]) => ({ hasta, url }));
}

// "21 DE OUTUBRO DE 2026" -> "2026-10-21"
export function datasPorExtenso(texto) {
  const out = [];
  for (const m of normalizar(texto).matchAll(/\b(\d{1,2}) de (janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro) de (\d{4})\b/g)) {
    out.push(`${m[3]}-${String(MESES[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}`);
  }
  return out;
}

export function semDadosPessoais(t) {
  return String(t)
    .replace(/POLO PASSIVO:[\s\S]*?(?=Localiza[çc][ãa]o do lote|Descri[çc][ãa]o do\(s\) bem|$)/gi, 'POLO PASSIVO: (omitido pelo app)\n')
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[CPF omitido]')
    .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, '[CNPJ omitido]');
}

export function lerEdital(textoBruto) {
  const texto = String(textoBruto).replace(/-\n(?=\d)/g, '-').replace(/\r/g, '');
  const inicio = texto.search(/\n\s*LOTE\s+\d{1,4}\s*\n/i);
  const regras = semDadosPessoais(inicio > 0 ? texto.slice(0, inicio) : texto.slice(0, 30000));
  const iDesig = normalizar(regras).search(/designad|realizacao de 1/);
  const [leilao1, leilao2] = datasPorExtenso(iDesig >= 0 ? normalizar(regras).slice(iDesig, iDesig + 600) : regras.slice(0, 4000));
  const partes = inicio > 0 ? texto.slice(inicio).split(/\n\s*(?=LOTE\s+\d{1,4}\s*\n)/i) : [];
  const lotes = [];
  for (const p0 of partes) {
    const p = semDadosPessoais(p0);
    const num = p.match(/^\s*LOTE\s+(\d{1,4})/i)?.[1];
    if (!num) continue;
    const iDesc = p.search(/Descri[çc][ãa]o do\(s\) bem/i);
    const desc = iDesc >= 0 ? p.slice(iDesc).replace(/^[^\n]*\n/, '') : p;
    const n = normalizar(desc.slice(0, 1500));
    const ehImovel = /\bmatricula\b|\bimovel\b|\bapartamento\b|\bterreno\b|\bcasa\b|\bgalpao\b|registro de imoveis|\bgleba\b|\bfazenda\b/.test(n) && !/^\s*\d*\s*(veiculo|motocicleta|caminhao|maquina|equipamento)/.test(n);
    if (!ehImovel) continue;
    const local = (p.match(/Localiza[çc][ãa]o do lote:\s*([^\n]+(?:\n(?!Descri)[^\n]+)?)/i)?.[1] || '').replace(/\s+/g, ' ').trim();
    const vara = (p.match(/\/\s*(\d+ª?\s*Vara[^\n]*(?:\n[^\n]*Federal[^\n]*)?)/i)?.[1] || '').replace(/\s+/g, ' ').trim();
    const cu = local.match(/([A-ZÀ-Ú][A-Za-zÀ-ú' .-]{2,40}?)\s*\/\s*(SP|MS)\b/) || vara.match(/de\s+([A-ZÀ-Ú][A-Za-zÀ-ú' -]{2,40})$/);
    const avaliacao = lerValor(p.match(/Valor de avalia[çc][ãa]o:?\s*R\$\s*([\d.]+,\d{2})/i)?.[1]);
    const lance2 = lerValor(p.match(/Lance m[ií]nimo[^R]{0,60}2º\s*Leil[ãa]o:?\s*R\$\s*([\d.]+,\d{2})/i)?.[1]);
    lotes.push({
      lote: num, processo: p.match(RE_PROCESSO)?.[0] || null, vara,
      endereco: local, cidade: cu?.[1]?.trim() || '', uf: cu?.[2] || (/\/MS\b|Campo Grande|Dourados|Tr[êe]s Lagoas/.test(local + vara) ? 'MS' : 'SP'),
      avaliacao, lance2, descricao: desc.trim().slice(0, 4000), texto: p.trim().slice(0, 8000)
    });
  }
  return { regras, leilao1: leilao1 || null, leilao2: leilao2 || null, lotes };
}

export async function listar({ maxEditais = 4, hoje = new Date().toISOString().slice(0, 10) } = {}) {
  const ano = Number(hoje.slice(0, 4));
  const paginas = [`${PAGINAS}/default-title`, `${PAGINAS}/editais-${ano}`, `${PAGINAS}/editais-${ano + 1}`];
  const achados = new Map();
  for (const u of paginas) {
    try { for (const e of linksDeEditais(await pedir(u))) achados.set(e.hasta, e); } catch { /* página do ano pode não existir ainda */ }
  }
  const editais = [...achados.values()].sort((a, b) => Number(b.hasta) - Number(a.hasta)).slice(0, maxEditais);
  const saida = []; const regras = {}; const encerradas = [];
  for (const e of editais) {
    const texto = await textoDoPdf(await pedir(e.url, { como: 'bytes', tempo: 120000 }));
    if (!texto) continue;
    const ed = lerEdital(texto);
    if ((ed.leilao2 || ed.leilao1) && (ed.leilao2 || ed.leilao1) < hoje) { encerradas.push(e.hasta); continue; }
    regras[`cehas-${e.hasta}`] = ed.regras;
    for (const l of ed.lotes) saida.push({ ...l, hasta: e.hasta, url_edital: e.url, leilao1: ed.leilao1, leilao2: ed.leilao2 });
  }
  return { lotes: saida, regras, encerradas, editais: editais.map((e) => e.hasta) };
}

export function converter(l) {
  const tipo = tipoDe(l.descricao.slice(0, 400));
  return {
    id: `cehas-${l.hasta}-${l.lote}`, fonte: ID,
    titulo: `${tipo === 'Outro' ? 'Imóvel' : tipo} – lote ${l.lote} da ${l.hasta}ª hasta`,
    tipo, uf: l.uf, cidade: l.cidade, bairro: '', endereco: l.endereco,
    preco: l.lance2 ?? l.avaliacao, avaliacao: l.avaliacao,
    desconto_pct: l.lance2 && l.avaliacao && l.avaliacao > l.lance2 ? Math.round((1 - l.lance2 / l.avaliacao) * 100) : null,
    modalidade: `Hasta pública unificada nº ${l.hasta} – Justiça Federal (preço = lance mínimo no 2º leilão; no 1º, só pela avaliação)`,
    natureza: 'judicial', processo: l.processo, vendedor: l.vara ? `Justiça Federal – ${l.vara}` : 'Justiça Federal (venda judicial)',
    datas: { leilao1: l.leilao1, leilao2: l.leilao2 },
    url: `${PAGINAS}/default-title`, url_edital: l.url_edital, edital_id: `cehas-${l.hasta}`,
    descricao: l.descricao.slice(0, 1500), texto: l.texto
  };
}
