# Imóveis da Caixa

## Por que não é automático

A Caixa publica a lista oficial de imóveis à venda numa planilha por estado. Só que o site dela **recusa acesso vindo de servidores na nuvem** (responde "403 – proibido"), e é na nuvem que a varredura do GitHub roda. O app **não contorna** esse bloqueio. Ele lê a planilha que você baixa pela sua internet, que a Caixa aceita normalmente.

Há três caminhos, do mais simples ao mais automático:

## Caminho 1: pelo celular, no próprio app

1. Abra a página de download da Caixa: https://venda-imoveis.caixa.gov.br/sistema/download-lista.asp
2. Escolha o estado e baixe a lista (arquivo `.csv`).
3. No Radar, vá em **🛰️ Fontes → Caixa → 📂 Escolher planilhas** (pode escolher várias de uma vez).
4. Na hora, o app analisa a planilha e mostra os imóveis **neste aparelho**.
5. Se você cadastrou o token do GitHub (em Ajustes), o app também envia a planilha ao repositório. A varredura da Caixa roda sozinha e, em poucos minutos, os imóveis aparecem em todos os seus aparelhos.

## Caminho 2: pelo computador, os 27 estados de uma vez

Precisa do Node 22 ou mais novo: https://nodejs.org/pt/download

```bash
git clone https://github.com/newtonsanches/radar-de-leiloes.git
cd radar-de-leiloes
npm install
# Windows (PowerShell):  $env:GITHUB_TOKEN="github_pat_..."
# Mac/Linux:             export GITHUB_TOKEN=github_pat_...
node ferramentas/baixar-caixa.mjs
```

- O token é o mesmo do app (veja o passo 6 de [COMO-PUBLICAR.md](COMO-PUBLICAR.md)).
- Só alguns estados: `node ferramentas/baixar-caixa.mjs --ufs=SP,MG,GO`
- Só baixar, sem enviar: `--so-baixar`. Os arquivos ficam em `data/entrada/caixa/`.
- O script faz uma pausa de 1,5 s entre um estado e outro.

## Caminho 3: agendar no computador (semanal)

**Windows:** Agendador de Tarefas → Criar Tarefa Básica → Semanal → Iniciar um programa:
- Programa: `node`
- Argumentos: `ferramentas\baixar-caixa.mjs`
- Iniciar em: a pasta `radar-de-leiloes`

Grave o token como variável de ambiente do usuário. Abra Configurações → Sistema → Sobre → Configurações avançadas do sistema → Variáveis de Ambiente e crie `GITHUB_TOKEN`.

**Mac:** `crontab -e` e acrescente, por exemplo, toda segunda às 7h:
```
0 7 * * 1 cd ~/radar-de-leiloes && GITHUB_TOKEN=github_pat_... /usr/local/bin/node ferramentas/baixar-caixa.mjs
```
(Confira o caminho do node com `which node`.)

O computador precisa estar ligado no horário.

## Atenção

- **O formato da planilha ainda não foi conferido com um arquivo real.** Se o app disser que não achou as colunas, me mande a planilha que eu ajusto o leitor.
- Na Caixa, a venda costuma ser **extrajudicial** (o banco retomou o imóvel pela Lei 9.514/97). As regras de cada modalidade (leilão, licitação aberta, venda direta) estão no edital de cada imóvel.
