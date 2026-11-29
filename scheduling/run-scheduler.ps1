# run-scheduler.ps1 - what the Windows task runs. One scheduler pass, output added to the log.
# You can also run it by hand to see exactly what the task sees:
#   powershell -ExecutionPolicy Bypass -File scheduling\run-scheduler.ps1
param([string]$Node = 'node')
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$LogDir = Join-Path $Root 'data\logs'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$Log = Join-Path $LogDir 'scheduler.log'
Set-Location $Root
# 2>&1 so errors land in the log too; Out-File utf8 so the log is readable in any editor.
& $Node (Join-Path $Root 'bin\scheduler.mjs') --fire 2>&1 | ForEach-Object { "$_" } | Out-File -FilePath $Log -Append -Encoding utf8
exit $LASTEXITCODE
