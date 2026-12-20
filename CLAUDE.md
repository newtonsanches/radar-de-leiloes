# Regras do Radar de Leilões

1. **Só fontes públicas e oficiais.** Nada de portais de anúncio, nem de raspar sites que exigem login.
2. **Nunca contornar bloqueio.** Se uma fonte responder 403 ou 429, o coletor marca "bloqueado" e segue. Não trocar IP, não usar proxy, não fingir ser outro navegador. O user-agent é honesto (`RadarDeLeiloes/1.0`). Pausa mínima de 700 ms entre pedidos.
3. **Triagem, não parecer.** Todo texto do app sobre risco diz de onde veio: o trecho do edital ou do anúncio. A IA só vale quando cita um trecho que existe no texto, e `validarIA` descarta o resto.
4. **Sem dados pessoais.** Apagar o polo passivo, CPF e CNPJ dos editais (`semDadosPessoais`). Não gravar o texto bruto dos PDFs: de cada edital fica só a parte de regras gerais (`data/editais/`), já sem dados pessoais.
5. **Chaves só no aparelho ou nos secrets.** Nunca no código, nunca em `data/`.
6. **Nada inventado.** Formato de fonte não verificado fica marcado como tal (ex.: `testes/amostras/caixa-formato-suposto.csv`).
7. Os módulos em `js/` rodam no navegador **e** no Node. Não use APIs só do Node ali.
8. Toda mudança nas regras de análise (`js/analise.js`) vem com teste em `testes/analise.test.mjs`. Rode `npm test`.
9. Passo a passo para o usuário: um passo por linha, com o link direto da tela.
