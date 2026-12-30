# Fontes do Radar de Leilões

Situação verificada em 20/12/2026, rodando o coletor de verdade.

| Fonte | Tipo de venda | Como o app lê | Resultado na última varredura |
|---|---|---|---|
| [VendasGov (SPU)](https://imoveis.vendasgov.serpro.gov.br) | Imóveis da União: leilão, concorrência e venda direta | API pública `/api/public/imoveis` (salas `leilao`, `concorrencia`, `venda`) e o detalhe de cada imóvel, com o PDF do edital | ✅ 2 imóveis |
| [Banco do Brasil (Seu Imóvel BB)](https://www.seuimovelbb.com.br) | Venda direta e leilão de imóveis retomados pelo banco | Catálogo público (50 por página) e a ficha de cada imóvel | ✅ 453 imóveis |
| [CEHAS – Justiça Federal de SP](https://www.jfsp.jus.br/servicos-judiciais/cehas) | Judicial: hastas públicas unificadas | Editais em PDF (`NNN-HPU-EDITAL.pdf`). Pega os lotes de imóveis, a avaliação, o lance mínimo do 2º leilão e as datas | ✅ lida, 0 imóveis: as hastas publicadas (354ª, 344ª, 343ª, 338ª) já foram encerradas |
| [Caixa](https://venda-imoveis.caixa.gov.br/sistema/download-lista.asp) | Leilão, licitação aberta e venda direta (SFI / Lei 9.514) | Planilha oficial por estado, enviada pelo computador de casa (uma vez por dia) ou pelo app | ⏳ aguardando: a Caixa recusa (HTTP 403) acesso vindo da nuvem. Veja [CAIXA.md](CAIXA.md) |
| [Emgea](https://www.emgea.gov.br) | — | Lê o comunicado da página inicial | ⏸️ vendas suspensas, segundo a própria Emgea |

## Limites conhecidos (honestos)

- **Caixa:** o formato da planilha **não foi conferido** com um arquivo real, porque a nuvem é bloqueada. O leitor procura as colunas pelo nome e aceita variações. A primeira planilha de verdade pode mostrar ajustes a fazer: se o app avisar "não achei as colunas", me mande o arquivo.
- **Tribunais estaduais (TJs):** não estão no app. Cada TJ publica de um jeito e muitas vezes só pelo site do leiloeiro, que não é fonte oficial. Isso fica para uma próxima versão, uma fonte por vez.
- **Outros bancos** (Santander, Itaú, Bradesco…) vendem por leiloeiros privados. Ficaram de fora pela regra "só fontes oficiais".
- **Datas e preços** podem mudar depois da varredura. O que vale é o edital no site da fonte, e o link está em cada ficha.

## Como uma fonte vira dado

1. `coletor/fontes/<fonte>.mjs` baixa a página ou a API, com pausa de 700 ms e user-agent `RadarDeLeiloes/1.0`.
2. `converter()` transforma o anúncio num registro padrão: id, título, tipo, UF, cidade, preço, avaliação, desconto, datas, natureza, texto e link.
3. `js/analise.js` aplica as regras (judicial × extrajudicial, ocupação, dívidas, ações, financiamento…) e dá a cor e a nota.
4. Com chave de IA, `coletor/ia.mjs` lê o edital e devolve pontos com **trecho citado**. Ponto sem trecho real é descartado.
5. `coletor/varrer.mjs` grava `data/imoveis/UF.json`, `data/indice.json`, `data/novos.json` e `data/relatorio.json`.
