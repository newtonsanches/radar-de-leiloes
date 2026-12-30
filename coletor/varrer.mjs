// Varredura do Radar de Leilões. Roda no GitHub Actions (diária ou semanal) ou à mão: node coletor/varrer.mjs
// Opções: --fontes=vendasgov,bb,cehas,caixa,emgea   --sem-ia   --sem-avisos
// Grava em data/: imoveis/UF.json, indice.json, novos.json, relatorio.json, editais/*.txt e ia/*.json
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as vendasgov from './fontes/vendasgov.mjs';
import * as bb from './fontes/bb.mjs';
import * as cehas from './fontes/cehas.mjs';
import * as emgea from './fontes/emgea.mjs';
import { pedir, textoDoPdf } from './rede.mjs';
import { analisarDocumento, provedor, ordemIA } from './ia.mjs';
import { lerConfig, montarAvisos, enviar } from './avisos.mjs';
import { lerPlanilhaCaixa, decodificar, PAGINA_DOWNLOAD } from '../js/caixa.js';
import { analisar } from '../js/analise.js';
import { indiceMunicipios, acharMunicipio } from '../js/regiao.js';
import { UFS, hoje } from '../js/util.js';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const DATA = join(RAIZ, 'data');
const arg = (nome) => process.argv.find((a) => a.startsWith(`--${nome}`));
const listaArg = (nome) => arg(nome)?.split('=')[1]?.split(',').map((s) => s.trim()).filter(Boolean);
const FONTES = listaArg('fontes') || (process.env.RADAR_FONTES ? process.env.RADAR_FONTES.split(',') : ['vendasgov', 'bb', 'cehas', 'caixa', 'emgea']);
const SEM_IA = Boolean(arg('sem-ia'));
const SEM_AVISOS = Boolean(arg('sem-avisos'));
const MAX_DETALHES = Number(process.env.MAX_DETALHES || 600);
const MAX_EDITAIS = Number(process.env.MAX_EDITAIS || 15);
const MAX_IA = Number(process.env.MAX_IA || 40);
// Tempo total reservado para a IA. O GitHub cancela o trabalho aos 45 min sem gravar nada, então a IA para bem antes.
const MINUTOS_IA = Number(process.env.RADAR_IA_MINUTOS || 25);
const DIAS_GUARDAR_SAIU = 30;
const BASE_SITE = process.env.RADAR_SITE || 'https://radar-de-leiloes.web.app/';

const lerJSON = async (arq, padrao) => { try { return JSON.parse(await readFile(arq, 'utf8')); } catch { return padrao; } };
const gravarJSON = (arq, obj) => writeFile(arq, JSON.stringify(obj) + '\n');
const log = (...a) => console.log(...a);

export const NOMES_FONTES = {
  vendasgov: { nome: vendasgov.NOME, site: vendasgov.SITE },
  bb: { nome: bb.NOME, site: bb.SITE },
  cehas: { nome: cehas.NOME, site: cehas.SITE },
  caixa: { nome: 'Caixa (planilha oficial enviada pelo app ou pelo seu computador)', site: PAGINA_DOWNLOAD },
  emgea: { nome: emgea.NOME, site: emgea.SITE }
};

async function carregarAnteriores() {
  const mapa = new Map();
  const pasta = join(DATA, 'imoveis');
  if (!existsSync(pasta)) return mapa;
  for (const arq of await readdir(pasta)) {
    if (!arq.endsWith('.json')) continue;
    const d = await lerJSON(join(pasta, arq), { imoveis: [] });
    for (const im of d.imoveis || []) mapa.set(im.id, im);
  }
  return mapa;
}

// ---------- Fontes ----------
async function doVendasGov(anteriores, rel) {
  const itens = await vendasgov.listar();
  const saida = []; let detalhes = 0;
  for (const item of itens) {
    const id = `vendasgov-${item.id}`;
    const prev = anteriores.get(id);
    const recente = prev?._det_em && (Date.now() - Date.parse(prev._det_em)) < 7 * 864e5 && prev.preco === item.valor;
    if (recente) { saida.push({ ...prev, datas: { ...prev.datas, sessao: item.dataSessao || prev.datas?.sessao } }); continue; }
    let det = null;
    if (detalhes < MAX_DETALHES) {
      try { det = await vendasgov.detalhe(item.id); detalhes++; } catch (e) { rel.avisos.push(`VendasGov ${item.id}: detalhe falhou (${e.message})`); }
    }
    saida.push({ ...vendasgov.converter(item, det), ...(det ? { _det_em: new Date().toISOString() } : {}) });
  }
  rel.detalhes.vendasgov = detalhes;
  return saida;
}

