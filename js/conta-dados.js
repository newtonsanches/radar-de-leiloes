// O que vai para a conta (Firestore) e como juntar com o que já está no aparelho. Sem navegador: roda também nos testes.
// Vão só: funil (favoritos, etapas, notas, checklist, custos, análise de IA que a pessoa pediu), filtros e percentuais de custo.
// NUNCA vão: chave de IA, token do GitHub, chaves dos avisos, planilhas da Caixa.

export const LIMITE_FUNIL = 500;

// Retrato do imóvel guardado no funil: só o necessário para mostrar o cartão (sem os trechos longos da análise).
function retratoLeve(foto) {
  if (!foto) return foto;
  const { analise, ...resto } = foto;
  return { ...resto, analise: analise ? { risco: analise.risco, nota: analise.nota, natureza: analise.natureza, desconto_pct: analise.desconto_pct } : undefined };
}

const limpar = (o) => JSON.parse(JSON.stringify(o ?? null)); // tira undefined (o Firestore recusa)

export function paraNuvem({ email, funil = {}, filtro = {}, custos = {} }) {
  const itens = Object.entries(funil)
    .sort(([, a], [, b]) => String(b.em || '').localeCompare(String(a.em || '')))
    .slice(0, LIMITE_FUNIL)
    .map(([id, f]) => [id, { ...f, foto: retratoLeve(f.foto) }]);
  const { so_novos, ...filtroGuardado } = filtro;
  return limpar({ email: String(email || '').toLowerCase(), funil: Object.fromEntries(itens), filtro: filtroGuardado, custos, atualizadoEm: new Date().toISOString() });
}

// Junta funil do aparelho com o da conta: em cada imóvel vale a versão mais recente (campo "em").
export function mesclarFunil(local = {}, nuvem = {}) {
  const out = { ...nuvem };
  for (const [id, f] of Object.entries(local)) {
    const n = nuvem[id];
    if (!n || String(f.em || '') > String(n.em || '')) out[id] = f;
  }
  return out;
}

// Quantos itens do aparelho a conta ainda não tem (ou tem em versão mais velha): decide se vale perguntar.
export function soNoAparelho(local = {}, nuvem = {}) {
  return Object.entries(local).filter(([id, f]) => !nuvem[id] || String(f.em || '') > String(nuvem[id].em || '')).length;
}
