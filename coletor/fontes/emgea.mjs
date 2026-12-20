// Emgea (empresa pública federal): https://www.emgea.gov.br
// Em 20/12/2026 o site informava que as ofertas públicas de imóveis estavam suspensas.
// A varredura lê o comunicado e avisa quando o texto mudar (sinal de que as vendas voltaram).
import { pedir } from '../rede.mjs';
import { semTags } from '../../js/util.js';

export const ID = 'emgea';
export const NOME = 'Emgea';
export const SITE = 'https://www.emgea.gov.br';

export function lerComunicado(html) {
  const h = String(html);
  const i = h.indexOf('session-imoveis"');
  if (i < 0) return { suspenso: null, texto: '' };
  const trecho = semTags(h.slice(h.indexOf('>', i) + 1, i + 6000)).replace(/\s+/g, ' ').trim();
  const fim = trecho.search(/Atendimento ao cliente/);
  const texto = (fim > 0 ? trecho.slice(0, fim) : trecho.slice(0, 1200)).trim();
  return { suspenso: /suspens/i.test(texto), texto };
}

export async function verificar() {
  return lerComunicado(await pedir(SITE + '/'));
}
