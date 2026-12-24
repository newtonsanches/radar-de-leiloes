# Como colocar o Radar de Leilões no ar

O app mora no repositório público `radar-de-leiloes`. Os passos 1 e 2 já foram feitos em 20/12/2026; ficam aqui como registro.

## 1. Criar o repositório (você)
1. Abra https://github.com/new
2. Repository name: `radar-de-leiloes`
3. Marque **Public**. O GitHub Pages grátis exige repositório público. Os dados são públicos (vêm de sites oficiais), e suas chaves **não** vão para o repositório.
4. Não marque nada mais e toque em **Create repository**.

## 2. Dar acesso ao Claude (você)
1. Abra https://github.com/apps/claude/installations/select_target
2. Escolha a sua conta e, em **Repository access**, inclua `radar-de-leiloes`. Salve.

## 3. Ligar o site, o GitHub Pages (você)
1. Abra https://github.com/newtonsanches/radar-de-leiloes/settings/pages
2. Em **Source**, escolha **Deploy from a branch**.
3. Branch: **main**, pasta **/ (root)**. Toque em **Save**.
4. O GitHub Pages (https://newtonsanches.github.io/radar-de-leiloes/) serve os dados da varredura e leva quem abre o app para o endereço oficial, https://radar-de-leiloes.web.app/
5. No celular, abra o link e use **Adicionar à tela inicial** para instalar.

## 4. Chave nova do Gemini, para a IA ler os editais (opcional, recomendado)
1. Abra https://aistudio.google.com/apikey e toque em **Create API key**. Copie a chave.
2. Abra https://github.com/newtonsanches/radar-de-leiloes/settings/secrets/actions/new
3. Name: `GEMINI_API_KEY`. Secret: cole a chave. Toque em **Add secret**.
4. Se quiser que o app também use a IA na hora (botão "Analisar com IA" na ficha), cole a mesma chave em **⚙️ Ajustes → IA**. Ela fica só no aparelho.

> No plano gratuito do Gemini, o Google pode usar o que é enviado para melhorar os produtos dele (veja os termos em https://ai.google.dev/gemini-api/terms). O que vai são os textos públicos dos editais, não dados seus.

## 5. Escolher a frequência da varredura (opcional)
O padrão é **diária**, às 06h23 de Brasília. Para semanal (às segundas):
1. Abra https://github.com/newtonsanches/radar-de-leiloes/settings/variables/actions/new
2. Name: `RADAR_FREQUENCIA`. Value: `semanal`. Toque em **Add variable**.

Para rodar na hora: botão 🔄 no app (precisa do passo 6) ou https://github.com/newtonsanches/radar-de-leiloes/actions/workflows/varredura.yml → **Run workflow**.

## 6. Token do GitHub no app (para 🔄 varrer agora, enviar a planilha da Caixa e ligar avisos)
1. Abra https://github.com/settings/personal-access-tokens/new
2. Token name: `Radar de Leilões`. Expiration: 1 ano.
3. Repository access: **Only select repositories** → `radar-de-leiloes`.
4. Permissions → Repository permissions:
   - **Actions**: Read and write
   - **Contents**: Read and write
   - **Secrets**: Read and write
5. Toque em **Generate token** e copie (começa com `github_pat_`).
6. No app: **⚙️ Ajustes → GitHub**, cole e toque em Testar. O token fica só no aparelho.

## 7. Ligar os avisos no celular
1. Instale o app na tela inicial (passo 3.5). No iPhone, os avisos só funcionam com o app instalado (iOS 16.4 ou mais novo).
2. Ajuste os filtros na aba 🏠 Imóveis do jeito que você quer ser avisado (ex.: raio de 50 km de Campinas, até R$ 400 mil).
3. **⚙️ Ajustes → Avisos → Ligar avisos** e aceite a permissão.
4. Toque em **Testar aviso**.
5. A partir daí, cada varredura que achar imóvel **novo** nos seus filtros manda um aviso. Tocar no aviso abre a ficha.

## 8. Vitrine
Com tudo funcionando, e com o seu ok, eu acrescento o app em `apps.json` do repositório `newtonsanches.github.io`.

## Se algo der errado
- A aba **🛰️ Fontes** mostra o resultado de cada fonte na última varredura.
- Histórico das varreduras: https://github.com/newtonsanches/radar-de-leiloes/actions
- Se o passo "Gravar os dados" falhar com erro 403: abra https://github.com/newtonsanches/radar-de-leiloes/settings/actions, marque **Read and write permissions** em *Workflow permissions* e salve.

## Login com Google (Firebase, projeto "Radares")
Sem cartão: tudo no plano grátis (Spark). Se algum passo pedir faturamento, pare e avise o Claude.
1. Criar o projeto: https://console.firebase.google.com/ → **Criar um projeto** → nome **Radares** → confira o ID embaixo do nome (o ideal é `radares`; se o Google mostrar outro, como `radares-1a2b3`, tudo bem, anote) → Google Analytics **desligado** → **Criar projeto**.
2. Ligar o login: no projeto, menu **Criação → Authentication** (ou https://console.firebase.google.com/project/radares/authentication/providers se o ID for `radares`) → **Vamos começar** → **Google** → **Ativar** → escolha seu e-mail em *E-mail de suporte* → **Salvar**.
3. Configurar o resto: abra https://shell.cloud.google.com/?show=terminal, cole a linha abaixo e aperte Enter (se o Google pedir, toque em **Autorizar**). O script acha o projeto pelo nome "Radares":
   `curl -fsSL https://raw.githubusercontent.com/newtonsanches/radar-de-leiloes/main/infra/configurar-firebase.sh | bash`
4. No fim aparece `PROJETO=... NUMERO=... SITE=...`: mande essa linha ao Claude. Ele grava em `infra/projeto.json`, e o `publicar.yml` passa a publicar.
