#!/usr/bin/env bash
# Configuração única do Radar de Leilões no projeto Firebase "Radares".
# Rodar UMA vez no Cloud Shell, depois de criar o projeto e ligar o login com Google no console:
#   https://shell.cloud.google.com/?show=terminal
# Acha o projeto pelo NOME "Radares" (o ID pode ser radares ou outro que o Google sugeriu, ex.: radares-1a2b3).
# Para forçar um ID: ... | bash -s MEU-ID
# Cria (se ainda não existir): banco Firestore em São Paulo, app web, site radar-de-leiloes.web.app
# (ou radar-leiloes.web.app se o nome estiver ocupado), libera o endereço no login e cria a conta que o
# GitHub Actions do repositório newtonsanches/radar-de-leiloes usa para publicar, sem chave guardada.
# Não liga faturamento: se o Google pedir conta de faturamento, o script PARA e avisa, sem cobrar nada.
set -uo pipefail
NOME="Radares"
PROJETO="${1:-}"
REPO=newtonsanches/radar-de-leiloes
SITES=(radar-de-leiloes radar-leiloes)
CONTA=radar-leiloes-deploy
REGIAO=southamerica-east1

pare() { echo; echo "⛔ PAREI: $*"; echo "Nada foi cobrado. Mande uma foto desta tela para o Claude."; exit 1; }
confere() { # roda, e se a resposta falar de faturamento, para
  local saida; saida=$("$@" 2>&1); local st=$?
  if echo "$saida" | grep -qiE "billing|faturamento"; then pare "o Google pediu conta de faturamento em: $*"; fi
  [ $st -eq 0 ] || { echo "$saida" | tail -5; return $st; }
  return 0
}
tenta() { for i in 1 2 3 4 5 6; do confere "$@" && return 0; echo "  (aguardando o Google, tentativa $i)"; sleep 15; done; return 1; }

if [ -z "$PROJETO" ]; then
  ACHADOS=$(gcloud projects list --filter="name=$NOME AND lifecycleState=ACTIVE" --format='value(projectId)' 2>/dev/null)
  QTD=$(echo "$ACHADOS" | grep -c . || true)
  [ "$QTD" = "1" ] || pare "achei $QTD projetos com o nome \"$NOME\" ($(echo $ACHADOS)). Crie o projeto no console do Firebase com esse nome, ou rode de novo com o ID no fim: | bash -s ID-DO-PROJETO"
  PROJETO=$ACHADOS
fi
echo "Projeto: $PROJETO"
DEPLOY=$CONTA@$PROJETO.iam.gserviceaccount.com   # só depois de saber o ID do projeto
gcloud config set project "$PROJETO" --quiet >/dev/null 2>&1 || pare "não achei o projeto $PROJETO"
NUM=$(gcloud projects describe "$PROJETO" --format='value(projectNumber)') || pare "não consegui ler o projeto $PROJETO"
TOKEN=$(gcloud auth print-access-token)
api() { curl -sS -H "Authorization: Bearer $TOKEN" -H "x-goog-user-project: $PROJETO" -H 'content-type: application/json' "$@"; }

echo "1/7 Ligando os serviços (grátis)..."
tenta gcloud services enable firestore.googleapis.com firebasehosting.googleapis.com firebaserules.googleapis.com \
  identitytoolkit.googleapis.com iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  cloudresourcemanager.googleapis.com firebase.googleapis.com --quiet || pare "não consegui ligar os serviços"

echo "2/7 Banco Firestore em São Paulo..."
if ! gcloud firestore databases describe --database='(default)' >/dev/null 2>&1; then
  tenta gcloud firestore databases create --database='(default)' --location="$REGIAO" --type=firestore-native --quiet || pare "não consegui criar o banco"
fi

echo "3/7 App web do Firebase..."
APP=$(api "https://firebase.googleapis.com/v1beta1/projects/$PROJETO/webApps" | python3 -c "import json,sys;a=json.load(sys.stdin).get('apps',[]);print(a[0]['appId'] if a else '')")
if [ -z "$APP" ]; then
  api -X POST "https://firebase.googleapis.com/v1beta1/projects/$PROJETO/webApps" -d '{"displayName":"Radar de Leiloes"}' >/dev/null
  for i in 1 2 3 4 5 6 7 8; do sleep 5
    APP=$(api "https://firebase.googleapis.com/v1beta1/projects/$PROJETO/webApps" | python3 -c "import json,sys;a=json.load(sys.stdin).get('apps',[]);print(a[0]['appId'] if a else '')")
    [ -n "$APP" ] && break; done
