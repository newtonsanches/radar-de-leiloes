// Radar de Leilões: app (PWA). Os dados vêm de data/ (gravados pela varredura) e do que você envia (planilha da Caixa).
// O funil, as notas e os ajustes ficam neste aparelho e, com login Google (só no endereço do Firebase), também na conta.
// Chaves de IA, token do GitHub e avisos ficam SEMPRE só no aparelho.
import { UFS, moeda, normalizar } from './util.js';
import { NATUREZAS, RISCOS, NIVEIS, analisar, custos, CUSTOS_PADRAO, proximosPassos, explicacao } from './analise.js';
import { SISTEMA_IA, SCHEMA_IA, validarIA, ROTULOS_IA } from './analise-ia.js';
import { PROVEDORES, perguntarComReserva, testarChave } from './ia.js';
import { indiceMunicipios, acharMunicipio, ufsNoRaio } from './regiao.js';
import { passa, ORDENS, proximaData, FILTRO_VAZIO } from './filtros.js';
import { lerPlanilhaCaixa, separarPorUF, decodificar, PAGINA_DOWNLOAD } from './caixa.js';
import * as GH from './github.js';
import * as Avisos from './avisos.js';
import * as Conta from './conta.js';
import { mesclarFunil, soNoAparelho } from './conta-dados.js';
import { buscarJSON, acompanhar, htmlBusca } from './comum/busca.js';

