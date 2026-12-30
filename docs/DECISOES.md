# Decisões do Radar de Leilões

| Data | Decisão | Por quê |
|---|---|---|
| 20/12/2026 | Nome "Radar de Leilões", Brasil inteiro, com filtro por estado, cidade e raio | Pedido do usuário |
| 20/12/2026 | PWA no GitHub Pages + varredura no GitHub Actions, sem servidor | Padrão dos outros apps (ex.: Radar de Shows): grátis, sem manutenção |
| 20/12/2026 | Só fontes públicas e oficiais (União/SPU, BB, Justiça Federal, Caixa, Emgea) | Pedido do usuário; leiloeiros privados ficam de fora |
| 20/12/2026 | Caixa por planilha enviada (app ou computador), sem contornar o bloqueio | O site da Caixa responde 403 a servidores na nuvem. Contornar seria burlar uma barreira do site |
| 20/12/2026 | Triagem em duas camadas: regras fixas (sempre) + IA (opcional, com chave Gemini nova) | As regras são previsíveis e grátis. A IA lê o edital inteiro, mas só vale com trecho citado |
| 20/12/2026 | Separar o texto do imóvel das regras gerais do edital | Cláusulas genéricas ("eventuais ações", "débitos de condomínio, se houver") marcavam risco em todos os imóveis |
| 20/12/2026 | Avisos por Web Push com chaves geradas no aparelho e guardadas no secret RADAR_AVISOS | Funciona sem servidor e sem Firebase. O GitHub Actions envia o aviso |
| 20/12/2026 | Apagar polo passivo, CPF e CNPJ dos editais judiciais | Os editais trazem dados pessoais das partes, que não são necessários para avaliar o imóvel |
| 20/12/2026 | Começa na pasta `radar-de-leiloes` do rascunhos; repositório próprio só com o ok | Fluxo combinado para apps novos |
| 20/12/2026 | Mudou para o repositório próprio `radar-de-leiloes` (público, GitHub Pages) | O usuário criou o repositório e deu acesso |
| 24/12/2026 | Login Google opcional no projeto Firebase "Radares" (ID radares ou o que o Google der), endereço radar-de-leiloes.web.app (reserva radar-leiloes.web.app), plano grátis | Pedido do Newton: cada pessoa com o próprio funil (app aberto a qualquer pessoa); projeto separado do Cofre e do Painel PJ, que também vai receber o Radar de Shows |
| 24/12/2026 | Os dados da varredura continuam no GitHub Pages; o app no Firebase lê de lá | Sem publicar a cada varredura e sem gastar a cota de transferência do plano grátis |
| 24/12/2026 | SDK do Firebase empacotado no próprio app (js/vendor/firebase.js) | Nenhum script de terceiros carregado no site |
| 27/12/2026 | IA da varredura com limite: 90 s por resposta (`RADAR_IA_ESPERA_MS`) e 25 min por rodada (`RADAR_IA_MINUTOS`; começou em 15) | Em 25 e 26/12 a espera pela IA ocupou os 45 minutos do trabalho, e o GitHub cancelou tudo sem gravar |
| 27/12/2026 | Peças comuns em `js/comum/` (IA, aviso de busca, prova de trecho), iguais às do Radar de Shows | A cópia antiga da IA já tinha ficado diferente entre os dois. Depois de mudar: copiar e rodar `node ferramentas/conferir-comum.mjs --gravar` |
| 27/12/2026 | Fila da IA: sem alerta vermelho primeiro, depois a data mais próxima, depois a nota; até 40 leituras por varredura | A cota grátis é pequena, então a IA começa pelo que mais importa |
| 27/12/2026 | Cota de um modelo grátis acabou: usa o próximo. IA paga nunca troca sozinha para um modelo mais caro | Aproveitar a cota sem gerar gasto que a pessoa não pediu |
| 30/12/2026 | Caixa coletada pelo computador de casa, uma vez por dia | Decisão do Newton. A Caixa recusa servidores na nuvem |
| 30/12/2026 | Na coleta da Caixa: identificação honesta, arquivo único antes dos 27, parada no primeiro bloqueio e nova tentativa só no dia seguinte | Regra 2 do CLAUDE.md e relato de internet de casa bloqueada após cerca de 50 pedidos |
| 30/12/2026 | Só vão ao GitHub os estados que mudaram; token só com permissão de conteúdo, protegido pelo Windows | O repositório não incha e o token do computador faz o mínimo |
