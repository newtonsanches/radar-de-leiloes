// Avisos no celular (Web Push) quando aparecem imóveis novos que passam nos filtros de aviso.
// Configuração no segredo RADAR_AVISOS (o próprio app gera e grava pelo botão "Ligar avisos"):
//   { "vapid": { "publica": "...", "privada": "..." }, "assinaturas": [ ... ], "filtros": { ... }, "email": "mailto:..." }
// Sem o segredo, nada é enviado (a varredura continua normal).
import webpush from 'web-push';
import { passa } from '../js/filtros.js';
import { moeda } from '../js/util.js';
import { RISCOS } from '../js/analise.js';

export function lerConfig(texto = process.env.RADAR_AVISOS) {
  if (!texto) return null;
  try {
    const c = JSON.parse(texto);
    if (!c?.vapid?.publica || !c?.vapid?.privada || !Array.isArray(c.assinaturas) || !c.assinaturas.length) return null;
    return c;
  } catch { return null; }
}

export function montarAvisos(novos, filtros, { base }) {
  const bons = novos.filter((im) => passa(im, filtros));
  if (!bons.length) return [];
  if (bons.length <= 3) {
    return bons.map((im) => ({
      titulo: `${RISCOS[im.analise?.risco || 'cinza'].emoji} ${im.titulo}`.slice(0, 80),
      corpo: `${moeda(im.preco)}${im.analise?.desconto_pct ? ` (−${im.analise.desconto_pct}%)` : ''} · ${im.cidade}/${im.uf} · ${im.modalidade}`.slice(0, 160),
      url: `${base}#imovel=${encodeURIComponent(im.id)}`, tag: im.id
    }));
  }
  const verdes = bons.filter((im) => im.analise?.risco === 'verde').length;
  return [{ titulo: `${bons.length} imóveis novos nos seus filtros`, corpo: `${verdes} sem alertas. Toque para ver a lista.`, url: `${base}#novos`, tag: 'novos' }];
}

// Aviso de teste, pedido pelo botão "Mandar aviso de teste pelo GitHub" (prova o caminho GitHub → celular).
export function avisoDeTeste({ base }) {
  return { titulo: '🔔 Teste do Radar de Leilões', corpo: 'Os avisos estão funcionando. Toque para abrir os ajustes.', url: `${base}#ajustes-avisos`, tag: 'teste' };
}

export async function enviar(config, avisos, { enviarFn } = {}) {
  if (!config || !avisos.length) return { enviados: 0, falhas: [] };
  webpush.setVapidDetails(config.email || 'mailto:radar-de-leiloes@users.noreply.github.com', config.vapid.publica, config.vapid.privada);
  const mandar = enviarFn || ((sub, corpo) => webpush.sendNotification(sub, corpo, { TTL: 86400 }));
  let enviados = 0; const falhas = [];
  for (const sub of config.assinaturas) {
    for (const a of avisos) {
      try { await mandar(sub, JSON.stringify(a)); enviados++; } catch (e) { falhas.push(`${e.statusCode || ''} ${e.body || e.message}`.trim().slice(0, 200)); break; }
    }
  }
  return { enviados, falhas };
}
