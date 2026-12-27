#!/bin/bash
# Radar de Leilões — cria UM servidor grátis (Always Free) na Oracle, região São Paulo, e faz o TESTE de um pedido só:
#   1 pedido à Caixa (planilha oficial de SP) e 1 pedido ao BB (catálogo, página 1). Nada é automatizado aqui.
# Rodar no Cloud Shell da Oracle (ícone ">_" no topo do console). Pode rodar de novo: reaproveita o que já existe.
set -uo pipefail
# Todo o script fica dentro de uma função e só roda depois de lido inteiro: com "curl | bash", um comando que lesse
# a entrada padrão engoliria o resto do script e ele terminaria calado. A entrada dos comandos é /dev/null.
principal() {
NOME=radar-leiloes
CHAVE=~/.ssh/radar-leiloes-rsa   # RSA: o Cloud Shell da Oracle roda em modo FIPS e não aceita ED25519
ERRO=/tmp/radar-oci-erro.txt
UA='RadarDeLeiloes/1.0 (app pessoal; +https://github.com/newtonsanches/radar-de-leiloes)'
pare() { echo; echo "⛔ PAREI: $*"; echo "Nada foi cobrado. Mande uma foto desta tela para o Claude."; exit 1; }

T="${OCI_TENANCY:-}"
[ -n "$T" ] || pare "não achei a conta (OCI_TENANCY). Abra o Cloud Shell pelo ícone >_ do console da Oracle."
REG="${OCI_REGION:-}"; echo "Região: $REG"
case "$REG" in *sao*|*gru*|sa-saopaulo-1) ;; *) pare "a região do Cloud Shell é \"$REG\", não São Paulo (sa-saopaulo-1). Troque a região no topo do console e abra o Cloud Shell de novo.";; esac

echo "1/6 Rede..."
VCN=$(oci network vcn list -c "$T" --display-name $NOME --query 'data[0].id' --raw-output 2>/dev/null)
if [ -z "$VCN" ] || [ "$VCN" = "null" ]; then
  VCN=$(oci network vcn create -c "$T" --cidr-blocks '["10.0.0.0/16"]' --display-name $NOME --wait-for-state AVAILABLE --query 'data.id' --raw-output) || pare "não consegui criar a rede"
fi
IGW=$(oci network internet-gateway list -c "$T" --vcn-id "$VCN" --query 'data[0].id' --raw-output 2>/dev/null)
if [ -z "$IGW" ] || [ "$IGW" = "null" ]; then
  IGW=$(oci network internet-gateway create -c "$T" --vcn-id "$VCN" --is-enabled true --display-name $NOME --wait-for-state AVAILABLE --query 'data.id' --raw-output) || pare "não consegui criar a saída para a internet"
fi
RT=$(oci network vcn get --vcn-id "$VCN" --query 'data."default-route-table-id"' --raw-output)
oci network route-table update --rt-id "$RT" --force --route-rules "[{\"destination\":\"0.0.0.0/0\",\"destinationType\":\"CIDR_BLOCK\",\"networkEntityId\":\"$IGW\"}]" >/dev/null || pare "não consegui ligar a rota da internet"
SUB=$(oci network subnet list -c "$T" --vcn-id "$VCN" --query 'data[0].id' --raw-output 2>/dev/null)
if [ -z "$SUB" ] || [ "$SUB" = "null" ]; then
  SUB=$(oci network subnet create -c "$T" --vcn-id "$VCN" --cidr-block 10.0.0.0/24 --display-name $NOME --wait-for-state AVAILABLE --query 'data.id' --raw-output) || pare "não consegui criar a sub-rede"
fi

echo "2/6 Chave de acesso (fica só no seu Cloud Shell)..."
[ -f $CHAVE.pub ] || ssh-keygen -q -t rsa -b 4096 -N '' -f $CHAVE || pare "não consegui gerar a chave de acesso"
[ -s $CHAVE.pub ] || pare "a chave de acesso não foi criada ($CHAVE.pub)"

echo "3/6 Servidor grátis..."
# Reaproveita um servidor já pedido antes (mesmo se a conexão caiu no meio): não cria outro.
EXIST=$(oci compute instance list -c "$T" --display-name $NOME --query "data[?\"lifecycle-state\"!='TERMINATED' && \"lifecycle-state\"!='TERMINATING'] | [0].[id,\"lifecycle-state\"]" --output text 2>/dev/null)
INST=$(echo "$EXIST" | awk '{print $1}' | grep '^ocid1\.instance' || true)
[ -n "$INST" ] || echo "   Nenhum servidor pedido antes; pedindo um novo."
if [ -n "$INST" ]; then
  EST=$(echo "$EXIST" | awk '{print $2}'); echo "   Já existe um servidor (estado: $EST). Usando esse."
  [ "$EST" = STOPPED ] && oci compute instance action --instance-id "$INST" --action START >/dev/null
  oci compute instance get --instance-id "$INST" --wait-for-state RUNNING --max-wait-seconds 900 >/dev/null 2>"$ERRO" || pare "o servidor não ligou. Motivo: $(head -c 300 "$ERRO")"
