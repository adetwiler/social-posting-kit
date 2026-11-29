# windows-task.ps1 - run the scheduler every 5 minutes with Windows Task Scheduler.
#
#   powershell -ExecutionPolicy Bypass -File scheduling\windows-task.ps1            install (or update)
#   powershell -ExecutionPolicy Bypass -File scheduling\windows-task.ps1 -Minutes 10
#   powershell -ExecutionPolicy Bypass -File scheduling\windows-task.ps1 -Status
#   powershell -ExecutionPolicy Bypass -File scheduling\windows-task.ps1 -RunNow
#   powershell -ExecutionPolicy Bypass -File scheduling\windows-task.ps1 -Uninstall
#
# Normal window: the task runs while you are signed in to Windows. A PowerShell window may flash
# for a moment every few minutes.
# "Run as administrator" window: the task runs whether you are signed in or not, with no window.
#
# It runs: node bin\scheduler.mjs --fire   and writes what happened to data\logs\scheduler.log
# Only APPROVED queue rows are ever posted.
param(
  [int]$Minutes = 5,
  [switch]$Uninstall,
  [switch]$Status,
  [switch]$RunNow
)
$ErrorActionPreference = 'Stop'
$TaskName = 'SocialPostingKit Scheduler'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$Runner = Join-Path $PSScriptRoot 'run-scheduler.ps1'

if ($Uninstall) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host "Removed the task '$TaskName'. Nothing will post on a timer now."
  exit 0
}
if ($Status) {
  $t = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  if (-not $t) { Write-Host "Not installed."; exit 0 }
  $i = Get-ScheduledTaskInfo -TaskName $TaskName
  Write-Host "State:       $($t.State)"
  Write-Host "Last run:    $($i.LastRunTime)  (result $($i.LastTaskResult); 0 means it ran fine)"
  Write-Host "Next run:    $($i.NextRunTime)"
  Write-Host "Log:         $(Join-Path $Root 'data\logs\scheduler.log')"
  exit 0
}
if ($RunNow) { Start-ScheduledTask -TaskName $TaskName; Write-Host "Started. Check data\logs\scheduler.log in a minute."; exit 0 }

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { throw "Node was not found. Install Node 22 or newer (README step 1), then open a NEW PowerShell window." }

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$taskArgs = "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$Runner`" -Node `"$node`""
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $taskArgs -WorkingDirectory $Root
# -Once with a repetition interval and no duration repeats forever (Windows 10 and 11).
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes $Minutes)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$user = "$env:USERDOMAIN\$env:USERNAME"
if ($isAdmin) {
  $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType S4U -RunLevel Limited
  $mode = 'runs whether you are signed in or not, no window'
} else {
  $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
  $mode = 'runs while you are signed in'
}
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Write-Host "Installed '$TaskName': every $Minutes minutes, $mode."
Write-Host "Node:  $node"
Write-Host "Log:   $(Join-Path $Root 'data\logs\scheduler.log')"
Write-Host "Check: powershell -ExecutionPolicy Bypass -File scheduling\windows-task.ps1 -Status"
