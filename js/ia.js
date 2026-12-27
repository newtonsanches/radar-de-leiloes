// IA do Radar de Leilões: a parte comum aos dois radares fica em comum/ia.js; aqui só o que é deste app.
import { PROVEDORES } from './comum/ia.js';
export * from './comum/ia.js';

for (const p of Object.values(PROVEDORES)) p.privacidade += ' O app só manda o texto do anúncio e do edital do imóvel, nunca senhas.';
