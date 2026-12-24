// Manda só um aviso de teste para os aparelhos cadastrados em RADAR_AVISOS, sem varrer nada.
// Roda pelo workflow quando o app pede "aviso de teste" (input aviso_teste = sim).
import { lerConfig, enviar, avisoDeTeste } from './avisos.mjs';

const base = process.env.RADAR_SITE || 'https://newtonsanches.github.io/radar-de-leiloes/';
const config = lerConfig();
if (!config) {
  console.log('Avisos não estão ligados: o segredo RADAR_AVISOS não existe ou está incompleto. No app: ⚙️ Ajustes → Ligar avisos.');
  process.exit(1);
}
const r = await enviar(config, [avisoDeTeste({ base })]);
console.log(`Aviso de teste: ${r.enviados} enviado(s) para ${config.assinaturas.length} aparelho(s).`);
for (const f of r.falhas) console.log('  falha:', f);
if (!r.enviados) process.exit(1);
