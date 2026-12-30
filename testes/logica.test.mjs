// Filtros (região, raio), IA conferida contra o texto, avisos e a cifra dos segredos do GitHub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { passa, FILTRO_VAZIO, proximaData } from '../js/filtros.js';
import { indiceMunicipios, acharMunicipio, distanciaKm, ufsNoRaio } from '../js/regiao.js';
import { validarIA } from '../js/analise-ia.js';
import { lerValor, tipoDe, normalizar } from '../js/util.js';
import { montarAvisos, enviar, lerConfig } from '../coletor/avisos.mjs';

const municipios = JSON.parse(readFileSync(new URL('../data/municipios.json', import.meta.url), 'utf8'));
const mun = indiceMunicipios(municipios);

test('municípios do IBGE: acha cidade sem acento e calcula distância', () => {
  const campinas = acharMunicipio(mun, 'CAMPINAS ', 'SP');
  const sp = acharMunicipio(mun, 'Sao Paulo', 'SP');
  assert.ok(campinas && sp);
  const d = distanciaKm(campinas, sp);
  assert.ok(d > 70 && d < 100, `Campinas–São Paulo deu ${d} km`);
  assert.ok(ufsNoRaio(municipios, sp, 150).includes('SP'));
  assert.ok(!ufsNoRaio(municipios, sp, 150).includes('BA'));
});

test('filtro por raio, estado, tipo e preço', () => {
  const sp = acharMunicipio(mun, 'São Paulo', 'SP');
  const campinas = { uf: 'SP', cidade: 'Campinas', tipo: 'Casa', preco: 300000, geo: acharMunicipio(mun, 'Campinas', 'SP'), analise: { natureza: 'dono', risco: 'verde' } };
  const salvador = { ...campinas, uf: 'BA', cidade: 'Salvador', geo: acharMunicipio(mun, 'Salvador', 'BA') };
  const f = { ...FILTRO_VAZIO, centro: sp, raio_km: 120 };
  assert.ok(passa(campinas, f));
  assert.ok(!passa(salvador, f));
  assert.ok(passa(salvador, { ...FILTRO_VAZIO, ufs: ['BA'] }));
  assert.ok(!passa(campinas, { ...FILTRO_VAZIO, tipos: ['Apartamento'] }));
  assert.ok(!passa(campinas, { ...FILTRO_VAZIO, preco_max: 200000 }));
  assert.ok(passa(campinas, { ...FILTRO_VAZIO, cidade: 'CAMPINAS', ufs: ['SP'] }));
});

test('próxima data ignora o que já passou', () => {
  assert.equal(proximaData({ datas: { a: '2000-01-01', b: '2999-01-02T10:00:00' } }), '2999-01-02');
});

test('IA: descarta risco com trecho que não está no texto (a IA não pode inventar)', () => {
  const texto = 'O imóvel encontra-se ocupado por terceiros e a desocupação corre por conta do adquirente.';
  const v = validarIA({ natureza: 'dono', resumo: 'x', ocupacao: 'ocupado', condominio_atrasado_paga: 'comprador', iptu_atrasado_paga: 'nao_informado', aceita_financiamento: 'talvez', comissao_leiloeiro_pct: 50, datas: [{ evento: 'Leilão', data: '2027-01-10' }, { evento: 'x', data: 'amanhã' }], vale_seguir: 'com_cuidado',
    riscos: [{ nivel: 'alto', titulo: 'Ocupado', explica: 'e', trecho: 'O imóvel encontra-se ocupado por terceiros' }, { nivel: 'alto', titulo: 'Inventado', explica: 'e', trecho: 'existe ação de usucapião em andamento contra o banco' }] }, texto);
  assert.equal(v.riscos.length, 1);
  assert.equal(v.riscos_descartados, 1);
  assert.equal(v.aceita_financiamento, 'nao_informado');
  assert.equal(v.comissao_leiloeiro_pct, null);
  assert.equal(v.datas.length, 1);
});

test('utilidades: valores em reais e tipo do imóvel', () => {
  assert.equal(lerValor('R$ 1.234.567,89'), 1234567.89);
  assert.equal(lerValor('120.000'), 120000);
  assert.equal(lerValor('52.00'), 52);
  assert.equal(tipoDe('Apartamento, 2 qto(s)'), 'Apartamento');
  assert.equal(tipoDe('Vaga de garagem'), 'Vaga');
  assert.equal(normalizar('São  JOSÉ'), 'sao jose');
});

test('avisos: um por imóvel até 3, depois um resumo; só o que passa nos filtros', () => {
  const im = (i) => ({ id: 'x' + i, titulo: 'Casa ' + i, preco: 100000, cidade: 'Campinas', uf: 'SP', modalidade: 'Venda', analise: { risco: 'verde' } });
  assert.equal(montarAvisos([im(1), im(2)], { ...FILTRO_VAZIO, ufs: ['SP'] }, { base: 'https://b/' }).length, 2);
  assert.equal(montarAvisos([im(1)], { ...FILTRO_VAZIO, ufs: ['RJ'] }, { base: 'https://b/' }).length, 0);
  const r = montarAvisos([1, 2, 3, 4].map(im), FILTRO_VAZIO, { base: 'https://b/' });
  assert.equal(r.length, 1);
  assert.match(r[0].titulo, /4 imóveis novos/);
  assert.equal(montarAvisos([im(1)], FILTRO_VAZIO, { base: 'https://b/' })[0].url, 'https://b/#imovel=x1');
});