async function doBB(anteriores, rel) {
  const { total, cartoes } = await bb.listar();
  const saida = []; let detalhes = 0;
  for (const c of cartoes) {
    const prev = anteriores.get(`bb-${c.id}`);
    if (prev && prev.preco === c.preco && prev._det_em) { saida.push({ ...prev, modalidade: bb.converter(c).modalidade, datas: { leilao: c.data || null } }); continue; }
    let det = {};
    if (detalhes < MAX_DETALHES) {
      try { det = bb.lerDetalhe(await bb.paginaDetalhe(c.id)); detalhes++; } catch (e) { rel.avisos.push(`BB ${c.id}: detalhe falhou (${e.message})`); }
    }
    saida.push({ ...bb.converter(c, det), ...(det.descricao ? { _det_em: new Date().toISOString() } : {}) });
  }
  rel.detalhes.bb = detalhes;
  if (total && cartoes.length < total) rel.avisos.push(`BB: o site diz ${total} imóveis e foram lidos ${cartoes.length}.`);
  return saida;
}

async function doCehas(rel) {
  const { lotes, regras, encerradas, editais } = await cehas.listar();
  await mkdir(join(DATA, 'editais'), { recursive: true });
  for (const [id, t] of Object.entries(regras)) await writeFile(join(DATA, 'editais', `${id}.txt`), t);
  rel.detalhes.cehas = { editais_vistos: editais, encerradas, lotes_de_imoveis: lotes.length };
  return lotes.map((l) => cehas.converter(l));
}

async function doCaixa(rel) {
  const pasta = join(DATA, 'entrada', 'caixa');
  if (!existsSync(pasta)) return { imoveis: [], ufs: [], planilhas: {} };
  const datas = await lerJSON(join(pasta, 'datas.json'), {});
  const coleta = await lerJSON(join(pasta, 'coleta.json'), null); // como foi a última ida do computador de casa
  const imoveis = []; const ufs = []; const planilhas = {};
  for (const arq of (await readdir(pasta)).filter((a) => /\.csv$/i.test(a)).sort()) {
    const texto = decodificar(await readFile(join(pasta, arq)));
    const { imoveis: lista, avisos, gerada_em } = lerPlanilhaCaixa(texto);
    for (const a of avisos) rel.avisos.push(`Caixa ${arq}: ${a}`);
    const uf = arq.match(/_([A-Z]{2})\.csv$/i)?.[1]?.toUpperCase();
    const ufsDoArquivo = uf && UFS.includes(uf) ? [uf] : [...new Set(lista.map((i) => i.uf))];
    ufs.push(...ufsDoArquivo);
    for (const u of ufsDoArquivo) planilhas[u] = datas[u] || gerada_em || null;
    imoveis.push(...lista.map((i) => ({ ...i, planilha_em: datas[i.uf] || gerada_em || null })));
  }
  rel.detalhes.caixa = { arquivos: ufs.length, imoveis: imoveis.length };
  return { imoveis, ufs: [...new Set(ufs)], planilhas, coleta };
}

// Recado da Caixa na aba Fontes: idade das planilhas e se a coleta de casa falhou.
export function recadoCaixa({ planilhas = {}, coleta } = {}, agora = Date.now()) {
  const br = (iso) => String(iso).slice(0, 10).split('-').reverse().join('/');
  const partes = [];
  const datas = Object.values(planilhas).filter(Boolean).sort();
  if (datas.length) {
    partes.push(`Planilhas de ${Object.keys(planilhas).length} estado(s); a mais antiga é de ${br(datas[0])}.`);
    if (agora - Date.parse(datas[0]) > 4 * 864e5) partes.push('⚠️ Há planilha com mais de 4 dias: imóveis podem já ter sido vendidos. Confira se o computador de casa está ligado.');
  }
  if (coleta && coleta.status !== 'ok') partes.push(`Última coleta do computador (${br(coleta.quando)}): ${coleta.msg}`);
  return partes.join(' ');
}

