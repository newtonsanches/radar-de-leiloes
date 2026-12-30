// Caixa: baixa a lista oficial pelo computador de casa (a Caixa recusa servidores na nuvem).
// Poucos pedidos: primeiro o arquivo único do Brasil; só se ele não existir, um arquivo por estado.
// Recusa (403/429) ou página de "não sou robô": para na hora. Não insiste e não disfarça quem é.
import { pedir as pedirPadrao } from '../rede.mjs';
import { UFS } from '../../js/util.js';
import { URL_GERAL, urlLista, lerPlanilhaCaixa, separarPorUF, decodificar, pareceBloqueio } from '../../js/caixa.js';

const PAUSA_ESTADOS_MS = 3000;
const MIN_UFS_GERAL = 20; // arquivo "geral" com menos estados que isso está incompleto
const dormirPadrao = (ms) => new Promise((ok) => setTimeout(ok, ms));

class Bloqueio extends Error {}

async function baixar(url, pedir) {
  let bytes;
  try { bytes = await pedir(url, { como: 'bytes', tentativas: 1, tempo: 120000 }); } catch (e) {
    if (e.bloqueado) throw new Bloqueio(`a Caixa recusou o acesso (${e.status}).`);
    throw e;
  }
  const texto = decodificar(bytes);
  if (pareceBloqueio(texto)) throw new Bloqueio('a Caixa mostrou uma página de verificação no lugar da planilha.');
  const { imoveis, avisos } = lerPlanilhaCaixa(texto);
  if (!imoveis.length) throw new Error(avisos[0] || 'planilha vazia');
  return texto;
}

// Devolve { status: 'ok' | 'parcial' | 'bloqueado' | 'erro', msg, planilhas: { UF: texto } }. Nunca lança.
// `ufs`: só estes estados (usa os arquivos por estado, sem o geral).
export async function coletar({ ufs, pedir = pedirPadrao, dormir = dormirPadrao, log = () => {} } = {}) {
  const planilhas = {};
  const parar = (e) => ({ status: 'bloqueado', msg: `${e.message} Parei e só tento de novo amanhã.`, planilhas });
  if (!ufs) {
    log('Buscando a lista do Brasil inteiro (1 arquivo)…');
    try {
      const partes = separarPorUF(await baixar(URL_GERAL, pedir));
      const n = Object.keys(partes).length;
      if (n >= MIN_UFS_GERAL) return { status: 'ok', msg: `${n} estados em 1 arquivo.`, planilhas: partes };
      log(`O arquivo único veio só com ${n} estado(s). Vou buscar um por estado.`);
    } catch (e) {
      if (e instanceof Bloqueio) return parar(e);
      log(`O arquivo único não serviu (${e.message}). Vou buscar um por estado.`);
    }
  }
  const lista = ufs || UFS; const falhas = []; let seguidas = 0;
  for (const [i, uf] of lista.entries()) {
    await dormir(PAUSA_ESTADOS_MS);
    log(`${i + 1} de ${lista.length}: buscando ${uf}…`);
    try {
      planilhas[uf] = await baixar(urlLista(uf), pedir);
      seguidas = 0;
    } catch (e) {
      if (e instanceof Bloqueio) return parar(e);
      falhas.push(uf); log(`${uf}: ${e.message}`);
      if (++seguidas >= 3) break; // sem internet ou site fora do ar: não adianta insistir
    }
  }
  const n = Object.keys(planilhas).length;
  if (n === lista.length) return { status: 'ok', msg: `${n} estado(s).`, planilhas };
  return { status: n ? 'parcial' : 'erro', msg: `vieram ${n} de ${lista.length} estado(s); falhou em ${falhas.join(', ')}${seguidas >= 3 ? ' e parei' : ''}.`, planilhas };
}