test('avisos: configuração inválida é ignorada; envio usa cada assinatura', async () => {
  assert.equal(lerConfig('não é json'), null);
  assert.equal(lerConfig(JSON.stringify({ vapid: { publica: 'a', privada: 'b' }, assinaturas: [] })), null);
  // chaves VAPID de teste geradas na hora pela própria biblioteca
  const webpush = (await import('web-push')).default;
  const chaves = webpush.generateVAPIDKeys();
  const cfg = lerConfig(JSON.stringify({ vapid: { publica: chaves.publicKey, privada: chaves.privateKey }, assinaturas: [{ endpoint: 'https://push.exemplo/1' }] }));
  const enviados = [];
  const r = await enviar(cfg, [{ titulo: 'a' }, { titulo: 'b' }], { enviarFn: async (sub, corpo) => { enviados.push([sub.endpoint, JSON.parse(corpo).titulo]); } });
  assert.equal(r.enviados, 2);
  assert.deepEqual(enviados, [['https://push.exemplo/1', 'a'], ['https://push.exemplo/1', 'b']]);
});

test('cifra dos segredos do GitHub (sealed box) abre com a libsodium', async () => {
  globalThis.self ??= globalThis;
  const { selar } = await import('../js/vendor/selar.js');
  const sodium = createRequire(import.meta.url)('libsodium-wrappers'); // a versão ESM do pacote vem quebrada; a CommonJS funciona
  await sodium.ready;
  const par = sodium.crypto_box_keypair();
  const msg = new TextEncoder().encode('{"vapid":"ç"}');
  const aberto = sodium.crypto_box_seal_open(selar(msg, par.publicKey), par.publicKey, par.privateKey);
  assert.equal(new TextDecoder().decode(aberto), '{"vapid":"ç"}');
});

test('IA: modelo lotado tenta de novo e passa para o próximo modelo', async () => {
  const { perguntarComReserva, PROVEDORES } = await import('../js/ia.js');
  const pedidos = [];
  const f = async (url) => {
    pedidos.push(url);
    if (url.includes(PROVEDORES.gemini.modelos[0])) return new Response(JSON.stringify({ error: { message: 'This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.' } }), { status: 503 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] }, finishReason: 'STOP' }] }), { status: 200 });
  };
  const esperas = [];
  const r = await perguntarComReserva({ provedor: 'gemini', chave: 'x', f }, { sistema: 's', usuario: 'u', schema: {} }, { esperas: [1, 2], dormir: async (ms) => esperas.push(ms) });
  assert.equal(r.modelo, PROVEDORES.gemini.modelos[1]);
  assert.deepEqual(r.json, { ok: true });
  assert.equal(pedidos.length, 4);          // 3 tentativas no lotado + 1 no seguinte
  assert.deepEqual(esperas, [1, 2]);
});

test('IA: chave errada não vira nova tentativa; todos lotados avisa sobrecarga', async () => {
  const { perguntarComReserva } = await import('../js/ia.js');
  const chaveErrada = async () => new Response(JSON.stringify({ error: { message: 'API key not valid' } }), { status: 400 });
  await assert.rejects(perguntarComReserva({ provedor: 'gemini', chave: 'x', f: chaveErrada }, { sistema: 's', usuario: 'u', schema: {} }, { esperas: [1], dormir: async () => {} }), (e) => !e.sobrecarga);
  const lotado = async () => new Response(JSON.stringify({ error: { message: 'overloaded' } }), { status: 503 });
  await assert.rejects(perguntarComReserva({ provedor: 'gemini', chave: 'x', f: lotado }, { sistema: 's', usuario: 'u', schema: {} }, { esperas: [1], dormir: async () => {} }), (e) => e.sobrecarga === true);
});

