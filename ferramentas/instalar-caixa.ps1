# Instala no Windows a coleta diária da Caixa. Rodar uma vez, no PowerShell, dentro da pasta radar-de-leiloes:
#   powershell -ExecutionPolicy Bypass -File ferramentas\instalar-caixa.ps1
# Para remover:  powershell -ExecutionPolicy Bypass -File ferramentas\instalar-caixa.ps1 -Remover
param([string]$Hora = '08:00', [switch]$Remover)
$ErrorActionPreference = 'Stop'
$tarefa = 'Radar de Leiloes - Caixa'
$dados = Join-Path $env:LOCALAPPDATA 'RadarCaixa'
$arqToken = Join-Path $dados 'token.txt'

if ($Remover) {
  Unregister-ScheduledTask -TaskName $tarefa -Confirm:$false -ErrorAction SilentlyContinue
  if (Test-Path $arqToken) { Remove-Item $arqToken }
  Write-Host 'Pronto: a tarefa e o token foram apagados deste computador.'
  exit 0
}

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node -or [int]((& node -p 'process.versions.node').Split('.')[0]) -lt 22) {
  Write-Host 'Falta o Node 22 ou mais novo. Instale por https://nodejs.org/pt/download e rode este arquivo de novo.'
  exit 1
}
New-Item -ItemType Directory -Force -Path $dados | Out-Null

Write-Host '1 de 3: testando se a Caixa aceita este computador (nada é enviado)...'
& node (Join-Path $PSScriptRoot 'baixar-caixa.mjs') '--so-baixar'
if ($LASTEXITCODE -ne 0) { Write-Host 'A Caixa não entregou a lista completa. Não agendei nada. Veja o motivo acima.'; exit 1 }

Write-Host '2 de 3: token do GitHub. Cole aqui (não aparece na tela) e aperte Enter.'
$token = Read-Host -AsSecureString
if ($token.Length -eq 0) { Write-Host 'Nenhum token colado. Não agendei nada.'; exit 1 }
# Protegido pelo Windows (DPAPI): só este usuário, neste computador, consegue abrir.
$token | ConvertFrom-SecureString | Set-Content -Path $arqToken

Write-Host '3 de 3: agendando uma vez por dia...'
$rodar = Join-Path $PSScriptRoot 'rodar-caixa.ps1'
$acao = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$rodar`""
$quando = New-ScheduledTaskTrigger -Daily -At $Hora
# StartWhenAvailable: se o computador estava desligado na hora, roda quando ligar.
$ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
Register-ScheduledTask -TaskName $tarefa -Action $acao -Trigger $quando -Settings $ajustes -Force | Out-Null
Write-Host "Pronto: todo dia às $Hora. Enviando agora a lista que acabou de ser baixada..."
& $rodar
Get-Content (Join-Path $dados 'coleta.log') -Tail 4 -Encoding UTF8
