// Banco do Brasil – Seu Imóvel BB: https://www.seuimovelbb.com.br
// Lê o catálogo do próprio site (o mesmo pedido que a página faz ao trocar de página) e a página de cada imóvel.
// A venda acontece no site do parceiro vendedor (leiloeiro), indicado em cada imóvel.
import { pedir } from '../rede.mjs';
import { lerValor, semTags, tipoDe, lerData } from '../../js/util.js';

export const ID = 'bb';
export const NOME = 'Banco do Brasil (Seu Imóvel BB)';
export const SITE = 'https://www.seuimovelbb.com.br';

export async function paginaCatalogo(pagina) {
  const corpo = new URLSearchParams({ pagina: String(pagina) }).toString();
  const r = await pedir(`${SITE}/catalogo`, { metodo: 'POST', corpo, cabecalhos: { 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', 'x-requested-with': 'XMLHttpRequest' } });
  return JSON.parse(r);
}

// Cartões do catálogo -> dados básicos
export function lerCartoes(htmlLista) {
  const partes = String(htmlLista).split(/<div class="col-lg-3 col-md-6/).slice(1);
  return partes.map((p) => {
    const id = p.match(/\/imovel\/id\/(\d+)/)?.[1];
    if (!id) return null;
    const visivel = (cls) => [...p.matchAll(new RegExp(`<div class="${cls}([^"]*)">([\\s\\S]*?)</div>`, 'g'))].filter((m) => !/d-none/.test(m[1])).map((m) => semTags(m[2]));
    const leiloes = visivel('leilao');
    const local = visivel('localidade')[0] || '';
    const [cidade, uf] = local.split(/\s+-\s+(?=[A-Z]{2}$)/);
    const modalidades = leiloes.filter((t) => /leil|venda/i.test(t)).map((t) => t.replace(/\s*-\s*ID\s*\d+/i, '').trim());
    const dataTxt = leiloes.find((t) => /\d{2}\/\d{2}\/\d{4}/.test(t)) || '';
    return {
      id, cidade: (cidade || '').trim(), uf: (uf || '').trim().toUpperCase(),
      tipo: visivel('tipo')[0] || '', preco: lerValor(visivel('valor')[0]),
      modalidade: modalidades.join(' / ') || 'Venda',
      data: lerData(dataTxt),
      parceiro: (visivel('parceiro')[0] || '').replace(/^Parceiro:\s*/i, ''),
      locacao: !/d-none/.test(p.match(/<div class="row( d-none)?">\s*<div class="col-12 text-start">\s*<div class="venda-locacao/)?.[1] ?? ' d-none'),
      codigo: (leiloes.join(' ').match(/ID\s*(\d+)/i) || [])[1] || null
    };
  }).filter(Boolean);
}

export async function listar({ maxPaginas = 40 } = {}) {
  const todos = [];
  const primeira = await paginaCatalogo(1);
  if (!primeira?.sucesso) throw new Error('o catálogo não respondeu como esperado');
  const total = Number(primeira.imoveis) || 0;
  todos.push(...lerCartoes(primeira.lista));
  const porPagina = todos.length || 50;
  const paginas = Math.min(maxPaginas, Math.ceil(total / porPagina));
  for (let p = 2; p <= paginas; p++) todos.push(...lerCartoes((await paginaCatalogo(p)).lista));
  return { total, cartoes: todos };
}

export const paginaDetalhe = (id) => pedir(`${SITE}/imovel/id/${id}`);

export function lerDetalhe(html) {
  const h = String(html);
  const parceiroUrl = h.match(/_redirecionar\('([^']+)'\)/)?.[1] || null;
  const bloco = (titulo) => {
    const m = h.match(new RegExp(`<h4[^>]*>\\s*${titulo}\\s*</h4>\\s*<div[^>]*>([\\s\\S]*?)</div>`, 'i'));
    return m ? semTags(m[1]) : '';
  };
  const desc = bloco('Descri[çc][ãa]o');
  const obs = bloco('Observa[çc][õo]es');
  const avaliacao = lerValor((h.match(/<div class="avaliacao[^"]*">\s*(?:Avalia[çc][ãa]o:?\s*)?(R\$\s*[\d.,]+)/i) || [])[1]);
  const coord = h.match(/coordenadas\s*=\s*\[\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*\]/);
  const rotulo = semTags((h.match(/<div class="titulo">([^<]{3,60})<\/div>/) || [])[1] || '');
  return { descricao: desc.slice(0, 6000), observacoes: obs.slice(0, 3000), parceiroUrl, avaliacao, rotuloPreco: rotulo || null,
    geo: coord ? { lat: Number(coord[2]), lng: Number(coord[1]) } : null };
}

export function converter(c, det = {}) {
  const tipo = tipoDe(`${c.tipo} ${det.descricao || ''}`.slice(0, 300));
  return {
    id: `bb-${c.id}`, fonte: ID,
    titulo: `${c.tipo || tipo} em ${c.cidade}`,
    tipo, uf: c.uf, cidade: c.cidade, bairro: '', endereco: '',
    preco: c.preco, avaliacao: det.avaliacao ?? null,
    desconto_pct: c.preco && det.avaliacao && det.avaliacao > c.preco ? Math.round((1 - c.preco / det.avaliacao) * 100) : null,
    modalidade: `${c.modalidade} – Banco do Brasil${c.locacao ? ' (venda com locação)' : ''}`,
    natureza: 'dono',
    vendedor: c.parceiro ? `Banco do Brasil, venda pelo parceiro ${c.parceiro}` : 'Banco do Brasil',
    datas: { leilao: c.data || null },
    url: `${SITE}/imovel/id/${c.id}`,
    url_venda: det.parceiroUrl || null,
    geo: det.geo || null,
    descricao: det.descricao || '',
    texto: [det.descricao, det.observacoes].filter(Boolean).join('\n'),
    codigo: c.codigo
  };
}
