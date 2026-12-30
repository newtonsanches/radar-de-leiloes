// Segunda opinião por IA sobre o edital (opcional). Usa a chave que existir nos segredos do repositório:
// GEMINI_API_KEY (escolhida pelo usuário), ANTHROPIC_API_KEY ou OPENAI_API_KEY. RADAR_IA escolhe quando houver mais de uma.
// A IA só pode citar o que está no texto: cada risco vem com o trecho copiado do edital, e o app mostra isso.
import { perguntarComReserva, PROVEDORES } from '../js/ia.js';
import { proximaData } from '../js/filtros.js';
import { SISTEMA_IA, SCHEMA_IA, validarIA } from '../js/analise-ia.js';

const CHAVES = { gemini: ['GEMINI_API_KEY'], claude: ['ANTHROPIC_API_KEY'], openai: ['OPENAI_API_KEY'] };
const chaveDe = (p) => (CHAVES[p] || []).map((n) => process.env[n]).find(Boolean);

export function provedor() {
  const pedido = process.env.RADAR_IA;
  if (pedido && CHAVES[pedido]) return chaveDe(pedido) ? pedido : null;
  return ['gemini', 'claude', 'openai'].find((p) => chaveDe(p)) || null;
}

// Ordem de leitura da IA: primeiro os sem alerta vermelho; entre eles, a data mais próxima; depois, a melhor nota.
export function ordemIA(a, b) {
  const vermelho = (im) => (im.analise?.risco === 'vermelho' ? 1 : 0);
  return vermelho(a) - vermelho(b) || (proximaData(a) || '9').localeCompare(proximaData(b) || '9') || (b.analise?.nota ?? 0) - (a.analise?.nota ?? 0);
}

let fetchDeTeste = null; let opcoesDeTeste = {};
export function usarFetchDeTeste(f, opcoes = {}) { fetchDeTeste = f; opcoesDeTeste = opcoes; }

// Espera máxima por resposta na varredura (as que dão certo costumam levar bem menos).
const TEMPO_RESPOSTA_MS = Number(process.env.RADAR_IA_ESPERA_MS || 90000);

// `ate`: hora (em ms) em que acaba o tempo reservado para a IA nesta varredura.
export async function analisarDocumento({ titulo, texto, ate, esgotados }) {
  const p = provedor();
  if (!p) return null;
  const modelo = process.env.RADAR_MODELO || PROVEDORES[p].modeloPadrao;
  const corte = 60000;
  const usuario = `IMÓVEL / EDITAL: ${titulo}\n\nTEXTO (${texto.length > corte ? 'cortado nos primeiros ' + corte + ' caracteres' : 'completo'}):\n${texto.slice(0, corte)}`;
  // Modelo lotado: tenta de novo depois de 5 s e 15 s e, se seguir lotado, usa o próximo modelo da lista.
  const r = await perguntarComReserva({ provedor: p, chave: chaveDe(p), modelo, tempoMs: TEMPO_RESPOSTA_MS, ...(fetchDeTeste ? { f: fetchDeTeste } : {}) },
    { sistema: SISTEMA_IA, usuario, schema: SCHEMA_IA, maxTokens: 6000 }, { ate, esgotados, ...opcoesDeTeste });
  const v = validarIA(r.json, texto);
  return v ? { ...v, provedor: p, modelo: r.modelo, em: new Date().toISOString() } : null;
}