fi
[ -n "$APP" ] || pare "não consegui criar o app web (o projeto foi criado pelo console do Firebase?)"

echo "4/7 Site..."
SITE=""
for S in "${SITES[@]}"; do
  if api "https://firebasehosting.googleapis.com/v1beta1/projects/$PROJETO/sites/$S" | grep -q "\"name\""; then SITE=$S; break; fi
  R=$(api -X POST "https://firebasehosting.googleapis.com/v1beta1/projects/$PROJETO/sites?siteId=$S" -d "{\"appId\":\"$APP\"}")
  if echo "$R" | grep -qiE "billing"; then pare "o Google pediu faturamento para criar o site"; fi
  if echo "$R" | grep -q "\"name\""; then SITE=$S; break; fi
  echo "  $S.web.app não está disponível; tentando o próximo nome."
done
[ -n "$SITE" ] || pare "nenhum dos nomes de site estava livre (${SITES[*]})"

echo "5/7 Liberando $SITE.web.app no login com Google..."
CFG=$(api "https://identitytoolkit.googleapis.com/admin/v2/projects/$PROJETO/config")
echo "$CFG" | grep -q authorizedDomains || pare "o login ainda não está ligado. No console: Authentication → Vamos começar → Google → Ativar → Salvar. Depois rode este comando de novo."
NOVO=$(echo "$CFG" | python3 -c "import json,sys;d=json.load(sys.stdin).get('authorizedDomains',[]);n=['$SITE.web.app','$SITE.firebaseapp.com'];print(json.dumps({'authorizedDomains':d+[x for x in n if x not in d]}))")
api -X PATCH "https://identitytoolkit.googleapis.com/admin/v2/projects/$PROJETO/config?updateMask=authorizedDomains" -d "$NOVO" >/dev/null \
  || pare "não consegui liberar o endereço no login"

echo "6/7 Conta de publicação (só Firebase deste projeto)..."
gcloud iam service-accounts describe "$DEPLOY" >/dev/null 2>&1 || \
  tenta gcloud iam service-accounts create "$CONTA" --display-name="Publicação do Radar de Leilões (GitHub Actions)" --quiet || pare "não consegui criar a conta de publicação"
for ROLE in roles/firebase.admin roles/serviceusage.serviceUsageConsumer; do
  tenta gcloud projects add-iam-policy-binding "$PROJETO" --member="serviceAccount:$DEPLOY" --role="$ROLE" --condition=None --quiet || pare "não consegui dar o papel $ROLE"
done

echo "7/7 Ligação com o GitHub (só o repositório $REPO: main publica; ramos claude/ só fazem prévia)..."
gcloud iam workload-identity-pools describe github --location=global >/dev/null 2>&1 || \
  tenta gcloud iam workload-identity-pools create github --location=global --display-name="GitHub" --quiet || pare "não consegui criar a ligação com o GitHub"
gcloud iam workload-identity-pools providers describe radar-de-leiloes --location=global --workload-identity-pool=github >/dev/null 2>&1 || \
  tenta gcloud iam workload-identity-pools providers create-oidc radar-de-leiloes --location=global --workload-identity-pool=github \
    --display-name="GitHub radar-de-leiloes" --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository=='$REPO' && (assertion.ref=='refs/heads/main' || assertion.ref.startsWith('refs/heads/claude/'))" --quiet \
  || pare "não consegui criar o provedor do GitHub"
tenta gcloud iam service-accounts add-iam-policy-binding "$DEPLOY" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$NUM/locations/global/workloadIdentityPools/github/attribute.repository/$REPO" --quiet \
  || pare "não consegui autorizar o GitHub"

echo
echo "✅ PRONTO. Site: https://$SITE.web.app"
echo "Mande ao Claude esta linha:  PROJETO=$PROJETO NUMERO=$NUM SITE=$SITE"
