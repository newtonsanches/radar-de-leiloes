// Acesso à rede da varredura: identificação honesta, pausa entre pedidos, tempo limite e novas tentativas.
// Não tenta contornar bloqueio: se o site recusar (403/429), a fonte é marcada como "bloqueada" no relatório.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const AGENTE = 'RadarDeLeiloes/1.0 (app pessoal; varredura semanal de fontes oficiais)';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let ultimo = 0;
const PAUSA_MS = Number(process.env.RADAR_PAUSA_MS || 700);

export class ErroFonte extends Error {
  constructor(msg, { status, bloqueado } = {}) { super(msg); this.status = status; this.bloqueado = Boolean(bloqueado); }
}

let fetchDeTeste = null;
export function usarFetchDeTeste(f) { fetchDeTeste = f; }

export async function pedir(url, { metodo = 'GET', corpo, cabecalhos = {}, tentativas = 3, tempo = 45000, como = 'texto' } = {}) {
  const f = fetchDeTeste || fetch;
  let erro;
  for (let t = 1; t <= tentativas; t++) {
    const falta = ultimo + PAUSA_MS - Date.now();
    if (falta > 0 && !fetchDeTeste) await espera(falta);
    ultimo = Date.now();
    try {
      const r = await f(url, {
        method: metodo, body: corpo, signal: AbortSignal.timeout(tempo),
        headers: { 'user-agent': AGENTE, accept: '*/*', 'accept-language': 'pt-BR,pt;q=0.9', ...cabecalhos }
      });
      if (r.status === 403 || r.status === 429) throw new ErroFonte(`o site recusou o acesso (${r.status})`, { status: r.status, bloqueado: true });
      if (r.status === 204) return como === 'json' ? null : '';
      if (!r.ok) throw new ErroFonte(`erro ${r.status}`, { status: r.status });
      if (como === 'json') return await r.json();
      if (como === 'bytes') return new Uint8Array(await r.arrayBuffer());
      return await r.text();
    } catch (e) {
      erro = e;
      if (e.bloqueado || (e.status && e.status < 500)) break;
      if (t < tentativas && !fetchDeTeste) await espera(1500 * t);
    }
  }
  throw erro instanceof ErroFonte ? erro : new ErroFonte(erro?.name === 'TimeoutError' ? 'o site não respondeu a tempo' : `sem conexão (${erro?.message})`);
}

// Texto de um PDF (edital) com o pdftotext (pacote poppler-utils). Sem ele, devolve null.
export async function textoDoPdf(bytes) {
  const pasta = await mkdtemp(join(tmpdir(), 'edital-'));
  try {
    const arq = join(pasta, 'e.pdf');
    await writeFile(arq, bytes);
    const { stdout } = await promisify(execFile)('pdftotext', ['-layout', '-enc', 'UTF-8', arq, '-'], { maxBuffer: 40 * 1024 * 1024, timeout: 60000 });
    return stdout.replace(/\f/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  } catch {
    return null;
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
}
