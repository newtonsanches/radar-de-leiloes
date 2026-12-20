// Instruções e formato da análise por IA (mesmas para a varredura e para o botão "Analisar com IA" no app).
import { normalizar } from './util.js';

export const SISTEMA_IA = `Você faz a TRIAGEM de imóveis em leilão no Brasil para um app pessoal. Não é parecer jurídico.
Regras:
1. Use SOMENTE o texto fornecido (anúncio e edital). Não complete com suposições. Se o texto não diz, responda "nao_informado".
2. Cada risco precisa de "trecho": uma frase COPIADA do texto, palavra por palavra, que sustenta o risco. Sem trecho, não liste o risco.
3. natureza: "judicial" (venda em processo: penhora, execução, hasta), "extrajudicial" (banco retomou por alienação fiduciária, Lei 9.514/97, sem processo) ou "dono" (o banco ou o governo já é dono e vende: venda direta, licitação, leilão de imóvel próprio).
4. nivel do risco: "alto" (pode impedir a posse ou anular a compra: ocupado, invadido, ação judicial sobre o imóvel), "medio" (custa dinheiro ou tempo: dívidas que passam ao comprador, regularização, preferência de terceiros), "info" (para saber).
5. Cláusulas genéricas ("eventuais ações", "no estado em que se encontra") são "medio" ou "info", nunca "alto".
6. Português do Brasil, frases curtas e didáticas, para quem nunca comprou em leilão.`;

const enumInfo = (extra = []) => ({ type: 'string', enum: ['sim', 'nao', 'nao_informado', ...extra] });
export const SCHEMA_IA = {
  type: 'object', additionalProperties: false,
  required: ['natureza', 'resumo', 'ocupacao', 'condominio_atrasado_paga', 'iptu_atrasado_paga', 'aceita_financiamento', 'comissao_leiloeiro_pct', 'datas', 'riscos', 'vale_seguir'],
  properties: {
    natureza: { type: 'string', enum: ['judicial', 'extrajudicial', 'dono'] },
    resumo: { type: 'string', description: 'Duas ou três frases.' },
    ocupacao: { type: 'string', enum: ['ocupado', 'desocupado', 'nao_informado'] },
    condominio_atrasado_paga: { type: 'string', enum: ['comprador', 'vendedor', 'sai_do_lance', 'nao_informado'] },
    iptu_atrasado_paga: { type: 'string', enum: ['comprador', 'vendedor', 'sai_do_lance', 'nao_informado'] },
    aceita_financiamento: enumInfo(),
    comissao_leiloeiro_pct: { type: 'number', description: '0 se não houver ou não informado.' },
    datas: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['evento', 'data'], properties: { evento: { type: 'string' }, data: { type: 'string', description: 'AAAA-MM-DD' } } } },
    riscos: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['nivel', 'titulo', 'explica', 'trecho'],
        properties: { nivel: { type: 'string', enum: ['alto', 'medio', 'info'] }, titulo: { type: 'string' }, explica: { type: 'string' }, trecho: { type: 'string' } } }
    },
    vale_seguir: { type: 'string', enum: ['sim', 'com_cuidado', 'nao', 'falta_informacao'] }
  }
};

// Confere a resposta: descarta riscos cujo trecho não está no texto (a IA não pode inventar).
export function validarIA(j, texto) {
  if (!j || typeof j !== 'object') return null;
  const base = normalizar(texto);
  const noTexto = (t) => {
    const n = normalizar(t);
    if (n.length < 12) return false;
    if (base.includes(n)) return true;
    // tolera pequenas diferenças: 80% das palavras em sequência curta
    const pal = n.split(' ');
    const meio = pal.slice(0, Math.max(4, Math.floor(pal.length * 0.6))).join(' ');
    return base.includes(meio);
  };
  const riscos = (Array.isArray(j.riscos) ? j.riscos : [])
    .filter((r) => r && ['alto', 'medio', 'info'].includes(r.nivel) && typeof r.titulo === 'string' && typeof r.trecho === 'string')
    .map((r) => ({ nivel: r.nivel, titulo: r.titulo.slice(0, 120), explica: String(r.explica || '').slice(0, 400), trecho: r.trecho.slice(0, 300), conferido: noTexto(r.trecho) }))
    .slice(0, 12);
  const descartados = riscos.filter((r) => !r.conferido).length;
  const um = (v, ok, pad = 'nao_informado') => (ok.includes(v) ? v : pad);
  return {
    natureza: um(j.natureza, ['judicial', 'extrajudicial', 'dono'], null),
    resumo: String(j.resumo || '').slice(0, 700),
    ocupacao: um(j.ocupacao, ['ocupado', 'desocupado', 'nao_informado']),
    condominio_atrasado_paga: um(j.condominio_atrasado_paga, ['comprador', 'vendedor', 'sai_do_lance', 'nao_informado']),
    iptu_atrasado_paga: um(j.iptu_atrasado_paga, ['comprador', 'vendedor', 'sai_do_lance', 'nao_informado']),
    aceita_financiamento: um(j.aceita_financiamento, ['sim', 'nao', 'nao_informado']),
    comissao_leiloeiro_pct: Number(j.comissao_leiloeiro_pct) > 0 && Number(j.comissao_leiloeiro_pct) <= 10 ? Number(j.comissao_leiloeiro_pct) : null,
    datas: (Array.isArray(j.datas) ? j.datas : []).filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(d.data)).slice(0, 6).map((d) => ({ evento: String(d.evento).slice(0, 80), data: d.data })),
    riscos: riscos.filter((r) => r.conferido).map(({ conferido, ...r }) => r),
    riscos_descartados: descartados,
    vale_seguir: um(j.vale_seguir, ['sim', 'com_cuidado', 'nao', 'falta_informacao'], 'falta_informacao')
  };
}

export const ROTULOS_IA = {
  ocupacao: { ocupado: 'Ocupado', desocupado: 'Desocupado', nao_informado: 'Não informado' },
  paga: { comprador: 'Você (comprador)', vendedor: 'O vendedor', sai_do_lance: 'Sai do valor do lance', nao_informado: 'Não informado' },
  sim: { sim: 'Sim', nao: 'Não', nao_informado: 'Não informado' },
  vale: { sim: 'Vale seguir', com_cuidado: 'Seguir com cuidado', nao: 'Não vale', falta_informacao: 'Falta informação' }
};