// No Firebase (radar-de-leiloes.web.app) os dados da varredura continuam vindo do GitHub Pages, que a varredura atualiza.
const NO_FIREBASE = /\.(web\.app|firebaseapp\.com)$/.test(location.hostname);
const DADOS = NO_FIREBASE ? 'https://newtonsanches.github.io/radar-de-leiloes/' : '';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const link = (url, texto) => (url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(texto || url)}</a>` : esc(texto || ''));
const dataBR = (d) => { if (!d) return ''; const s = String(d); const [a, m, dia] = s.slice(0, 10).split('-'); return dia ? `${dia}/${m}/${a}${s.length > 10 && s.slice(11, 16) !== '00:00' ? ' ' + s.slice(11, 16) : ''}` : s; };

const FONTES = { caixa: 'Caixa', vendasgov: 'União (VendasGov)', bb: 'Banco do Brasil', cehas: 'Justiça Federal SP', emgea: 'Emgea' };
const TIPOS = ['Apartamento', 'Casa', 'Terreno', 'Comercial', 'Rural', 'Vaga', 'Outro'];
export const ETAPAS = [
  ['interesse', '⭐ Interessante'], ['edital', '📄 Lendo o edital'], ['matricula', '🏛️ Matrícula e débitos'],
  ['visita', '🚶 Visita'], ['lance', '💰 Lance / proposta'], ['ganhou', '🏆 Arrematado'], ['descartado', '🗑️ Descartado']
];

// ---------- Guardar no aparelho ----------
const guardar = (k, v) => localStorage.setItem('rl-' + k, JSON.stringify(v));
const ler = (k, p) => { try { return JSON.parse(localStorage.getItem('rl-' + k)) ?? p; } catch { return p; } };

const idb = {
  abrir: () => new Promise((ok, erro) => { const r = indexedDB.open('radar-leiloes', 1); r.onupgradeneeded = () => r.result.createObjectStore('caixa'); r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); }),
  async todos() { const db = await this.abrir(); return new Promise((ok) => { const out = {}; const c = db.transaction('caixa').objectStore('caixa').openCursor(); c.onsuccess = () => { const x = c.result; if (x) { out[x.key] = x.value; x.continue(); } else ok(out); }; c.onerror = () => ok(out); }); },
  async por(uf, valor) { const db = await this.abrir(); return new Promise((ok) => { const t = db.transaction('caixa', 'readwrite'); t.objectStore('caixa').put(valor, uf); t.oncomplete = ok; }); },
  async apagar(uf) { const db = await this.abrir(); return new Promise((ok) => { const t = db.transaction('caixa', 'readwrite'); t.objectStore('caixa').delete(uf); t.oncomplete = ok; }); }
};

const E = {
  indice: null, municipios: null, mun: null, novos: new Set(), usuario: null,
  falhas: new Set(), erroIndice: null, // o que não deu para baixar
  dados: new Map(), // uf -> imoveis (da varredura)
  locais: {},       // uf -> { imoveis, em } (planilha da Caixa enviada neste aparelho)
  filtro: { ...FILTRO_VAZIO, modo: 'brasil', ordem: 'prioridade', so_novos: false, ...ler('filtro', {}) },
  funil: ler('funil', {}),
  cfg: { ia: ler('ia', {}), github: { repo: 'newtonsanches/radar-de-leiloes', ...ler('github', {}) }, custos: { ...CUSTOS_PADRAO, ...ler('custos', {}) }, avisos: ler('avisos', null) },
  mostrando: 40, listaAtual: []
};

function toast(msg, ms = 4000) { const t = $('#aviso'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ms); }

// ---------- Dados ----------
function ufsNecessarias() {
  const f = E.filtro;
  if (f.modo === 'ufs' && f.ufs.length) return f.ufs;
  if ((f.modo === 'cidade' || f.modo === 'raio') && f.centro) return f.modo === 'raio' ? ufsNoRaio(E.municipios, f.centro, f.raio_km) : [f.centro.uf];
  return [...UFS, 'XX'];
}

// Estado que falha ao baixar NÃO conta como estado sem imóveis: fica em E.falhas, a tela avisa e dá para tentar de novo.
const baixando = new Map(); // uf -> download em andamento (dois filtros seguidos não baixam o mesmo arquivo duas vezes)
const buscas = new Set();
const BOTAO_BUSCA = '<button type="button" class="bt-sec" id="btTentar">Tentar de novo</button>';

function mostrarBusca(html) { $('#busca').hidden = !html; $('#busca').innerHTML = html; }

function baixarUF(uf, sinal) {
  const p = buscarJSON(`${DADOS}data/imoveis/${uf}.json`, { tempo: 90000, sinal })
    .then((d) => { E.dados.set(uf, d.imoveis || []); E.falhas.delete(uf); }, (e) => { if (!e.cancelada) E.falhas.add(uf); })
    .finally(() => { if (baixando.get(uf) === p) baixando.delete(uf); });
  baixando.set(uf, p);
  return p;
}

async function carregarUFs(ufs) {
  const faltam = ufs.filter((uf) => !E.dados.has(uf) && E.indice?.por_uf?.[uf]);
  if (!faltam.length) return;
  const kb = faltam.reduce((s, uf) => s + (E.indice?.por_uf?.[uf]?.kb || 0), 0);
  const tamanho = kb ? ` (~${kb > 1024 ? (kb / 1024).toFixed(1) + ' MB' : kb + ' KB'})` : '';
  $('#contagem').textContent = '';
  const busca = acompanhar({ texto: `Baixando imóveis de ${faltam.length === 1 ? faltam[0] : faltam.length + ' estados'}${tamanho}`, total: faltam.length, desenhar: (b) => mostrarBusca(htmlBusca(b, BOTAO_BUSCA)) });
  buscas.add(busca);
  await Promise.all(faltam.map((uf) => (baixando.get(uf) || baixarUF(uf, busca.sinal)).then(() => busca.avancar())));
  busca.fim(); buscas.delete(busca);
  if (!buscas.size) mostrarBusca('');
}

async function carregarIndice() {
  const busca = acompanhar({ texto: 'Buscando a última varredura', desenhar: (b) => mostrarBusca(htmlBusca(b, BOTAO_BUSCA)) });
  buscas.add(busca);
  try {
    const [indice, novos] = await Promise.all(['indice', 'novos'].map((n) => buscarJSON(`${DADOS}data/${n}.json`, { sinal: busca.sinal })));
    E.indice = indice; E.novos = new Set(novos.ids); E.erroIndice = null;
  } catch (e) {
    if (e.cancelada) return false;
    E.erroIndice = e.message;
  } finally { busca.fim(); buscas.delete(busca); }
  mostrarBusca('');
  const at = E.indice?.atualizado_em;
  $('#atualizado').textContent = at ? `varredura de ${dataBR(at.slice(0, 10))}` : 'não consegui buscar a varredura';
  return true;
}

async function tentarDeNovo() {
  for (const b of buscas) b.cancelar();
  buscas.clear(); baixando.clear();
  if (!E.indice?.por_uf && !(await carregarIndice())) return;
  if (E.erroIndice && E.indice?.por_uf) await carregarIndice();
  await aplicar();
}

// O que faltou baixar para os filtros atuais (null = nada faltou).
function faltouBaixar() {
  if (E.erroIndice) return `Não consegui buscar a última varredura: ${E.erroIndice}.`;
  const ufs = ufsNecessarias().filter((uf) => E.falhas.has(uf));
  return ufs.length ? `Não consegui baixar: ${ufs.join(', ')}. A lista abaixo está sem os imóveis ${ufs.length === 1 ? 'desse estado' : 'desses estados'}.` : null;
}

function todosImoveis() {
  const mapa = new Map();
  for (const lista of E.dados.values()) for (const im of lista) mapa.set(im.id, im);
  // Planilhas da Caixa enviadas neste aparelho substituem a Caixa daquela UF, enquanto forem mais novas que a da varredura.
  for (const [uf, v] of Object.entries(E.locais)) {
    if (Date.parse(E.indice?.caixa_datas?.[uf]) > Date.parse(v.em)) continue;
    for (const [id, im] of mapa) if (im.fonte === 'caixa' && im.uf === uf) mapa.delete(id);
    for (const im of v.imoveis) mapa.set(im.id, im);
  }
  return [...mapa.values()];
}

function prepararLocal(im) {
  const m = acharMunicipio(E.mun, im.cidade, im.uf);
  const a = analisar(im);
  return { ...im, geo: m?.lat != null ? { lat: m.lat, lng: m.lng, aprox: true } : null, analise: { ...a, pontos: a.pontos.map(({ explica, ...p }) => p) }, local: true };
}

// ---------- Filtros ----------
function chips(el, opcoes, selecionados, aoMudar) {
  el.innerHTML = opcoes.map(([v, t]) => `<button type="button" class="chip${selecionados.includes(v) ? ' sel' : ''}" data-v="${esc(v)}">${esc(t)}</button>`).join('');
  el.onclick = (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    const v = b.dataset.v; const i = selecionados.indexOf(v);
    if (i >= 0) selecionados.splice(i, 1); else selecionados.push(v);
    b.classList.toggle('sel'); aoMudar();
  };
}

function montarFiltros() {
  const f = E.filtro;
  f.raio_km ||= 50;
  $('#fModo').value = f.modo;
  chips($('#blocoUfs'), UFS.map((u) => [u, u]), f.ufs, aplicar);
  chips($('#fTipos'), TIPOS.map((t) => [t, t]), f.tipos, aplicar);
  chips($('#fNaturezas'), Object.entries(NATUREZAS).map(([k, v]) => [k, v.nome]), f.naturezas, aplicar);
  chips($('#fRiscos'), Object.entries(RISCOS).map(([k, v]) => [k, `${v.emoji} ${v.nome}`]), f.riscos, aplicar);
  chips($('#fFontes'), Object.entries(FONTES).filter(([k]) => k !== 'emgea').map(([k, v]) => [k, v]), f.fontes, aplicar);
  $('#fOrdem').innerHTML = Object.entries(ORDENS).map(([k, o]) => `<option value="${k}">${o.nome}</option>`).join('');
  $('#fOrdem').value = f.ordem;
  $('#fPrecoMin').value = f.preco_min ?? ''; $('#fPrecoMax').value = f.preco_max ?? ''; $('#fDesconto').value = f.desconto_min ?? '';
  $('#fTexto').value = f.texto || ''; $('#fNovos').checked = Boolean(f.so_novos);
  $('#fRaio').value = f.raio_km || 50; $('#valorRaio').textContent = $('#fRaio').value;
  $('#fCidade').value = f.centro ? `${f.centro.nome} (${f.centro.uf})` : '';
  const dl = []; for (const [uf, l] of Object.entries(E.municipios.ufs)) for (const [n] of l) dl.push(`<option value="${esc(n)} (${uf})">`);
  $('#listaCidades').innerHTML = dl.join('');
  mostrarBlocos();

  $('#fModo').onchange = () => { f.modo = $('#fModo').value; mostrarBlocos(); aplicar(); };
  $('#fCidade').onchange = () => {
    const m = $('#fCidade').value.match(/^(.*)\s+\(([A-Z]{2})\)$/);
    const mun = m && acharMunicipio(E.mun, m[1], m[2]);
    f.centro = mun ? { nome: mun.nome, uf: mun.uf, lat: mun.lat, lng: mun.lng } : null;
    if (!mun) toast('Escolha a cidade na lista (ex.: Campinas (SP)).');
    aplicar();
  };
  $('#fRaio').oninput = () => { $('#valorRaio').textContent = $('#fRaio').value; };
  $('#fRaio').onchange = () => { f.raio_km = Number($('#fRaio').value); aplicar(); };
  const num = (id, k) => { $(id).onchange = () => { const v = $(id).value; f[k] = v === '' ? null : Number(v); aplicar(); }; };
  num('#fPrecoMin', 'preco_min'); num('#fPrecoMax', 'preco_max'); num('#fDesconto', 'desconto_min');
  $('#fTexto').onchange = () => { f.texto = $('#fTexto').value.trim(); aplicar(); };
  $('#fOrdem').onchange = () => { f.ordem = $('#fOrdem').value; aplicar(); };
  $('#fNovos').onchange = () => { f.so_novos = $('#fNovos').checked; aplicar(); };
  $('#btLimpar').onclick = () => { Object.assign(f, { ...FILTRO_VAZIO, ufs: [], tipos: [], naturezas: [], fontes: [], riscos: [], modo: 'brasil', ordem: 'prioridade', so_novos: false }); montarFiltros(); aplicar(); };
  $('#btAvisoFiltros').onclick = () => ligarAvisos();
}

function mostrarBlocos() {
  const m = E.filtro.modo;
  $('#blocoUfs').hidden = m !== 'ufs';
  $('#blocoCidade').hidden = !(m === 'cidade' || m === 'raio');
  $('#blocoRaio').hidden = m !== 'raio';
}

// O filtro que vale para a lista e para os avisos (só o que importa, sem o modo da tela).
function filtroEfetivo() {
  const f = E.filtro;
  return {
    ...FILTRO_VAZIO, tipos: f.tipos, naturezas: f.naturezas, fontes: f.fontes, riscos: f.riscos,
    preco_min: f.preco_min, preco_max: f.preco_max, desconto_min: f.desconto_min, texto: f.texto,
    ufs: f.modo === 'ufs' ? f.ufs : f.modo === 'cidade' && f.centro ? [f.centro.uf] : [],
    cidade: f.modo === 'cidade' && f.centro ? f.centro.nome : null,
    centro: f.modo === 'raio' ? f.centro : null, raio_km: f.modo === 'raio' ? f.raio_km : 0
  };
}

function resumoFiltro() {
  const f = E.filtro; const p = [];
  p.push(f.modo === 'brasil' ? 'Brasil' : f.modo === 'ufs' ? (f.ufs.join(', ') || 'escolha estados') : f.centro ? `${f.centro.nome}/${f.centro.uf}${f.modo === 'raio' ? ' + ' + f.raio_km + ' km' : ''}` : 'escolha a cidade');
  if (f.tipos.length) p.push(f.tipos.join('/'));
  if (f.preco_max) p.push('até ' + moeda(f.preco_max));
  return p.join(' · ');
}

let aplicando = 0;
async function aplicar() {
  guardar('filtro', E.filtro);
  sincronizar();
  const vez = ++aplicando;
  $('#resumoFiltros').textContent = resumoFiltro();
  await carregarUFs(ufsNecessarias());
  if (vez !== aplicando) return;
  const fe = filtroEfetivo();
  let lista = todosImoveis().filter((im) => !im.saiu_em && passa(im, fe));
  if (E.filtro.so_novos) lista = lista.filter((im) => E.novos.has(im.id) || im.local);
  lista.sort(ORDENS[E.filtro.ordem]?.f || ORDENS.prioridade.f);
  E.listaAtual = lista; E.mostrando = 40;
  desenharLista();
}

// ---------- Lista ----------
function cartao(im) {
  const a = im.analise || {};
  const r = RISCOS[a.risco || 'cinza'];
  const etapa = E.funil[im.id]?.etapa;
  const prox = proximaData(im);
  return `<article class="imovel risco-${a.risco || 'cinza'}" data-id="${esc(im.id)}">
    <div class="topo-cartao"><span class="selo">${r.emoji} ${r.nome}</span><span class="selo nat">${esc(NATUREZAS[a.natureza || im.natureza]?.nome || '')}</span>
      ${E.novos.has(im.id) ? '<span class="selo novo">novo</span>' : ''}${im.local ? '<span class="selo novo">sua planilha</span>' : ''}${a.risco_ia && a.risco_ia !== a.risco ? `<span class="selo">IA: ${RISCOS[a.risco_ia].emoji}</span>` : ''}
      ${etapa ? `<span class="selo funil">${esc(ETAPAS.find((e) => e[0] === etapa)?.[1] || '')}</span>` : ''}</div>
    <h3>${esc(im.titulo)}</h3>
    <p class="local">📍 ${esc([im.bairro && normalizar(im.bairro) !== normalizar(im.cidade) ? im.bairro : '', im.cidade].filter(Boolean).join(', '))}/${esc(im.uf)}</p>
    <p class="preco"><b>${moeda(im.preco)}</b>${a.desconto_pct > 0 ? ` <span class="desc">−${a.desconto_pct}%</span>` : ''}${im.avaliacao && im.avaliacao !== im.preco ? ` <span class="cinza">avaliado em ${moeda(im.avaliacao)}</span>` : ''}${im.preco_anterior ? ` <span class="cinza">(antes ${moeda(im.preco_anterior)})</span>` : ''}</p>
    <p class="cinza">${esc(FONTES[im.fonte] || im.fonte)} · ${esc(im.modalidade || '')}${prox ? ` · 📅 ${dataBR(prox)}` : ''}</p>
  </article>`;
}

// Fonte que não pôde ser lida na última varredura (ex.: o site bloqueou): os imóveis dela são da última leitura boa.
function fonteParada(im) {
  const f = (E.indice?.fontes || []).find((x) => x.id === im.fonte);
  if (!f || !['bloqueado', 'erro'].includes(f.status)) return null;
  return { nome: f.nome, desde: im.atualizado_em, bloqueado: f.status === 'bloqueado' };
}
const textoFonteParada = (p) => `Dados da última leitura${p.desde ? ` (${dataBR(p.desde)})` : ''}: ${p.bloqueado ? 'o site' : 'a leitura de'} ${esc(p.nome)} ${p.bloqueado ? 'está recusando a varredura automática' : 'falhou na última varredura'}. O imóvel pode ter sido vendido ou mudado de preço: confira no site antes de seguir.`;

function desenharLista() {
  const l = E.listaAtual;
  const faltou = faltouBaixar();
  if (!buscas.size) mostrarBusca(faltou ? `<p>⚠️ ${esc(faltou)}</p>${BOTAO_BUSCA}` : '');
  const ativos = E.indice?.total ?? 0;
  $('#contagem').textContent = faltou && !l.length ? '' : `${l.length.toLocaleString('pt-BR')} imóveis nos filtros${ativos ? ` (de ${ativos.toLocaleString('pt-BR')} no radar)` : ''}. A cor é a triagem do texto: toque para ver os motivos.`;
  const paradas = [...new Map(l.map(fonteParada).filter(Boolean).map((p) => [p.nome, p])).values()];
  $('#avisoFontes').hidden = !paradas.length;
  $('#avisoFontes').innerHTML = paradas.map((p) => `⚠️ ${esc(p.nome)}: ${p.bloqueado ? 'o site está recusando a varredura' : 'a última leitura falhou'}. Os imóveis dessa fonte são da leitura de ${dataBR(p.desde) || 'antes'}.`).join('<br>');
  $('#lista').innerHTML = l.length ? l.slice(0, E.mostrando).map(cartao).join('') : faltou ? '' : `<div class="cartao vazio">Nenhum imóvel com estes filtros.${!E.indice?.caixa_ufs?.length && !Object.keys(E.locais).length ? '<br><br>A Caixa (a maior fonte) ainda não entrou: veja a aba 🛰️ Fontes para enviar a planilha.' : ''}</div>`;
  $('#btMais').hidden = l.length <= E.mostrando;
}

// ---------- Ficha do imóvel ----------
function acharImovel(id) { return todosImoveis().find((i) => i.id === id) || E.funil[id]?.foto || null; }

function salvarFunil(id, mudar) {
  const im = acharImovel(id);
  const atual = E.funil[id] || { etapa: null, notas: '', passos: {}, custos: {} };
  mudar(atual);
  if (im) atual.foto = { id: im.id, titulo: im.titulo, preco: im.preco, cidade: im.cidade, uf: im.uf, url: im.url, fonte: im.fonte, modalidade: im.modalidade, analise: im.analise, natureza: im.natureza, datas: im.datas };
  atual.em = new Date().toISOString();
  E.funil[id] = atual; guardar('funil', E.funil);
  sincronizar();
}

// ---------- Conta (login Google) ----------
const estadoConta = () => ({ funil: E.funil, filtro: E.filtro, custos: E.cfg.custos });
const sincronizar = (opcoes) => Conta.salvar(estadoConta, opcoes);

function aoMudarConta(u, dados, erro) {
  const antes = E.usuario;
  E.usuario = u;
  if (!u) {
    if (antes) { E.funil = {}; guardar('funil', E.funil); toast('Você saiu. O funil da conta não fica neste aparelho.'); }
  } else {
    if (erro) toast('Conta: não consegui ler seus dados (' + (erro.code || erro.message) + ').', 8000);
    const nuvem = dados?.funil || {};
    const n = soNoAparelho(E.funil, nuvem);
    let juntar = false;
    if (n && (!antes || antes.uid !== u.uid)) juntar = confirm(`Levar ${n} imóve${n > 1 ? 'is' : 'l'} do funil deste aparelho para a sua conta (${u.email})?`);
    E.funil = juntar ? mesclarFunil(E.funil, nuvem) : nuvem;
    if (dados?.filtro) E.filtro = { ...FILTRO_VAZIO, modo: 'brasil', ordem: 'prioridade', ...dados.filtro, so_novos: E.filtro.so_novos };
    if (dados?.custos) E.cfg.custos = { ...CUSTOS_PADRAO, ...dados.custos };
    guardar('funil', E.funil); guardar('filtro', E.filtro); guardar('custos', E.cfg.custos);
    if (juntar || !dados) sincronizar({ agora: true });
    if (!antes) toast(`Entrou como ${u.email}.`);
    montarFiltros(); aplicar();
  }
  desenharConta();
  if ($('#aba-funil').classList.contains('ativa')) desenharFunil();
  if ($('#aba-ajustes').classList.contains('ativa')) desenharAjustes();
}

function desenharConta() {
  const b = $('#btConta');
  if (!b) return;
  b.hidden = !Conta.disponivel();
  b.textContent = E.usuario ? '👤' : 'Entrar';
  b.title = E.usuario ? `Conta: ${E.usuario.email}` : 'Entrar com Google';
  b.classList.toggle('logado', Boolean(E.usuario));
}

async function entrarConta() {
  try { await Conta.entrar(); } catch (e) { toast('Login: ' + (e.code || e.message), 8000); }
}

async function abrirImovel(id) {
  let im = acharImovel(id);
  if (!im) { await carregarUFs([...UFS, 'XX']); im = acharImovel(id); } // link de aviso pode ser de outro estado
  if (!im) { toast(E.falhas.size || E.erroIndice ? 'Não consegui baixar todos os dados para achar este imóvel. Toque em "Tentar de novo" na lista.' : 'Imóvel não encontrado nos dados carregados.', 7000); return; }
  history.replaceState(null, '', `#imovel=${encodeURIComponent(id)}`);
  desenharFicha(im, 'resumo');
  $('#detalhe').showModal();
}

