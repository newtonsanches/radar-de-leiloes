import { test, before, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc } from 'firebase/firestore';
let env;
before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-radar', firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8085 } }); });
after(() => env.cleanup());
const ok = (email = 'ana@gmail.com') => ({ email, funil: { x: { etapa: 'interesse', em: 'a' } }, filtro: { modo: 'brasil' }, custos: { itbi_pct: 3 }, atualizadoEm: '2026-12-24T00:00:00Z' });
const ana = () => env.authenticatedContext('ana', { email: 'ana@gmail.com', email_verified: true }).firestore();
test('dona grava e lê o próprio documento', async () => {
  await assertSucceeds(setDoc(doc(ana(), 'usuarios/ana'), ok()));
  await assertSucceeds(getDoc(doc(ana(), 'usuarios/ana')));
});
test('outra pessoa não lê nem grava', async () => {
  const bia = env.authenticatedContext('bia', { email: 'bia@gmail.com', email_verified: true }).firestore();
  await assertFails(getDoc(doc(bia, 'usuarios/ana')));
  await assertFails(setDoc(doc(bia, 'usuarios/ana'), ok('bia@gmail.com')));
});
test('sem login, nada', async () => { await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'usuarios/ana'))); });
test('campo extra (ex.: chave de IA) é recusado', async () => { await assertFails(setDoc(doc(ana(), 'usuarios/ana'), { ...ok(), ia: { chave: 'x' } })); });
test('e-mail de outra pessoa é recusado', async () => { await assertFails(setDoc(doc(ana(), 'usuarios/ana'), ok('outra@gmail.com'))); });
test('e-mail não verificado é recusado', async () => {
  const nv = env.authenticatedContext('ana', { email: 'ana@gmail.com', email_verified: false }).firestore();
  await assertFails(setDoc(doc(nv, 'usuarios/ana'), ok()));
});
test('outras coleções fechadas', async () => { await assertFails(setDoc(doc(ana(), 'outra/x'), { a: 1 })); });
