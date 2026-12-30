# Imóveis da Caixa

## Por que não é automático

A Caixa publica a lista oficial de imóveis à venda numa planilha por estado. Só que o site dela **recusa acesso vindo de servidores na nuvem** (responde "403 – proibido"), e é na nuvem que a varredura do GitHub roda. O app **não contorna** esse bloqueio. Ele lê a planilha que você baixa pela sua internet, que a Caixa aceita normalmente.

Há dois caminhos:

## Caminho 1: pelo celular, no próprio app

1. Abra a página de download da Caixa: https://venda-imoveis.caixa.gov.br/sistema/download-lista.asp
2. Escolha o estado e baixe a lista (arquivo `.csv`).
3. No Radar, vá em **🛰️ Fontes → Caixa → 📂 Escolher planilhas** (pode escolher várias de uma vez).
4. Na hora, o app analisa a planilha e mostra os imóveis **neste aparelho**.
5. Se você cadastrou o token do GitHub (em Ajustes), o app também envia a planilha ao repositório. A varredura da Caixa roda sozinha e, em poucos minutos, os imóveis aparecem em todos os seus aparelhos.

## Caminho 2: pelo computador de casa, sozinho, todo dia

O programa vai à Caixa **uma vez por dia**, baixa a lista e envia ao Radar. Ele não usa login nem senha da Caixa.

**Quantos pedidos faz:** tenta primeiro um arquivo único com o Brasil inteiro (1 pedido). Se ele não existir, busca um arquivo por estado (27 pedidos, com 3 s entre eles). Se a Caixa recusar ou mostrar "não sou robô", o programa para na hora e só volta no dia seguinte.

### Instalar no Windows (uma vez)

1. Instale o Node 22 ou mais novo: https://nodejs.org/pt/download
2. Baixe o Radar: https://github.com/newtonsanches/radar-de-leiloes/archive/refs/heads/main.zip
3. Extraia o ZIP em uma pasta que não vá apagar, como `Documentos`.
4. Crie um token só para isto: https://github.com/settings/personal-access-tokens/new?name=Radar%20Caixa%20em%20casa&target_name=newtonsanches&expires_in=365&contents=write
5. No token, escolha **Only select repositories → radar-de-leiloes** e **Contents: Read and write**. Mais nada.
6. Abra a pasta extraída, clique na barra de endereço, digite `powershell` e aperte Enter.
7. Cole e aperte Enter: `powershell -ExecutionPolicy Bypass -File ferramentas\instalar-caixa.ps1`

O instalador testa a Caixa primeiro. Se ela recusar, ele avisa e não agenda nada. Se aceitar, pede o token (não aparece na tela) e agenda para as 8h. Se o computador estiver desligado nessa hora, a coleta roda quando você ligar e entrar no Windows.

- **Outro horário:** acrescente `-Hora 21:30` ao comando do passo 7.
- **Onde fica o token:** no próprio computador, protegido pelo Windows (DPAPI). Só o seu usuário consegue abrir. Nunca cole o token em conversa.
- **O que aconteceu em cada dia:** `%LOCALAPPDATA%\RadarCaixa\coleta.log`
- **Remover tudo:** `powershell -ExecutionPolicy Bypass -File ferramentas\instalar-caixa.ps1 -Remover`

### Mac, Linux ou uso manual

```bash
node ferramentas/baixar-caixa.mjs --so-baixar                    # só testa, não envia
GITHUB_TOKEN=github_pat_... node ferramentas/baixar-caixa.mjs    # baixa e envia
```

`--ufs=SP,MG` limita os estados. `--de-novo` ignora o limite de uma vez por dia: evite, porque há relato de bloqueio de internet de casa após cerca de 50 pedidos em poucos minutos.

## No app

A aba **🛰️ Fontes → Caixa** mostra a data da planilha mais antiga. Ela avisa se houver planilha com mais de 4 dias ou se a última coleta do computador falhou.

## O que foi e o que não foi conferido

- **Não conferido por nós:** a Caixa aceitar este programa em uma internet de casa, a existência do arquivo único e o formato exato da planilha. Só o primeiro teste no computador responde.
- **De onde veio a informação:** [relato no TabNews](https://www.tabnews.com.br/yandv/a-lista-de-imoveis-da-caixa-e-um-csv-por-estado-automatizar-isso-deu-mais-trabalho-do-que-parecia) (sem login, colunas, geração por volta das 22h, bloqueios) e [projeto caixa-imoveis](https://github.com/xnetinho/caixa-imoveis) (arquivo único, página de verificação).
- Se o app disser que não achou as colunas, me mande a planilha que eu ajusto o leitor.
- Na Caixa, a venda costuma ser **extrajudicial** (o banco retomou o imóvel pela Lei 9.514/97). As regras de cada modalidade (leilão, licitação aberta, venda direta) estão no edital de cada imóvel.