function desenharFicha(im, aba) {
  const a = im.analise || analisar(im);
  const r = RISCOS[a.risco || 'cinza'];
  const f = E.funil[im.id] || {};
  const abas = [['resumo', 'Resumo'], ['riscos', `Riscos (${(a.pontos || []).filter((p) => p.nivel === 'alto' || p.nivel === 'medio').length})`], ['ia', 'IA'], ['custos', 'Custos'], ['passos', 'Próximos passos']];
  let corpo = '';
  if (aba === 'resumo') {
    const datas = Object.entries(im.datas || {}).filter(([, v]) => v).map(([k, v]) => `<li>${esc({ sessao: 'Sessão / leilão', abertura: 'Abertura das propostas', expira: 'Vale até', leilao: 'Leilão', leilao1: '1º leilão', leilao2: '2º leilão' }[k] || k)}: <b>${dataBR(v)}</b></li>`).join('');
    corpo = `
      ${fonteParada(im) ? `<div class="aviso-fonte">⚠️ ${textoFonteParada(fonteParada(im))}</div>` : ''}
      <div class="semaforo risco-${a.risco}"><b>${r.emoji} ${r.nome}</b><br>${esc(r.dica)}</div>
      <p><span class="selo nat">${esc(NATUREZAS[a.natureza].nome)}</span> ${esc(NATUREZAS[a.natureza].curto)}</p>
      <dl class="dados">
        <dt>Preço</dt><dd><b>${moeda(im.preco)}</b>${a.desconto_pct > 0 ? ` (−${a.desconto_pct}%)` : ''}</dd>
        ${im.avaliacao ? `<dt>Avaliação</dt><dd>${moeda(im.avaliacao)}</dd>` : ''}
        <dt>Modalidade</dt><dd>${esc(im.modalidade || '—')}</dd>
        ${im.vendedor ? `<dt>Vendedor</dt><dd>${esc(im.vendedor)}</dd>` : ''}
        ${im.processo ? `<dt>Processo</dt><dd>${esc(im.processo)}</dd>` : ''}
        ${im.edital_numero ? `<dt>Edital</dt><dd>${esc(im.edital_numero)}</dd>` : ''}
        <dt>Endereço</dt><dd>${esc([im.endereco, im.bairro, im.cidade, im.uf].filter(Boolean).join(', '))}${im.cep ? ' · CEP ' + esc(im.cep) : ''}</dd>
        ${im.aceita_financiamento != null ? `<dt>Financiamento</dt><dd>${im.aceita_financiamento ? 'Aceita (segundo a planilha)' : 'Não aceita (segundo a planilha)'}</dd>` : ''}
        <dt>No radar desde</dt><dd>${dataBR(im.visto_em) || 'hoje'}</dd>
      </dl>
      ${datas ? `<h4>Datas</h4><ul>${datas}</ul>` : ''}
      ${im.descricao ? `<h4>Descrição do anúncio</h4><p class="texto">${esc(im.descricao)}</p>` : ''}
      <div class="botoes">${link(im.url, '🔗 Página oficial')}${im.url_edital ? link(im.url_edital, '📄 Edital (PDF)') : ''}${im.url_venda ? link(im.url_venda, '🛒 Site do leiloeiro parceiro') : ''}</div>
      <h4>Meu funil</h4>
      <div class="chips" id="etapas">${ETAPAS.map(([k, t]) => `<button type="button" class="chip${f.etapa === k ? ' sel' : ''}" data-etapa="${k}">${t}</button>`).join('')}</div>
      <label>Minhas notas<textarea id="notas" rows="3" placeholder="O que descobri, com quem falei, dúvidas…">${esc(f.notas || '')}</textarea></label>`;
  } else if (aba === 'riscos') {
    const ord = { alto: 0, medio: 1, bom: 2, info: 3 };
    corpo = `<p class="cinza">Triagem automática do texto ${a.leu_edital ? '<b>do anúncio e do edital</b>' : '<b>só do anúncio</b> (o edital não foi lido)'}. Cada ponto mostra onde está escrito. Não é parecer jurídico: na dúvida, consulte um advogado.</p>
      ${(a.pontos || []).slice().sort((x, y) => ord[x.nivel] - ord[y.nivel]).map((p) => `<div class="ponto nivel-${p.nivel}"><b>${esc(NIVEIS[p.nivel].nome)}: ${esc(p.titulo)}</b><p>${esc(p.explica || explicacao(p.id, a.natureza))}</p>${p.trecho ? `<blockquote>“${esc(p.trecho)}”</blockquote>` : ''}</div>`).join('') || '<p>Nenhum ponto encontrado.</p>'}`;
  } else if (aba === 'ia') {
    const ia = im.ia || f.ia;
    corpo = ia ? fichaIA(ia) : '<p>Esta ficha ainda não tem análise por IA.</p>';
    corpo += `<p class="cinza">A IA lê o anúncio${im.edital_id ? ' e o edital' : ''} e devolve uma segunda opinião. Ela só pode citar riscos com um trecho copiado do texto: o app confere e descarta o que não estiver lá.</p>
      <button id="btIA" class="bt">${ia ? '🔁 Analisar de novo' : '🤖 Analisar com IA'} (${esc(PROVEDORES[E.cfg.ia.provedor]?.nome || 'configure em Ajustes')})</button>
      <label>Colar texto extra do edital (opcional, ex.: copiado da página da Caixa)<textarea id="textoExtra" rows="4" placeholder="Cole aqui as regras de venda, condições de pagamento, ocupação…">${esc(f.texto_extra || '')}</textarea></label>`;
  } else if (aba === 'custos') {
    const extras = f.custos || {};
    const c = custos({ ...im, natureza: a.natureza, texto: im.texto || im.descricao }, E.cfg.custos, extras);
    corpo = c ? `<table class="custos">${c.linhas.map((l) => `<tr><td>${esc(l.nome)}</td><td>${moeda(l.valor)}</td></tr>`).join('')}<tr class="total"><td>Total estimado</td><td>${moeda(c.total)}</td></tr></table>
      <p class="cinza">Estimativa para decidir o lance máximo. Os percentuais padrão estão em Ajustes. Some os débitos que descobrir:</p>
      ${['Condomínio atrasado', 'IPTU atrasado', 'Reforma', 'Desocupação (advogado / acordo)', 'Outros'].map((k) => `<label class="linha-custo">${k} (R$)<input type="number" inputmode="numeric" data-custo="${k}" value="${esc(extras[k] ?? '')}"></label>`).join('')}` : '<p>Sem preço informado.</p>';
  } else {
    const passos = proximosPassos({ ...im, analise: a });
    corpo = `<ol class="passos">${passos.map((p, i) => `<li><label class="check"><input type="checkbox" data-passo="${i}" ${f.passos?.[i] ? 'checked' : ''}> ${esc(p.texto)}</label>${p.link ? ' ' + link(p.link, 'abrir') : ''}</li>`).join('')}</ol>`;
  }
  $('#detalheConteudo').innerHTML = `
    <header class="cab-ficha"><button class="bt-icone" id="fechar" aria-label="Fechar">✕</button><div><h2>${esc(im.titulo)}</h2><small>${esc(FONTES[im.fonte] || im.fonte)} · ${esc(im.cidade)}/${esc(im.uf)}</small></div></header>
    <nav class="abas-ficha">${abas.map(([k, t]) => `<button data-fa="${k}" class="${k === aba ? 'ativa' : ''}">${t}</button>`).join('')}</nav>
    <div class="corpo-ficha">${corpo}</div>`;
  $('#fechar').onclick = () => { $('#detalhe').close(); };
  $$('[data-fa]').forEach((b) => { b.onclick = () => desenharFicha(im, b.dataset.fa); });
  $('#etapas')?.addEventListener('click', (e) => { const b = e.target.closest('[data-etapa]'); if (!b) return; salvarFunil(im.id, (x) => { x.etapa = x.etapa === b.dataset.etapa ? null : b.dataset.etapa; }); desenharFicha(im, 'resumo'); });
  $('#notas')?.addEventListener('change', (e) => salvarFunil(im.id, (x) => { x.notas = e.target.value; }));
  $$('[data-passo]').forEach((c) => { c.onchange = () => salvarFunil(im.id, (x) => { x.passos = { ...x.passos, [c.dataset.passo]: c.checked }; }); });
  $$('[data-custo]').forEach((c) => { c.onchange = () => { salvarFunil(im.id, (x) => { x.custos = { ...x.custos, [c.dataset.custo]: c.value === '' ? undefined : Number(c.value) }; }); desenharFicha(im, 'custos'); }; });
  $('#textoExtra')?.addEventListener('change', (e) => salvarFunil(im.id, (x) => { x.texto_extra = e.target.value; }));
  $('#btIA')?.addEventListener('click', () => analisarComIA(im));
}