fi
if [ -z "$INST" ] || [ "$INST" = "null" ]; then
  AD=$(oci iam availability-domain list -c "$T" --query 'data[0].name' --raw-output)
  limite() { grep -qi 'too many requests\|TooManyRequests\|"status": *429' "$ERRO"; }
  pedir() { # $1 forma, $2 config. Se a Oracle disser "Too many requests", espera 3 minutos e tenta UMA vez mais.
    local id; id=$(tentar "$@") && { echo "$id"; return 0; }
    limite || return 1
    echo "   (a Oracle pediu calma: \"Too many requests\". Esperando 3 minutos para tentar uma vez mais...)" >&2
    sleep 180; tentar "$@"
  }
  tentar() { # $1 forma, $2 config da forma (ou vazio)
    IMG=$(oci compute image list -c "$T" --operating-system "Canonical Ubuntu" --operating-system-version "24.04" --shape "$1" --sort-by TIMECREATED --query 'data[0].id' --raw-output)
    [ -n "$IMG" ] && [ "$IMG" != "null" ] || { echo "não achei a imagem Ubuntu 24.04 para $1" >"$ERRO"; return 1; }
    oci compute instance launch -c "$T" --availability-domain "$AD" --shape "$1" ${2:+--shape-config "$2"} \
      --image-id "$IMG" --subnet-id "$SUB" --assign-public-ip true --display-name $NOME \
      --ssh-authorized-keys-file $CHAVE.pub --query 'data.id' --raw-output 2>"$ERRO"
  }
  # Ambas as formas estão na lista Always Free da Oracle. A1 (ARM) pequena: 1 OCPU e 6 GB (o grátis vai até 4 OCPU e 24 GB).
  semvaga() { grep -qi 'out of host capacity\|OutOfCapacity\|LimitExceeded\|service limit' "$ERRO"; }
  motivo() { grep -o '"message": *"[^"]*"' "$ERRO" | head -1 | sed 's/"message": *//'; [ -s "$ERRO" ] && ! grep -q '"message"' "$ERRO" && head -c 300 "$ERRO"; }
  INST=$(pedir VM.Standard.A1.Flex '{"ocpus":1,"memoryInGBs":6}') || INST=""
  INST=$(echo "$INST" | grep -o 'ocid1\.instance[^ ]*' | head -1)
  if [ -z "$INST" ]; then
    semvaga || limite || pare "a Oracle recusou criar o servidor A1. Motivo dado por ela: $(motivo)"
    echo "   (A1 recusado agora: $(motivo); tentando a forma grátis E2.1.Micro)"
    INST=$(pedir VM.Standard.E2.1.Micro "") || INST=""
    INST=$(echo "$INST" | grep -o 'ocid1\.instance[^ ]*' | head -1)
    if [ -z "$INST" ]; then
      { semvaga || limite; } && pare "a Oracle não tem vaga grátis em São Paulo agora, ou pediu para esperar ($(motivo)). É comum: tente de novo daqui a 1 hora ou mais, colando a mesma linha."
      pare "a Oracle recusou criar o servidor E2.1.Micro. Motivo dado por ela: $(motivo)"
    fi
  fi
fi
echo "   Esperando o servidor ficar pronto (se a conexão cair, cole a mesma linha: ele continua daqui)..."
oci compute instance get --instance-id "$INST" --wait-for-state RUNNING --max-wait-seconds 900 >/dev/null 2>"$ERRO" || pare "o servidor não ligou. Motivo: $(head -c 300 "$ERRO")"
IP=$(oci compute instance list-vnics --instance-id "$INST" --query 'data[0]."public-ip"' --raw-output)
echo "   Servidor: $IP"

echo "4/6 Esperando o servidor ligar..."
for i in $(seq 1 30); do ssh -q -o StrictHostKeyChecking=accept-new -o ConnectTimeout=5 -i $CHAVE ubuntu@"$IP" true && break; sleep 10; done

echo "5/6 TESTE da Caixa (1 pedido: planilha oficial de SP)..."
echo "6/6 TESTE do BB (1 pedido: catálogo, página 1)..."
ssh -q -i $CHAVE ubuntu@"$IP" "UA='$UA' bash -s" <<'TESTE'
olhar() { # $1 nome, $2 arquivo, $3 código HTTP
  if [ "$3" = "200" ] && ! grep -qiE 'captcha|radware|perfdrive|validate\.perfdrive|access denied' "$2"; then echo "   ✅ $1 ACEITOU (HTTP 200, $(wc -c <"$2") bytes)"; else echo "   ❌ $1 BARROU (HTTP $3)"; fi
  echo "   começo da resposta: $(head -c 200 "$2" | tr -d '\r' | tr '\n' ' ')"
}
c=$(curl -sS -m 90 -A "$UA" -o /tmp/caixa.csv -w '%{http_code}' https://venda-imoveis.caixa.gov.br/listaweb/Lista_imoveis_SP.csv)
olhar Caixa /tmp/caixa.csv "$c"
sleep 5
b=$(curl -sS -m 60 -A "$UA" -o /tmp/bb.json -w '%{http_code}' -X POST -H 'content-type: application/x-www-form-urlencoded; charset=UTF-8' -H 'x-requested-with: XMLHttpRequest' --data 'pagina=1' https://www.seuimovelbb.com.br/catalogo)
olhar BB /tmp/bb.json "$b"
TESTE
echo
echo "✅ TESTE FEITO. Mande ao Claude uma foto das linhas com ✅/❌ acima. Nenhum outro pedido foi feito."
}
principal "$@" </dev/null
