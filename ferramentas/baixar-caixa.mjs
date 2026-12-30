// Coleta da Caixa pelo computador de casa: baixa a lista oficial uma vez por dia e envia ao repositório do Radar.
// Uso (Node 22 ou mais novo, sem "npm install"):
//   node ferramentas/baixar-caixa.mjs --so-baixar     só baixa e mostra quantos imóveis leu (teste, não precisa de token)
//   node ferramentas/baixar-caixa.mjs                 baixa e envia (precisa de GITHUB_TOKEN)
//   Opcional: --ufs=SP,RJ   --de-novo (ignora o limite de uma vez por dia)
// No Windows, ferramentas/instalar-caixa.ps1 agenda tudo e guarda o token protegido. Veja docs/CAIXA.md.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { coletar } from '../coletor/fontes/caixa.mjs';
import { lerPlanilhaCaixa } from '../js/caixa.js';

globalThis.self ??= globalThis; // a cifra do GitHub (tweetnacl) procura o gerador de números aleatórios em "self.crypto"
const GH = await import('../js/github.js');

const arg = (n) => process.argv.find((a) => a === `--${n}` || a.startsWith(`--${n}=`));
const ufs = arg('ufs')?.split('=')[1]?.split(',').map((u) => u.trim().toUpperCase());
const PASTA = process.env.RADAR_CAIXA_PASTA || join(process.env.LOCALAPPDATA || join(homedir(), '.local', 'share'), 'RadarCaixa');
const ARQ_ESTADO = join(PASTA, 'estado.json');
const arquivoUF = (uf) => join(PASTA, 'planilhas', `Lista_imoveis_${uf}.csv`);
const diaLocal = () => new Date().toLocaleDateString('sv-SE'); // aaaa-mm-dd no fuso do computador
const log = (t) => console.log(`${new Date().toLocaleTimeString('pt-BR')} ${t}`);
// Impressão digital só das linhas de imóveis: a data no título muda todo dia e não conta como mudança.
const digital = (texto) => createHash('sha256').update(lerPlanilhaCaixa(texto).imoveis.map((i) => JSON.stringify(i)).sort().join('\n')).digest('hex');

await mkdir(join(PASTA, 'planilhas'), { recursive: true });
// estado: { tentou_em, coleta, datas: { UF: quando baixou }, enviados: { UF: digital }, relatado: quando da última coleta enviada }
const estado = { datas: {}, enviados: {}, ...(await readFile(ARQ_ESTADO, 'utf8').then(JSON.parse).catch(() => ({}))) };
const guardar = () => writeFile(ARQ_ESTADO, JSON.stringify(estado, null, 1));

if (estado.tentou_em === diaLocal() && !arg('de-novo')) {
  log(`Hoje já fui à Caixa (${estado.coleta?.msg || 'sem resultado anotado'}). Não vou de novo, para não ser bloqueado.`);
} else {
  estado.tentou_em = diaLocal();
  await guardar(); // antes de sair: se o programa cair no meio, não repete os pedidos hoje
  const r = await coletar({ ufs, log });
  const quando = new Date().toISOString();
  let total = 0;
  for (const [uf, texto] of Object.entries(r.planilhas)) {
    await writeFile(arquivoUF(uf), texto);
    estado.datas[uf] = quando;
    const { imoveis, avisos } = lerPlanilhaCaixa(texto);
    total += imoveis.length;
    for (const a of avisos) log(`${uf}: ${a}`);
  }
  estado.coleta = { quando, status: r.status, msg: r.msg, imoveis: total };
  await guardar();
  log(`Resultado: ${r.status}. ${r.msg} ${total.toLocaleString('pt-BR')} imóveis lidos.`);
}

if (arg('so-baixar')) { log(`Nada foi enviado. As planilhas estão em ${join(PASTA, 'planilhas')}`); process.exit(estado.coleta?.status === 'ok' ? 0 : 1); }
const token = process.env.GITHUB_TOKEN;
if (!token) { log('Falta o GITHUB_TOKEN: nada foi enviado.'); process.exit(1); }
if (!estado.coleta || estado.relatado === estado.coleta.quando) { log('Nada novo para enviar.'); process.exit(0); }

const arquivos = []; const enviados = {};
for (const uf of Object.keys(estado.datas)) {
  const texto = await readFile(arquivoUF(uf), 'utf8');
  const d = digital(texto);
  if (estado.enviados[uf] !== d) { arquivos.push({ caminho: `data/entrada/caixa/Lista_imoveis_${uf}.csv`, conteudo: texto }); enviados[uf] = d; }
}
const cfg = { token, repo: process.env.RADAR_REPO || 'newtonsanches/radar-de-leiloes' };
log(`Enviando ao Radar (${arquivos.length} estado(s) com mudança)…`);
for (let t = 1; ; t++) {
  try {
    const atuais = JSON.parse((await GH.lerArquivo(cfg, 'data/entrada/caixa/datas.json')) || '{}');
    await GH.gravarArquivos(cfg, [...arquivos,
      { caminho: 'data/entrada/caixa/datas.json', conteudo: JSON.stringify({ ...atuais, ...estado.datas }) },
      { caminho: 'data/entrada/caixa/coleta.json', conteudo: JSON.stringify(estado.coleta) }
    ], `Caixa pelo computador de casa: ${estado.coleta.status}, ${arquivos.length} estado(s) com mudança`);
    break;
  } catch (e) { // a varredura pode ter gravado no mesmo instante: tenta mais uma vez
    log(`O envio falhou: ${e.message}`);
    if (t >= 2) { log('As planilhas ficaram guardadas. O próximo uso envia, sem ir à Caixa de novo hoje.'); process.exit(1); }
    await new Promise((ok) => setTimeout(ok, 5000));
  }
}
Object.assign(estado.enviados, enviados);
estado.relatado = estado.coleta.quando;
await guardar();
log('Enviado. A varredura da Caixa começa sozinha no GitHub.');