function fichaIA(ia) {
  const L = ROTULOS_IA;
  return `<div class="cartao"><p><b>${esc(L.vale[ia.vale_seguir] || '')}</b> · ${esc(NATUREZAS[ia.natureza]?.nome || '')}</p><p>${esc(ia.resumo)}</p>
    <dl class="dados"><dt>Ocupação</dt><dd>${esc(L.ocupacao[ia.ocupacao])}</dd><dt>Condomínio atrasado</dt><dd>${esc(L.paga[ia.condominio_atrasado_paga])}</dd>
    <dt>IPTU atrasado</dt><dd>${esc(L.paga[ia.iptu_atrasado_paga])}</dd><dt>Financiamento</dt><dd>${esc(L.sim[ia.aceita_financiamento])}</dd>
    ${ia.comissao_leiloeiro_pct ? `<dt>Comissão do leiloeiro</dt><dd>${ia.comissao_leiloeiro_pct}%</dd>` : ''}</dl>
    ${ia.datas?.length ? `<ul>${ia.datas.map((d) => `<li>${esc(d.evento)}: ${dataBR(d.data)}</li>`).join('')}</ul>` : ''}
    ${(ia.riscos || []).map((r) => `<div class="ponto nivel-${r.nivel}"><b>${esc(NIVEIS[r.nivel]?.nome)}: ${esc(r.titulo)}</b><p>${esc(r.explica)}</p><blockquote>“${esc(r.trecho)}”</blockquote></div>`).join('')}
    ${ia.riscos_descartados ? `<p class="cinza">${ia.riscos_descartados} risco(s) da IA descartado(s) porque o trecho citado não estava no texto.</p>` : ''}
    <p class="cinza">Feita por ${esc(PROVEDORES[ia.provedor]?.nome || ia.provedor)} (${esc(ia.modelo || '')}) em ${dataBR(ia.em)}.</p></div>`;
}

