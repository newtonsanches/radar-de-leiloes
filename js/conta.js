// Conta Google (opcional): cada pessoa logada guarda o próprio funil, filtros e custos, iguais em todos os aparelhos.
// Só existe no endereço do Firebase (lá o /__/firebase/init.json traz a configuração). No GitHub Pages o app segue só no aparelho.
// O SDK do Firebase vem empacotado em js/vendor/firebase.js (nenhum script de terceiros é carregado).
import { paraNuvem } from './conta-dados.js';

let F = null; let auth = null; let db = null; let usuario = null;
let espera = null;

export async function iniciarConta({ aoMudar }) {
  let config;
  try {
    const r = await fetch('/__/firebase/init.json', { cache: 'no-store' });
    if (!r.ok) return false;
    config = await r.json();
    if (!config?.apiKey) return false;
  } catch { return false; }
  F = await import('./vendor/firebase.js');
  const app = F.initializeApp(config);
  auth = F.getAuth(app);
  db = F.getFirestore(app);
  await F.setPersistence(auth, F.browserLocalPersistence).catch(() => {});
  F.getRedirectResult(auth).catch(() => {}); // volta do login por redirecionamento (quando o popup é bloqueado)
  F.onAuthStateChanged(auth, async (u) => {
    usuario = u;
    if (!u) return aoMudar(null, null);
    try {
      const s = await F.getDoc(F.doc(db, 'usuarios', u.uid));
      aoMudar(u, s.exists() ? s.data() : null);
    } catch (e) { aoMudar(u, null, e); }
  });
  return true;
}

export const disponivel = () => Boolean(auth);
export const atual = () => usuario;

export async function entrar() {
  if (!auth) throw new Error('O login só funciona no endereço novo do app.');
  const p = new F.GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  try { await F.signInWithPopup(auth, p); }
  catch (e) {
    if (/popup-blocked|operation-not-supported|cancelled-popup/.test(e.code || '')) return F.signInWithRedirect(auth, p);
    if (/popup-closed-by-user/.test(e.code || '')) return;
    throw e;
  }
}

export async function sair() { if (auth) await F.signOut(auth); }

// Grava na conta (agrupa mudanças seguidas em uma gravação só).
export function salvar(obterEstado, { agora = false } = {}) {
  if (!usuario || !db) return Promise.resolve();
  clearTimeout(espera);
  const gravar = () => F.setDoc(F.doc(db, 'usuarios', usuario.uid), paraNuvem({ email: usuario.email, ...obterEstado() }));
  if (agora) return gravar();
  return new Promise((ok) => { espera = setTimeout(() => gravar().then(ok, (e) => { console.warn('Conta: não consegui gravar', e); ok(); }), 1500); });
}
