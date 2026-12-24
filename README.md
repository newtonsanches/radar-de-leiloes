# 🏠 Radar de Leilões

App instalável no celular (PWA) que junta, num só lugar, imóveis à venda em **leilão e venda direta de fontes públicas e oficiais**. Ele faz uma **triagem do texto** de cada imóvel e de cada edital: se a venda é judicial ou extrajudicial, se o imóvel está ocupado, quem paga as dívidas de condomínio e IPTU, se aceita financiamento, e outros pontos.

> ⚠️ A triagem é automática. Ela **não é parecer jurídico**. Antes de dar um lance, leia o edital inteiro e a matrícula atualizada e, se possível, fale com um advogado.

## O que tem no app

| Aba | Para que serve |
|---|---|
| 🏠 Imóveis | Lista do Brasil inteiro, com filtros por estado, cidade ou raio em km, tipo, judicial ou extrajudicial, risco, preço e desconto. Cada imóvel tem um semáforo 🔴🟡🟢 e uma ficha com Resumo, Riscos (com o trecho do texto que gerou cada alerta), IA, Custos e Próximos passos. |
| 📋 Meu funil | Os imóveis que você está acompanhando, em etapas (interesse, visita, matrícula, lance…), com notas, checklist e custos. |
| 🛰️ Fontes | De onde veio cada dado, quando foi lido e o que deu errado. Aqui também se envia a planilha da Caixa. |
| 📚 Aprender | Explicação didática: judicial × extrajudicial, 1º e 2º leilão, preço vil, ocupação, dívidas, custos. |
| ⚙️ Ajustes | Chave de IA (Gemini, Claude ou OpenAI), token do GitHub (para o botão "varrer agora" e para os avisos), percentuais de custos. |

## Fontes

Veja [docs/FONTES.md](docs/FONTES.md). Resumo:

- **VendasGov / SPU**: imóveis da União. Lidos pela API pública, com o edital.
- **Banco do Brasil**, pelo catálogo público seuimovelbb.com.br.
- **CEHAS / Justiça Federal de SP**: hastas públicas unificadas, judiciais. O app lê os editais em PDF.
- **Caixa**: a Caixa recusa acesso de servidores na nuvem. A planilha oficial entra pelo app ou por um script no seu computador. Veja [docs/CAIXA.md](docs/CAIXA.md).
- **Emgea**: as vendas estão suspensas. O app só mostra o comunicado.

## Como funciona

```
GitHub Actions (todo dia, ou só às segundas)
  └─ coletor/varrer.mjs: lê as fontes → analisa (regras + IA opcional) → grava data/*.json
        └─ envia aviso (push) para o celular quando aparece imóvel novo nos seus filtros
GitHub Pages
  └─ o app (index.html + js/) lê data/*.json e mostra a lista
```

- **Sem servidor e sem banco de dados.** Os dados são arquivos JSON no próprio repositório.
- **Login Google opcional** (no endereço do Firebase): cada pessoa guarda o próprio funil, filtros e custos na conta (Firestore, regras em `firestore.rules`). Sem login, tudo funciona salvo no aparelho.
- **Suas chaves ficam no aparelho** (chave de IA, token do GitHub) ou nos *secrets* do GitHub. Nada vai para terceiros.
- **Dados pessoais:** os editais judiciais trazem nomes e CPF das partes. O coletor apaga o polo passivo e todo CPF e CNPJ antes de gravar.

## Rodar no computador

```bash
npm install
npm test                                   # testes com amostras reais das fontes
node coletor/varrer.mjs --sem-avisos       # varredura (opções: --fontes=bb,vendasgov  --sem-ia)
python3 -m http.server 8765                # abre o app em http://localhost:8765
```

## Documentos

- [docs/COMO-PUBLICAR.md](docs/COMO-PUBLICAR.md): passo a passo para colocar no ar, com os links.
- [docs/FONTES.md](docs/FONTES.md): cada fonte, o que ela traz e os limites.
- [docs/CAIXA.md](docs/CAIXA.md): como trazer os imóveis da Caixa.
- [docs/DECISOES.md](docs/DECISOES.md): por que o app é assim.
- [CLAUDE.md](CLAUDE.md): regras para quem for mexer no código.