test('aviso de teste: abre os ajustes no endereço configurado e só sai com avisos ligados', async () => {
  const { avisoDeTeste, enviar } = await import('../coletor/avisos.mjs');
  const a = avisoDeTeste({ base: 'https://exemplo.web.app/' });
  assert.equal(a.url, 'https://exemplo.web.app/#ajustes-avisos');
  const mandados = [];
  const cfg = { vapid: { publica: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U', privada: 'UUxI4O8-FbRouAevSmBQ6o18hgE4nSG3qwvJTfKc-ls' }, assinaturas: [{ endpoint: 'https://push.exemplo/1', keys: {} }] };
  const r = await enviar(cfg, [a], { enviarFn: async (sub, corpo) => mandados.push(JSON.parse(corpo)) });
  assert.equal(r.enviados, 1);
  assert.equal(mandados[0].tag, 'teste');
  const { spawnSync } = await import('node:child_process');
  const semConfig = spawnSync(process.execPath, [new URL('../coletor/aviso-teste.mjs', import.meta.url).pathname], { env: { ...process.env, RADAR_AVISOS: '' }, encoding: 'utf8' });
  assert.equal(semConfig.status, 1);
  assert.match(semConfig.stdout, /Avisos não estão ligados/);
});

test('conta: o que vai para a nuvem e como junta com o aparelho', async () => {
  const { paraNuvem, mesclarFunil, soNoAparelho } = await import('../js/conta-dados.js');
  const funil = { a: { etapa: 'interesse', em: '2026-12-24T10:00:00Z', foto: { id: 'a', titulo: 'Casa', analise: { risco: 'verde', nota: 80, pontos: [{ trecho: 'texto longo' }] } } } };
  const d = paraNuvem({ email: 'Pessoa@Gmail.com', funil, filtro: { modo: 'ufs', so_novos: true }, custos: { itbi_pct: 3 } });
  assert.deepEqual(Object.keys(d).sort(), ['atualizadoEm', 'custos', 'email', 'filtro', 'funil']);
  assert.equal(d.email, 'pessoa@gmail.com');
  assert.equal(d.funil.a.foto.analise.pontos, undefined);      // trechos longos ficam fora
  assert.equal(d.filtro.so_novos, undefined);                   // "só novos" é do momento, não vai
  const texto = JSON.stringify(d);
  for (const proibido of ['chave', 'token', 'github_pat', 'vapid']) assert.ok(!texto.includes(proibido), proibido);
  const local = { a: { etapa: 'visita', em: '2026-12-24T12:00:00Z' }, b: { etapa: 'interesse', em: '2026-12-20T00:00:00Z' } };
  const nuvem = { a: { etapa: 'interesse', em: '2026-12-24T11:00:00Z' }, c: { etapa: 'lance', em: '2026-12-21T00:00:00Z' } };
  assert.equal(soNoAparelho(local, nuvem), 2);
  const m = mesclarFunil(local, nuvem);
  assert.equal(m.a.etapa, 'visita'); assert.ok(m.b && m.c);
});

// IA que aceita o pedido e nunca responde (foi o que fez o GitHub cancelar as varreduras de 25 e 26/12/2026).
const muda = (pedidos = []) => (url, { signal }) => new Promise((_, falha) => {
  pedidos.push(url); signal.addEventListener('abort', () => falha(new Error('abortado')));
});

test('IA: sem resposta no tempo máximo passa direto para o próximo modelo, sem repetir', async () => {
  const { perguntarComReserva, PROVEDORES } = await import('../js/ia.js');
  const pedidos = [];
  await assert.rejects(perguntarComReserva({ provedor: 'gemini', chave: 'x', f: muda(pedidos), tempoMs: 20 }, { sistema: 's', usuario: 'u', schema: {} }), (e) => e.sobrecarga === true);
  assert.equal(pedidos.length, PROVEDORES.gemini.modelos.length);
});

test('IA: resposta que começa e trava no meio também estoura o tempo', async () => {
  const { chamar } = await import('../js/ia.js');
  const f = async (url, { signal }) => new Response(new ReadableStream({ start(c) { signal.addEventListener('abort', () => c.error(new Error('abortado'))); } }));
  await assert.rejects(chamar({ provedor: 'gemini', chave: 'x', sistema: 's', usuario: 'u', f, tempoMs: 20 }), (e) => e.demorou === true);
});

test('IA: o limite do conjunto vale mais que o de cada pedido', async () => {
  const { perguntarComReserva } = await import('../js/ia.js');
  const pedidos = []; const inicio = Date.now();
  await assert.rejects(perguntarComReserva({ provedor: 'gemini', chave: 'x', f: muda(pedidos), tempoMs: 60000 }, { sistema: 's', usuario: 'u', schema: {} }, { ate: Date.now() + 40 }), (e) => e.sobrecarga === true);
  // O relógio do temporizador pode adiantar 1 ms e caber mais um pedido curtíssimo; o que importa é parar no limite.
  assert.ok(pedidos.length <= 2, `${pedidos.length} pedidos`);
  assert.ok(Date.now() - inicio < 2000);
});

test('fila da IA: sem alerta vermelho primeiro, depois a data mais próxima, depois a nota', async () => {
  const { ordemIA } = await import('../coletor/ia.mjs');
  const im = (id, risco, leilao, nota) => ({ id, datas: { leilao }, analise: { risco, nota } });
  const lista = [im('vermelho', 'vermelho', '2099-01-01', 90), im('sem-data', 'verde', null, 95), im('longe', 'amarelo', '2099-06-01', 50), im('perto', 'verde', '2099-02-01', 40), im('perto-melhor', 'verde', '2099-02-01', 80)];
  assert.deepEqual(lista.sort(ordemIA).map((i) => i.id), ['perto-melhor', 'perto', 'longe', 'sem-data', 'vermelho']);
});