// ---------- Editais e IA ----------
async function textoDoEdital(im, rel, cont) {
  if (!im.edital_id) return null;
  const arq = join(DATA, 'editais', `${im.edital_id}.txt`);
  if (existsSync(arq)) return readFile(arq, 'utf8');
  if (!im.url_edital || cont.editais >= MAX_EDITAIS) return null;
  cont.editais++;
  try {
    const t = await textoDoPdf(await pedir(im.url_edital, { como: 'bytes', tempo: 90000 }));
    if (!t) { rel.avisos.push(`Edital ${im.edital_id}: não consegui extrair o texto (PDF de imagem ou pdftotext ausente).`); return null; }
    await mkdir(join(DATA, 'editais'), { recursive: true });
    await writeFile(arq, t);
    return t;
  } catch (e) { rel.avisos.push(`Edital ${im.edital_id}: ${e.message}`); return null; }
}

function enxugarAnalise(a) {
  return { ...a, pontos: a.pontos.map(({ explica, ...p }) => p) };
}

// ---------- Principal ----------
export async function varrer() {
  const inicio = new Date();
  const rel = { inicio: inicio.toISOString(), fontes: {}, avisos: [], detalhes: {} };
  const anteriores = await carregarAnteriores();
  const indiceAnt = await lerJSON(join(DATA, 'indice.json'), {});
  const municipios = indiceMunicipios(await lerJSON(join(DATA, 'municipios.json'), { ufs: {} }));
  const porFonte = {};
  const statusFontes = {};
  const marca = (id, status, extra = {}) => { statusFontes[id] = { id, ...NOMES_FONTES[id], status, quando: new Date().toISOString(), ...extra }; };

  const tentar = async (id, fn) => {
    if (!FONTES.includes(id)) {
      const ant = indiceAnt.fontes?.find?.((f) => f.id === id);
      if (ant) statusFontes[id] = ant; else marca(id, 'nao-rodou', { msg: 'ainda não rodou' });
      return;
    }
    try {
      log(`→ ${id}`);
      const r = await fn();
      porFonte[id] = r;
      marca(id, 'ok', { quantos: Array.isArray(r) ? r.length : r.imoveis?.length ?? 0 });
    } catch (e) {
      log(`  ${id} falhou: ${e.message}`);
      marca(id, e.bloqueado ? 'bloqueado' : 'erro', { msg: e.message });
    }
  };

  await tentar('vendasgov', () => doVendasGov(anteriores, rel));
  await tentar('bb', () => doBB(anteriores, rel));
  await tentar('cehas', () => doCehas(rel));
  await tentar('caixa', () => doCaixa(rel));
  let emgeaInfo = indiceAnt.emgea || null; let emgeaMudou = false;
  if (FONTES.includes('emgea')) {
    try {
      const c = await emgea.verificar();
      emgeaMudou = Boolean(emgeaInfo?.texto && c.texto && emgeaInfo.texto !== c.texto);
      emgeaInfo = { ...c, quando: new Date().toISOString() };
      marca('emgea', c.suspenso ? 'suspenso' : 'ok', { msg: c.suspenso ? 'A Emgea informa que as ofertas públicas de imóveis estão suspensas.' : (c.texto || '').slice(0, 200), quantos: 0 });
    } catch (e) { marca('emgea', e.bloqueado ? 'bloqueado' : 'erro', { msg: e.message }); }
  }
  if (statusFontes.cehas?.status === 'ok' && !porFonte.cehas?.length && rel.detalhes.cehas?.editais_vistos?.length) {
    marca('cehas', 'ok', { quantos: 0, msg: `Nenhuma hasta futura publicada. As últimas (${rel.detalhes.cehas.encerradas.map((h) => h + 'ª').join(', ')}) já foram encerradas.` });
  }
  if (statusFontes.caixa?.status === 'ok' && !porFonte.caixa?.imoveis?.length) {
    marca('caixa', 'aguardando', { msg: recadoCaixa(porFonte.caixa) || 'A Caixa recusa acesso automático pela nuvem. Envie a planilha pelo app (Fontes → Caixa) ou rode ferramentas/baixar-caixa.mjs no seu computador.' });
  } else if (statusFontes.caixa?.status === 'ok' && porFonte.caixa) statusFontes.caixa.msg = recadoCaixa(porFonte.caixa);

  // Monta a lista final: o que cada fonte trouxe agora + o que ficou de fontes que falharam.
  const agora = new Map();
  for (const [id, r] of Object.entries(porFonte)) for (const im of (Array.isArray(r) ? r : r.imoveis)) agora.set(im.id, im);
  const hojeStr = hoje();
  const final = new Map(); const novos = [];
  for (const im of agora.values()) {
    const prev = anteriores.get(im.id);
    const geo = im.geo || (() => { const m = acharMunicipio(municipios, im.cidade, im.uf); return m?.lat != null ? { lat: m.lat, lng: m.lng, aprox: true } : null; })();
    const novo = !prev || Boolean(prev.saiu_em);
    const registro = { ...im, geo, visto_em: prev && !prev.saiu_em ? prev.visto_em : hojeStr, atualizado_em: hojeStr };
    if (prev && prev.preco != null && im.preco != null && prev.preco !== im.preco) registro.preco_anterior = prev.preco;
    delete registro.saiu_em;
    final.set(im.id, registro);
    if (novo) novos.push(registro);
  }
  for (const prev of anteriores.values()) {
    if (final.has(prev.id)) continue;
    const fonteRodouBem = statusFontes[prev.fonte]?.status === 'ok' && porFonte[prev.fonte];
    const caixaCobriu = prev.fonte === 'caixa' && porFonte.caixa?.ufs?.includes(prev.uf);
    const saiu = prev.fonte === 'caixa' ? caixaCobriu : fonteRodouBem;
    if (!saiu) { final.set(prev.id, prev); continue; }
    const saiuEm = prev.saiu_em || hojeStr;
    if ((Date.parse(hojeStr) - Date.parse(saiuEm)) / 864e5 <= DIAS_GUARDAR_SAIU) final.set(prev.id, { ...prev, saiu_em: saiuEm });
  }

  // Editais, análise por regras e IA.
  const cont = { editais: 0, ia: 0 };
  const prov = SEM_IA ? null : provedor();
  const inicioIA = Date.now(); const ateIA = inicioIA + MINUTOS_IA * 60000;
  let lidosIA = 0;
  await mkdir(join(DATA, 'ia'), { recursive: true });
  const fila = [...final.values()].filter((im) => !im.saiu_em).sort((a, b) => (a.fonte === 'caixa') - (b.fonte === 'caixa'));
  const textos = new Map();
  for (const im of fila) {
    const edital = await textoDoEdital(im, rel, cont);
    const proprio = im.texto || im.descricao || '';
    const texto = [proprio, edital || ''].filter(Boolean).join('\n\n');
    im.tem_edital_lido = Boolean(edital);
    im.analise = enxugarAnalise(analisar({ ...im, texto: proprio, texto_geral: edital || '' }));
    textos.set(im, texto);
  }

  // A IA lê depois de todos analisados pelas regras, para começar pelos imóveis que mais importam.
  // Duas falhas seguidas em todos os modelos = o problema é da IA, não do imóvel: para por hoje.
  const arquivoIA = (im) => join(DATA, 'ia', `${im.edital_id || im.id}.json`);
  const esgotados = new Set(); let seguidas = 0; let parou = null;
  const semLeitura = prov ? fila.filter((im) => textos.get(im).length >= 400 && !existsSync(arquivoIA(im))).sort(ordemIA) : [];
  for (const im of semLeitura) {
    if (existsSync(arquivoIA(im))) continue; // o mesmo edital já foi lido nesta rodada, por outro imóvel
    if (cont.ia >= MAX_IA) { parou = 'limite de leituras por varredura'; break; }
    if (Date.now() >= ateIA) { parou = 'acabou o tempo reservado'; break; }
    cont.ia++;
    try {
      const r = await analisarDocumento({ titulo: `${im.titulo} – ${im.modalidade}`, texto: textos.get(im), ate: ateIA, esgotados });
      if (r) { await gravarJSON(arquivoIA(im), r); lidosIA++; }
      seguidas = 0;
    } catch (e) {
      if (Date.now() >= ateIA) { parou = 'acabou o tempo reservado'; break; }
      seguidas++;
      rel.avisos.push(`IA (${prov}) em ${im.edital_id || im.id}: ${e.message}`);
      if ([401, 402, 403, 429].includes(e.status)) parou = e.status === 429 ? 'limite de uso atingido' : 'chave recusada ou sem créditos';
      else if (seguidas >= 2) parou = 'a IA está lotada ou fora do ar';
      if (parou) break;
    }
  }
  const leituraIA = prov ? { lidos: lidosIA, faltam: semLeitura.filter((im) => !existsSync(arquivoIA(im))).length, parou } : null;

  for (const im of fila) {
    if (existsSync(arquivoIA(im))) im.ia = await lerJSON(arquivoIA(im), null);
    if (im.ia?.riscos?.some((r) => r.nivel === 'alto')) im.analise.risco_ia = 'vermelho';
    else if (im.ia?.riscos?.some((r) => r.nivel === 'medio')) im.analise.risco_ia = 'amarelo';
    if (im.texto === im.descricao) delete im.texto;
  }

  if (prov) log(`→ IA (${prov}): ${lidosIA} imóvel(is) lido(s) em ${Math.round((Date.now() - inicioIA) / 1000)} s`);

  // Grava por UF.
  await mkdir(join(DATA, 'imoveis'), { recursive: true });
  const porUF = {};
  for (const im of final.values()) (porUF[im.uf && UFS.includes(im.uf) ? im.uf : 'XX'] ||= []).push(im);
  const resumoUF = {};
  for (const uf of [...UFS, 'XX']) {
    const lista = (porUF[uf] || []).sort((a, b) => (b.analise?.nota ?? 0) - (a.analise?.nota ?? 0));
    const arq = join(DATA, 'imoveis', `${uf}.json`);
    if (!lista.length) { if (existsSync(arq)) await gravarJSON(arq, { uf, atualizado_em: hojeStr, imoveis: [] }); continue; }
    const conteudo = JSON.stringify({ uf, atualizado_em: hojeStr, imoveis: lista }) + '\n';
    await writeFile(arq, conteudo);
    resumoUF[uf] = { n: lista.filter((i) => !i.saiu_em).length, kb: Math.round(conteudo.length / 1024) };
  }

  // Avisos no celular.
  const config = SEM_AVISOS ? null : lerConfig();
  let push = { enviados: 0, falhas: [], configurado: Boolean(config) };
  if (config) {
    const avisos = montarAvisos(novos.map((n) => final.get(n.id)), config.filtros, { base: BASE_SITE });
    if (emgeaMudou) avisos.push({ titulo: 'Emgea mudou o aviso de venda de imóveis', corpo: (emgeaInfo?.texto || '').slice(0, 150), url: emgea.SITE, tag: 'emgea' });
    push = { ...push, ...(await enviar(config, avisos)) };
  }

  const ativos = [...final.values()].filter((i) => !i.saiu_em);
  const indice = {
    atualizado_em: new Date().toISOString(),
    total: ativos.length,
    por_uf: resumoUF,
    por_fonte: Object.fromEntries(Object.keys(NOMES_FONTES).map((f) => [f, ativos.filter((i) => i.fonte === f).length])),
    fontes: Object.values(statusFontes),
    emgea: emgeaInfo,
    ia: prov ? { provedor: prov, analisados_agora: lidosIA, ...leituraIA } : null,
    caixa_datas: porFonte.caixa?.planilhas || indiceAnt.caixa_datas || {},
    caixa_ufs: [...new Set(ativos.filter((i) => i.fonte === 'caixa').map((i) => i.uf))].sort()
  };
  await gravarJSON(join(DATA, 'indice.json'), indice);
  await gravarJSON(join(DATA, 'novos.json'), { em: hojeStr, ids: novos.map((n) => n.id) });
  rel.ia = leituraIA;
  rel.fim = new Date().toISOString();
  rel.fontes = statusFontes; rel.novos = novos.length; rel.total = ativos.length; rel.push = push; rel.editais_baixados = cont.editais;
  await gravarJSON(join(DATA, 'relatorio.json'), rel);
  log(`Total ${ativos.length} imóveis ativos, ${novos.length} novos. Avisos enviados: ${push.enviados}.`);
  for (const f of Object.values(statusFontes)) log(`  ${f.id}: ${f.status}${f.quantos != null ? ' (' + f.quantos + ')' : ''}${f.msg ? ' – ' + f.msg : ''}`);
  return { indice, rel };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  varrer().catch((e) => { console.error(e); process.exit(1); });
}
