// Funções pequenas usadas pelo app (navegador) e pela varredura (Node 22).

export const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'];

// "São Paulo " -> "sao paulo" (para comparar nomes de cidade sem acento nem caixa)
export function normalizar(t) {
  return String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// "R$ 1.234.567,89" ou "1234567.89" ou 1234.5 -> número (ou null)
export function lerValor(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).replace(/[R$\s\u00a0]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function moeda(n) {
  if (n == null || !Number.isFinite(n)) return '—';
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: n >= 1000 ? 0 : 2 });
}

// Texto sem tags HTML, espaços compactados.
export function semTags(html) {
  return String(html ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}

// Tipo do imóvel a partir de um texto livre.
export function tipoDe(texto) {
  const t = normalizar(texto);
  if (/\bapartamento|\bapto\b|\bflat\b|\bcobertura\b|\bkitnet|\bkitinete/.test(t)) return 'Apartamento';
  if (/\bcasa\b|\bsobrado\b|\bresidencia\b/.test(t)) return 'Casa';
  if (/\bterreno|\blote\b|\bgleba/.test(t)) return 'Terreno';
  if (/\brural|\bfazenda|\bsitio\b|\bchacara/.test(t)) return 'Rural';
  if (/\bsala\b|\bloja\b|\bcomercial|\bpredio|\bgalpao|\bconjunto comercial|\bescritorio|\bagencia\b/.test(t)) return 'Comercial';
  if (/\bvaga\b|\bgaragem\b|\bbox\b/.test(t)) return 'Vaga';
  return 'Outro';
}

// Data "dd/mm/aaaa" (com ou sem hora) -> "aaaa-mm-dd" (ou null)
export function lerData(t) {
  const m = String(t ?? '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) return null;
  return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

export const hoje = () => new Date().toISOString().slice(0, 10);