async function analisarComIA(im) {
  const cfg = E.cfg.ia;
  if (!cfg.provedor || !cfg.chave) { toast('Cadastre a IA em ⚙️ Ajustes primeiro.'); return; }
  const b = $('#btIA'); b.disabled = true; b.textContent = 'Lendo…';
  try {
    let edital = '';
    if (im.edital_id) { try { const r = await fetch(`${DADOS}data/editais/${im.edital_id}.txt`); if (r.ok) edital = await r.text(); } catch { /* sem edital */ } }
    const texto = [im.descricao, im.texto, E.funil[im.id]?.texto_extra, edital].filter(Boolean).join('\n\n');
    if (texto.length < 80) throw new Error('Texto curto demais. Cole o texto do edital no campo abaixo e tente de novo.');
    const r = await perguntarComReserva({ provedor: cfg.provedor, chave: cfg.chave, modelo: cfg.modelo }, { sistema: SISTEMA_IA, usuario: `IMÓVEL: ${im.titulo} – ${im.modalidade} – ${moeda(im.preco)}\n\nTEXTO:\n${texto.slice(0, 60000)}`, schema: SCHEMA_IA, maxTokens: 6000 },
      { esperas: [3000, 8000], aoTentar: ({ modelo, esperaMs }) => { b.textContent = `${modelo} lotado, tentando de novo em ${esperaMs / 1000}s…`; } });
    const v = validarIA(r.json, texto);
    if (!v) throw new Error('A IA não devolveu uma análise válida.');
    salvarFunil(im.id, (x) => { x.ia = { ...v, provedor: cfg.provedor, modelo: r.modelo, em: new Date().toISOString() }; });
    desenharFicha({ ...im, ia: E.funil[im.id].ia }, 'ia');
  } catch (e) { toast('IA: ' + e.message, 7000); b.disabled = false; b.textContent = '🤖 Analisar com IA'; }
}

