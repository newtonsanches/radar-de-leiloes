// Ligar avisos neste aparelho (Web Push, sem servidor próprio):
// 1) o app cria um par de chaves (VAPID) aqui; 2) o navegador cria a "assinatura" de avisos;
// 3) chaves + assinatura + filtros vão cifrados para o segredo RADAR_AVISOS do repositório;
// 4) a varredura (GitHub Actions) usa esse segredo para mandar o aviso quando houver imóvel novo nos filtros.
// No iPhone, avisos só funcionam com o app instalado na Tela de Início (iOS 16.4 ou mais novo).
import { gravarSegredo } from './github.js';

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

export function suportado() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function gerarVapid() {
  const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publica = b64url(await crypto.subtle.exportKey('raw', par.publicKey));
  const privada = (await crypto.subtle.exportKey('jwk', par.privateKey)).d;
  return { publica, privada };
}

// guardado = { vapid, assinatura } salvo no aparelho (para atualizar os filtros sem pedir permissão de novo)
export async function ligar(cfgGitHub, filtros, guardado = null) {
  if (!suportado()) throw new Error('Este navegador não aceita avisos. No iPhone, instale o app na Tela de Início primeiro (Compartilhar → Adicionar à Tela de Início).');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Permissão de avisos negada. Libere nas configurações do navegador para este site.');
  const reg = await navigator.serviceWorker.ready;
  let vapid = guardado?.vapid;
  let sub = await reg.pushManager.getSubscription();
  if (!vapid || !sub) {
    if (sub) await sub.unsubscribe();
    vapid = await gerarVapid();
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64url(vapid.publica) });
  }
  const assinatura = sub.toJSON();
  await gravarSegredo(cfgGitHub, 'RADAR_AVISOS', JSON.stringify({ vapid, assinaturas: [assinatura], filtros, gravado_em: new Date().toISOString() }));
  return { vapid, assinatura };
}

export async function testarLocal() {
  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification('Radar de Leilões', { body: 'Os avisos estão funcionando neste aparelho.', icon: 'icones/icone.svg', tag: 'teste' });
}
