# Usado pela tarefa agendada: abre o token protegido, roda a coleta e anota o resultado em coleta.log.
$dados = Join-Path $env:LOCALAPPDATA 'RadarCaixa'
$log = Join-Path $dados 'coleta.log'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ((Test-Path $log) -and (Get-Item $log).Length -gt 1MB) { Remove-Item $log }
"--- $(Get-Date -Format 'dd/MM/yyyy HH:mm')" | Out-File $log -Append -Encoding utf8
try {
  $seguro = Get-Content (Join-Path $dados 'token.txt') -ErrorAction Stop | ConvertTo-SecureString -ErrorAction Stop
  $env:GITHUB_TOKEN = (New-Object System.Net.NetworkCredential('', $seguro)).Password
  & node (Join-Path $PSScriptRoot 'baixar-caixa.mjs') | Out-File $log -Append -Encoding utf8
} catch {
  "Falhou: $($_.Exception.Message)" | Out-File $log -Append -Encoding utf8
} finally {
  Remove-Item Env:GITHUB_TOKEN -ErrorAction SilentlyContinue
}