// ---------- Funil ----------
function desenharFunil() {
  const itens = Object.entries(E.funil).filter(([, f]) => f.etapa);
  const el = $('#aba-funil');
  if (!itens.length) { el.innerHTML = '<div class="cartao vazio">Seu funil está vazio. Abra um imóvel e toque em uma etapa (⭐ Interessante, 📄 Lendo o edital…) para acompanhar aqui.</div>'; return; }
  el.innerHTML = ETAPAS.map(([k, t]) => {
    const da = itens.filter(([, f]) => f.etapa === k);
    if (!da.length) return '';
    return `<h3>${t} <span class="cinza">(${da.length})</span></h3>` + da.map(([id, f]) => {
      const im = acharImovel(id) || f.foto || {};
      const feitos = Object.values(f.passos || {}).filter(Boolean).length;
      return `<article class="imovel risco-${im.analise?.risco || 'cinza'}" data-id="${esc(id)}"><h3>${esc(im.titulo || id)}</h3><p>${moeda(im.preco)} · ${esc(im.cidade || '')}/${esc(im.uf || '')}</p><p class="cinza">${feitos} passo(s) feitos${f.notas ? ' · 📝 ' + esc(f.notas.slice(0, 80)) : ''}${!acharImovel(id) || im.saiu_em ? ' · ⚠️ saiu do site da fonte' : ''}</p></article>`;
    }).join('');
  }).join('') + `<div class="linha"><button id="btExportar" class="bt-sec">⬇️ Exportar funil (backup)</button><label class="bt-sec">⬆️ Importar<input id="btImportar" type="file" accept=".json" hidden></label></div>`;
  $('#btExportar').onclick = () => { const b = new Blob([JSON.stringify(E.funil, null, 1)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `radar-leiloes-funil-${new Date().toISOString().slice(0, 10)}.json`; a.click(); };
  $('#btImportar').onchange = async (e) => { try { const d = JSON.parse(await e.target.files[0].text()); E.funil = { ...E.funil, ...d }; guardar('funil', E.funil); sincronizar(); desenharFunil(); toast('Funil importado.'); } catch { toast('Arquivo inválido.'); } };
}

// ---------- Fontes ----------
function desenharFontes() {
  const ix = E.indice || {};
  const st = { ok: '✅ funcionando', bloqueado: '⛔ o site recusou o acesso', erro: '⚠️ erro', suspenso: '⏸️ vendas suspensas', aguardando: '📥 aguardando a sua planilha', 'nao-rodou': '— não rodou' };
  const locais = Object.entries(E.locais);
  $('#aba-fontes').innerHTML = `
    <div class="cartao"><p>Última varredura: <b>${ix.atualizado_em ? dataBR(ix.atualizado_em.slice(0, 10)) + ' ' + ix.atualizado_em.slice(11, 16) + ' UTC' : 'ainda não houve'}</b>. Só entram fontes oficiais; o card sempre leva ao site oficial da venda.</p>${ix.ia?.faltam != null ? `<p class="cinza">Leitura pela IA: ${ix.ia.lidos} nesta varredura · ${ix.ia.faltam} na fila${ix.ia.parou ? ` · parou porque: ${esc(ix.ia.parou)}` : ''}.</p>` : ''}</div>
    ${(ix.fontes || []).map((f) => `<div class="cartao fonte"><h3>${esc(f.nome)}</h3><p>${st[f.status] || esc(f.status)}${f.quantos ? ` · ${f.quantos.toLocaleString('pt-BR')} imóveis` : ''}</p>${f.msg ? `<p class="cinza">${esc(f.msg)}</p>` : ''}<p>${link(f.site, 'abrir o site')}</p></div>`).join('')}
    <div class="cartao destaque" id="caixa">
      <h3>📥 Caixa: enviar a planilha oficial</h3>
      <p>A Caixa recusa acesso automático pela nuvem (bloqueio do site por endereço de servidor). Pelo seu celular ou computador funciona. Passo a passo:</p>
      <ol>
        <li>Abra a página de download da Caixa: ${link(PAGINA_DOWNLOAD, 'venda-imoveis.caixa.gov.br/sistema/download-lista.asp')}</li>
        <li>Escolha o estado (ou "Todos") e baixe a lista (arquivo .csv).</li>
        <li>Volte aqui e toque em <b>Escolher planilhas</b>. Pode escolher várias de uma vez.</li>
      </ol>
      <label class="bt">📂 Escolher planilhas<input id="arqCaixa" type="file" accept=".csv,text/csv" multiple hidden></label>
      <p class="cinza">${E.cfg.github.token ? 'Com o token do GitHub cadastrado, a planilha também vai para o repositório: a próxima varredura analisa e manda avisos.' : 'Sem token do GitHub, a planilha fica só neste aparelho. Cadastre o token em ⚙️ Ajustes para ela entrar na varredura e nos avisos.'}</p>
      ${locais.length ? `<p>Neste aparelho: ${locais.map(([uf, v]) => `<b>${uf}</b> (${v.imoveis.length}, ${dataBR(v.em.slice(0, 10))}) <button class="link" data-apagar-uf="${uf}">apagar</button>`).join(' · ')}</p>` : ''}
      ${ix.caixa_ufs?.length ? `<p>Na varredura: ${ix.caixa_ufs.join(', ')}</p>` : ''}
    </div>
    <div class="cartao"><h3>💻 Caixa pelo computador de casa (automático)</h3><p>Um programa no computador baixa a lista oficial uma vez por dia e envia para o Radar, sem senha da Caixa. Se a Caixa recusar, ele para e só tenta no dia seguinte. Como instalar: ${link('https://github.com/newtonsanches/radar-de-leiloes/blob/main/docs/CAIXA.md', 'passo a passo')}.</p></div>
    ${ix.emgea ? `<div class="cartao"><h3>Emgea</h3><p class="cinza">${esc(ix.emgea.texto?.slice(0, 400) || '')}</p></div>` : ''}`;
  $('#arqCaixa').onchange = (e) => receberPlanilhas([...e.target.files]);
  $$('[data-apagar-uf]').forEach((b) => { b.onclick = async () => { await idb.apagar(b.dataset.apagarUf); delete E.locais[b.dataset.apagarUf]; desenharFontes(); aplicar(); }; });
}

async function receberPlanilhas(arquivos) {
  const enviar = [];
  const datas = {};
  for (const arq of arquivos) {
    const bytes = new Uint8Array(await arq.arrayBuffer());
    const texto = decodificar(bytes);
    const { imoveis, avisos } = lerPlanilhaCaixa(texto);
    if (avisos.length && !imoveis.length) { toast(`${arq.name}: ${avisos[0]}`, 8000); continue; }
    const porUF = {};
    for (const im of imoveis) (porUF[im.uf] ||= []).push(prepararLocal(im));
    for (const [uf, lista] of Object.entries(porUF)) {
      const v = { imoveis: lista, em: new Date().toISOString() };
      E.locais[uf] = v; await idb.por(uf, v); datas[uf] = v.em;
    }
    const ufs = Object.keys(porUF);
    for (const [uf, t] of Object.entries(separarPorUF(texto))) enviar.push({ caminho: `data/entrada/caixa/Lista_imoveis_${uf}.csv`, conteudo: t });
    toast(`${arq.name}: ${imoveis.length} imóveis lidos (${ufs.join(', ')}).`);
  }
  desenharFontes(); aplicar();
  if (enviar.length && E.cfg.github.token) {
    try {
      const atuais = JSON.parse(await GH.lerArquivo(E.cfg.github, 'data/entrada/caixa/datas.json') || '{}');
      enviar.push({ caminho: 'data/entrada/caixa/datas.json', conteudo: JSON.stringify({ ...atuais, ...datas }) });
      toast('Enviando a planilha para o repositório…', 8000);
      await GH.gravarArquivos(E.cfg.github, enviar, `Planilha da Caixa enviada pelo app (${Object.keys(datas).join(', ')})`);
      // o envio em data/entrada/caixa/ já dispara a varredura da Caixa (gatilho "push" do varredura.yml)
      toast('Planilha enviada. A varredura começa sozinha e leva alguns minutos.', 8000);
    } catch (e) { toast('Não consegui enviar ao GitHub: ' + e.message, 9000); }
  }
}

// ---------- Aprender ----------
function desenharAprender() {
  $('#aba-aprender').innerHTML = `
    <div class="cartao"><h3>Os 3 tipos de venda</h3>
      ${Object.values(NATUREZAS).map((n) => `<h4>${n.nome}</h4><p>${n.explica}</p>`).join('')}</div>
    <div class="cartao"><h3>Como ler a cor (triagem)</h3><ul>${Object.values(RISCOS).map((r) => `<li>${r.emoji} <b>${r.nome}</b>: ${r.dica}</li>`).join('')}</ul>
      <p>A cor vem de regras que procuram frases no anúncio e no edital (ocupação, quem paga as dívidas, ações na Justiça, preferência, documentação). A "prioridade" usa a cor e o desconto para ordenar a lista. É uma triagem para decidir onde gastar tempo, não uma garantia.</p></div>
    <div class="cartao"><h3>Palavras que aparecem nos editais</h3><dl class="dados">
      <dt>Edital</dt><dd>O documento com todas as regras da venda: prazos, pagamento, quem paga o quê. É o que vale.</dd>
      <dt>Matrícula</dt><dd>A "certidão de nascimento" do imóvel no cartório: dono, dívidas registradas, penhoras. Peça a atualizada antes do lance.</dd>
      <dt>Arrematação / arrematante</dt><dd>A compra no leilão / quem comprou.</dd>
      <dt>Avaliação</dt><dd>Quanto o imóvel foi avaliado. O desconto é calculado sobre ela.</dd>
      <dt>1º e 2º leilão</dt><dd>No 1º o lance mínimo costuma ser maior. Se ninguém comprar, no 2º o mínimo cai. As regras exatas estão no edital.</dd>
      <dt>Preço vil</dt><dd>Lance baixo demais num leilão judicial. Sem preço mínimo fixado pelo juiz, é o lance abaixo de 50% da avaliação (CPC, art. 891).</dd>
      <dt>Imissão na posse</dt><dd>Ação para entrar no imóvel quando alguém ainda mora lá.</dd>
      <dt>Propter rem</dt><dd>Dívida que acompanha o imóvel, como o condomínio: quem compra pode herdar.</dd>
      <dt>ITBI</dt><dd>Imposto da prefeitura na compra. A alíquota muda de cidade para cidade.</dd>
      <dt>Comitente</dt><dd>Quem está vendendo (banco, União, a Justiça).</dd>
      <dt>Leiloeiro</dt><dd>Quem conduz o leilão. Cobra comissão de quem arremata, definida no edital.</dd>
      <dt>Alienação fiduciária</dt><dd>Forma de financiamento em que o imóvel fica no nome do banco até a quitação (Lei 9.514/97). Se a pessoa não paga, o banco retoma e leiloa sem processo.</dd>
      <dt>Venda "ad corpus"</dt><dd>Vende o imóvel como ele é: as medidas do anúncio são só referência.</dd>
    </dl></div>
    <div class="cartao"><h3>Antes de dar o lance</h3><ol>
      <li>Leia o edital inteiro (não só o anúncio).</li>
      <li>Tire a matrícula atualizada: ${link('https://registradores.onr.org.br/', 'registradores.onr.org.br')} (pedido on-line oficial dos cartórios de imóveis).</li>
      <li>Veja se está ocupado (visita, vizinhos, síndico).</li>
      <li>Some todos os custos (aba Custos de cada imóvel) e defina o seu máximo.</li>
      <li>Em leilão judicial, leia o processo no site do tribunal.</li>
      <li>Na dúvida, um advogado que atua com leilões revisa o edital e a matrícula.</li></ol></div>`;
}

// ---------- Ajustes ----------
function desenharAjustes() {
  const ia = E.cfg.ia; const gh = E.cfg.github; const c = E.cfg.custos;
  const P = PROVEDORES[ia.provedor || 'gemini'];
  $('#aba-ajustes').innerHTML = `
    <div class="cartao"><h3>👤 Conta</h3>
      ${Conta.disponivel()
        ? (E.usuario
          ? `<p>Entrou como <b>${esc(E.usuario.email)}</b>. Seu funil, filtros e custos ficam na sua conta e aparecem iguais em qualquer aparelho em que você entrar.</p><button id="contaBt" class="bt-sec">Sair</button>`
          : `<p>Entre com sua conta Google para guardar seu funil, filtros e custos e vê-los em qualquer aparelho. Sem entrar, tudo continua funcionando, salvo só neste aparelho.</p><button id="contaBt" class="bt">Entrar com Google</button>`)
        : '<p class="cinza">Neste endereço o app guarda tudo só neste aparelho.</p>'}
      <p class="cinza">Chave de IA, token do GitHub e avisos nunca vão para a conta: ficam só neste aparelho.</p></div>

    <div class="cartao"><h3>🤖 IA para analisar editais</h3>
      <label>Qual IA<select id="iaProv">${Object.entries(PROVEDORES).map(([k, p]) => `<option value="${k}" ${k === (ia.provedor || 'gemini') ? 'selected' : ''}>${p.nome} – ${p.selo}</option>`).join('')}</select></label>
      <ol>${P.passos.map(([t, u]) => `<li>${esc(t)}${u ? ' ' + link(u, 'abrir') : ''}</li>`).join('')}</ol>
      <p class="cinza">${esc(P.custo)} ${esc(P.privacidade)}</p>
      <label>Chave<input id="iaChave" type="password" autocomplete="off" value="${esc(ia.chave || '')}" placeholder="cole a chave aqui"></label>
      <label>Modelo<select id="iaModelo">${P.modelos.map((m) => `<option ${m === (ia.modelo || P.modeloPadrao) ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
      <div class="linha"><button id="iaSalvar" class="bt">Salvar e testar</button><button id="iaApagar" class="bt-sec">Apagar chave</button></div>
      <p class="cinza">A chave fica só neste aparelho. Para a varredura automática usar a mesma IA, cadastre a chave também como segredo <b>GEMINI_API_KEY</b> no repositório: ${link(`https://github.com/${gh.repo}/settings/secrets/actions/new`, 'abrir a página de novo segredo')}.</p></div>

    <div class="cartao"><h3>🐙 GitHub (varrer agora, planilha da Caixa, avisos)</h3>
      <ol>${GH.PASSOS_TOKEN.map(([t, u]) => `<li>${esc(t)}${u ? ' ' + link(u, 'abrir') : ''}</li>`).join('')}</ol>
      <label>Repositório<input id="ghRepo" value="${esc(gh.repo)}"></label>
      <label>Token<input id="ghToken" type="password" autocomplete="off" value="${esc(gh.token || '')}" placeholder="github_pat_…"></label>
      <div class="linha"><button id="ghSalvar" class="bt">Salvar e testar</button><button id="ghApagar" class="bt-sec">Apagar token</button></div>
      <p class="cinza">O token fica só neste aparelho.</p></div>

    <div class="cartao"><h3>🔔 Avisos no celular</h3>
      <p>Quando a varredura achar imóvel novo nos seus filtros, chega um aviso. Os filtros dos avisos são os da aba Imóveis no momento em que você liga (toque de novo para atualizar).</p>
      <p class="cinza">${Avisos.suportado() ? 'Este navegador aceita avisos.' : 'Este navegador não aceita avisos. No iPhone: abra no Safari, Compartilhar → Adicionar à Tela de Início, e abra pelo ícone.'} ${E.cfg.avisos ? `Ligados em ${dataBR(E.cfg.avisos.em?.slice(0, 10))}: ${esc(E.cfg.avisos.resumo || '')}.` : 'Desligados.'}</p>
      <div class="linha"><button id="avLigar" class="bt">${E.cfg.avisos ? 'Atualizar filtros dos avisos' : 'Ligar avisos'}</button><button id="avTestar" class="bt-sec">Testar aviso</button></div>
      ${E.cfg.avisos ? '<div class="linha"><button id="avTestarGH" class="bt-sec">Mandar aviso de teste pelo GitHub</button></div><p class="cinza">Prova o caminho completo (GitHub → celular): o aviso chega em 1 a 3 minutos, mesmo com o app fechado.</p>' : ''}
      <p class="cinza">Os avisos vão para o último aparelho em que você ligou.</p></div>

    <div class="cartao"><h3>🧮 Custos padrão (estimativas)</h3>
      <label>ITBI (%)<input id="cItbi" type="number" step="0.1" value="${c.itbi_pct}"></label>
      <label>Cartório: escritura e registro (%)<input id="cCart" type="number" step="0.1" value="${c.cartorio_pct}"></label>
      <label>Comissão do leiloeiro quando o edital não diz (%)<input id="cCom" type="number" step="0.5" value="${c.comissao_pct}"></label>
      <p class="cinza">O ITBI depende da prefeitura e o cartório, da tabela do estado: ajuste para a sua cidade.</p>
      <button id="cSalvar" class="bt">Salvar</button></div>
    <p class="cinza centro">Radar de Leilões 1.1.0 · dados de fontes oficiais · triagem, não parecer jurídico</p>`;

  if ($('#contaBt')) $('#contaBt').onclick = () => (E.usuario ? Conta.sair() : entrarConta());
  $('#iaProv').onchange = () => { E.cfg.ia = { ...E.cfg.ia, provedor: $('#iaProv').value, modelo: null }; desenharAjustes(); };
  $('#iaSalvar').onclick = async () => {
    E.cfg.ia = { provedor: $('#iaProv').value, chave: $('#iaChave').value.trim(), modelo: $('#iaModelo').value };
    guardar('ia', E.cfg.ia);
    try { const m = await testarChave(E.cfg.ia); toast(`Chave funcionando (${m.length} modelos disponíveis).`); } catch (e) { toast('Teste falhou: ' + e.message, 7000); }
  };
  $('#iaApagar').onclick = () => { E.cfg.ia = {}; guardar('ia', {}); desenharAjustes(); };
  $('#ghSalvar').onclick = async () => {
    E.cfg.github = { repo: $('#ghRepo').value.trim(), token: $('#ghToken').value.trim() };
    guardar('github', E.cfg.github);
    try { const r = await GH.testar(E.cfg.github); toast(`Conectado a ${r.nome}.`); } catch (e) { toast('Teste falhou: ' + e.message, 7000); }
  };
  $('#ghApagar').onclick = () => { E.cfg.github = { repo: E.cfg.github.repo }; guardar('github', E.cfg.github); desenharAjustes(); };
  $('#avLigar').onclick = () => ligarAvisos();
  $('#avTestar').onclick = async () => { try { await Avisos.testarLocal(); } catch (e) { toast(e.message); } };
  if ($('#avTestarGH')) $('#avTestarGH').onclick = async () => {
    try { await GH.rodarVarredura(E.cfg.github, { avisoTeste: true }); toast('Pedido enviado. O aviso de teste deve chegar em 1 a 3 minutos.', 8000); }
    catch (e) { toast('Não consegui pedir o teste: ' + e.message, 8000); }
  };
  $('#cSalvar').onclick = () => { E.cfg.custos = { itbi_pct: Number($('#cItbi').value), cartorio_pct: Number($('#cCart').value), comissao_pct: Number($('#cCom').value) }; guardar('custos', E.cfg.custos); sincronizar(); toast('Salvo.'); };
}

async function ligarAvisos() {
  if (!E.cfg.github.token) { toast('Para avisos, cadastre antes o token do GitHub em ⚙️ Ajustes.', 6000); return; }
  try {
    const g = await Avisos.ligar(E.cfg.github, filtroEfetivo(), ler('avisos-chaves', null));
    guardar('avisos-chaves', g);
    E.cfg.avisos = { em: new Date().toISOString(), resumo: resumoFiltro() };
    guardar('avisos', E.cfg.avisos);
    toast('Avisos ligados com os filtros atuais.');
    if ($('#aba-ajustes').classList.contains('ativa')) desenharAjustes();
  } catch (e) { toast('Avisos: ' + e.message, 8000); }
}

// ---------- Varrer agora ----------
async function varrerAgora() {
  if (!E.cfg.github.token) { toast('Para varrer agora, cadastre o token do GitHub em ⚙️ Ajustes. A varredura automática roda sozinha todo dia.', 7000); return; }
  try {
    await GH.rodarVarredura(E.cfg.github);
    toast('Varredura iniciada. Leva alguns minutos; o app atualiza sozinho quando terminar.', 7000);
    acompanharVarredura();
  } catch (e) { toast('Não consegui iniciar: ' + e.message, 8000); }
}

async function acompanharVarredura(tentativa = 0) {
  if (tentativa > 40) return;
  setTimeout(async () => {
    try {
      const r = await GH.ultimaVarredura(E.cfg.github);
      if (r && r.status !== 'completed') { $('#atualizado').textContent = '🔄 varrendo…'; acompanharVarredura(tentativa + 1); return; }
      if (r?.conclusao === 'success') { toast('Varredura concluída. Atualizando…'); setTimeout(() => location.reload(), 60000); }
      else if (r) toast('A varredura terminou com erro. Veja em ' + r.url, 9000);
    } catch { /* tenta depois */ }
  }, 30000);
}

// ---------- Início ----------
function trocarAba(nome) {
  $$('.abas button').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === nome));
  $$('.aba').forEach((s) => s.classList.toggle('ativa', s.id === 'aba-' + nome));
  ({ funil: desenharFunil, fontes: desenharFontes, aprender: desenharAprender, ajustes: desenharAjustes })[nome]?.();
}

async function iniciar() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  $$('.abas button').forEach((b) => { b.onclick = () => trocarAba(b.dataset.aba); });
  $('#btVarrer').onclick = varrerAgora;
  $('#btConta').onclick = () => (E.usuario ? (location.hash = 'ajustes-conta', rotear()) : entrarConta());
  $('#busca').onclick = (e) => { if (e.target.id === 'btTentar') tentarDeNovo(); };
  $('#btMais').onclick = () => { E.mostrando += 40; desenharLista(); };
  document.addEventListener('click', (e) => { const c = e.target.closest('article.imovel[data-id]'); if (c) abrirImovel(c.dataset.id); });
  $('#detalhe').addEventListener('close', () => { history.replaceState(null, '', location.pathname); if ($('#aba-funil').classList.contains('ativa')) desenharFunil(); desenharLista(); });

  try {
    E.municipios = await buscarJSON('data/municipios.json');
    E.mun = indiceMunicipios(E.municipios);
    E.locais = await idb.todos().catch(() => ({}));
  } catch (e) { $('#contagem').textContent = `Não consegui carregar a lista de cidades: ${e.message}. Abra o app de novo.`; return; }
  await carregarIndice();
  montarFiltros();
  await aplicar();
  Conta.iniciarConta({ aoMudar: aoMudarConta }).then(desenharConta).catch((e) => console.warn('Conta indisponível', e));
  rotear();
  window.addEventListener('hashchange', rotear);
}

// Links diretos: #imovel=ID, #novos, #ajustes, #ajustes-github, #ajustes-avisos, #ajustes-ia.
// São relativos ao endereço, então valem em qualquer domínio onde o app estiver publicado.
const ALVOS_AJUSTES = { 'ajustes-conta': '#contaBt', 'ajustes-github': '#ghToken', 'ajustes-avisos': '#avLigar', 'ajustes-ia': '#iaChave' };
function rotear() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h.startsWith('imovel=')) abrirImovel(h.slice(7));
  else if (h === 'novos') { E.filtro.so_novos = true; $('#fNovos').checked = true; aplicar(); }
  else if (h === 'ajustes' || ALVOS_AJUSTES[h]) {
    trocarAba('ajustes');
    const alvo = ALVOS_AJUSTES[h] && $(ALVOS_AJUSTES[h]);
    if (alvo) {
      const cartao = alvo.closest('.cartao');
      cartao?.classList.add('alvo-link');
      cartao?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      if (alvo.tagName === 'INPUT') setTimeout(() => alvo.focus({ preventScroll: true }), 400);
    }
  }
}

iniciar();
