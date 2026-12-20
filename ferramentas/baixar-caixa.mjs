// Baixa as planilhas oficiais da Caixa (27 estados) pela SUA internet e envia para o repositório do Radar.
// Por que no seu computador: a Caixa recusa acesso automático vindo de servidores na nuvem.
// Uso (Node 22 ou mais novo):
//   GITHUB_TOKEN=github_pat_... node ferramentas/baixar-caixa.mjs            (baixa e envia)
//   node ferramentas/baixar-caixa.mjs --so-baixar                            (só salva em data/entrada/caixa)
//   Opcional: --ufs=SP,RJ,MG   RADAR_REPO=newtonsanches/radar-de-leiloes
// Passo a passo e agendamento semanal no Windows/Mac em docs/CAIXA.md.
import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { UFS } from '../js/util.js';
import { urlLista, lerPlanilhaCaixa, decodificar } from '../js/caixa.js';

globalThis.self ??= globalThis; // a cifra do GitHub (tweetnacl) procura o gerador de números aleatórios em "self.crypto"
const GH = await import('../js/github.js');

const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}`));
const ufs = arg('ufs')?.split('=')[1]?.split(',').map((u) => u.trim().toUpperCase()) || UFS;
const soBaixar = Boolean(arg('so-baixar'));
const pasta = fileURLToPath(new URL('../data/entrada/caixa/', import.meta.url));
await mkdir(pasta, { recursive: true });

const arquivos = []; const datas = {};
for (const uf of ufs) {
  try {
    const r = await fetch(urlLista(uf), { headers: { 'user-agent': 'Mozilla/5.0 (RadarDeLeiloes; uso pessoal)' }, signal: AbortSignal.timeout(90000) });
    if (!r.ok) { console.log(`${uf}: a Caixa respondeu ${r.status}`); continue; }
    const bytes = new Uint8Array(await r.arrayBuffer());
    const { imoveis, avisos } = lerPlanilhaCaixa(decodificar(bytes));
    if (!imoveis.length) { console.log(`${uf}: ${avisos.join(' ') || 'planilha vazia'}`); continue; }
    const nome = `Lista_imoveis_${uf}.csv`;
    await writeFile(join(pasta, nome), bytes);
    arquivos.push({ caminho: `data/entrada/caixa/${nome}`, conteudo: bytes });
    datas[uf] = new Date().toISOString();
    console.log(`${uf}: ${imoveis.length} imóveis`);
  } catch (e) { console.log(`${uf}: falhou (${e.message})`); }
  await new Promise((ok) => setTimeout(ok, 1500)); // uma pausa entre estados, para não sobrecarregar o site
}
await writeFile(join(pasta, 'datas.json'), JSON.stringify(datas));
if (soBaixar || !arquivos.length) { console.log(soBaixar ? 'Arquivos salvos em data/entrada/caixa.' : 'Nada para enviar.'); process.exit(0); }

const token = process.env.GITHUB_TOKEN;
if (!token) { console.log('Sem GITHUB_TOKEN: arquivos salvos só no computador (data/entrada/caixa).'); process.exit(0); }
const cfg = { token, repo: process.env.RADAR_REPO || 'newtonsanches/radar-de-leiloes' };
const atuais = JSON.parse((await GH.lerArquivo(cfg, 'data/entrada/caixa/datas.json')) || '{}');
arquivos.push({ caminho: 'data/entrada/caixa/datas.json', conteudo: JSON.stringify({ ...atuais, ...datas }) });
await GH.gravarArquivos(cfg, arquivos, `Planilhas da Caixa (${Object.keys(datas).length} estados) enviadas do computador`);
console.log('Enviado. O GitHub Actions começa a varredura da Caixa sozinho em seguida.');
