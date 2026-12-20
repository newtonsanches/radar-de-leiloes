// Filtros da lista (e dos avisos no celular). O mesmo código decide o que aparece no app e o que vira aviso.
import { normalizar } from './util.js';
import { distanciaKm } from './regiao.js';

export const FILTRO_VAZIO = { ufs: [], centro: null, raio_km: 0, tipos: [], naturezas: [], fontes: [], riscos: [], preco_min: null, preco_max: null, desconto_min: null, texto: '' };

export function passa(im, f = FILTRO_VAZIO) {
  if (!f) return true;
  if (f.centro && f.raio_km > 0) {
    if (!im.geo) return false;
    if (distanciaKm(f.centro, im.geo) > f.raio_km) return false;
  } else if (f.ufs?.length && !f.ufs.includes(im.uf)) return false;
  if (f.cidade && !f.centro && normalizar(im.cidade) !== normalizar(f.cidade)) return false;
  if (f.tipos?.length && !f.tipos.includes(im.tipo)) return false;
  const nat = im.analise?.natureza || im.natureza;
  if (f.naturezas?.length && !f.naturezas.includes(nat)) return false;
  if (f.fontes?.length && !f.fontes.includes(im.fonte)) return false;
  if (f.riscos?.length && !f.riscos.includes(im.analise?.risco)) return false;
  if (f.preco_min != null && f.preco_min !== '' && (im.preco ?? 0) < Number(f.preco_min)) return false;
  if (f.preco_max != null && f.preco_max !== '' && (im.preco ?? Infinity) > Number(f.preco_max)) return false;
  const desc = im.analise?.desconto_pct ?? im.desconto_pct;
  if (f.desconto_min != null && f.desconto_min !== '' && (desc ?? -1) < Number(f.desconto_min)) return false;
  if (f.texto) {
    const t = normalizar(f.texto);
    if (!normalizar(`${im.titulo} ${im.bairro} ${im.cidade} ${im.descricao || ''} ${im.endereco || ''}`).includes(t)) return false;
  }
  return true;
}

export const ORDENS = {
  prioridade: { nome: 'Prioridade (triagem)', f: (a, b) => (b.analise?.nota ?? 0) - (a.analise?.nota ?? 0) },
  desconto: { nome: 'Maior desconto', f: (a, b) => (b.analise?.desconto_pct ?? -1) - (a.analise?.desconto_pct ?? -1) },
  menor_preco: { nome: 'Menor preço', f: (a, b) => (a.preco ?? Infinity) - (b.preco ?? Infinity) },
  maior_preco: { nome: 'Maior preço', f: (a, b) => (b.preco ?? 0) - (a.preco ?? 0) },
  novos: { nome: 'Mais novos', f: (a, b) => String(b.visto_em || '').localeCompare(String(a.visto_em || '')) },
  data: { nome: 'Data do leilão mais próxima', f: (a, b) => String(proximaData(a) || '9').localeCompare(String(proximaData(b) || '9')) }
};

export function proximaData(im) {
  const hoje = new Date().toISOString().slice(0, 10);
  return Object.values(im.datas || {}).filter(Boolean).map((d) => String(d).slice(0, 10)).filter((d) => d >= hoje).sort()[0] || null;
}
