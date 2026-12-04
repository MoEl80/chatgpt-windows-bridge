# ChatGPT Windows Bridge - restart.ps1: restarts the logon task cleanly. Stop-ScheduledTask alone
# leaves the cmd -> node -> tunnel-client tree running, so kill that tree first.
param([ValidatePattern('^[A-Za-z0-9_-]+$')][string]$TaskName = "ChatGPT-Windows-Bridge")
$here = Split-Path -Parent $MyInvocation.MyCommand.Definition
$ErrorActionPreference = 'Stop'
. (Join-Path $here 'task-safety.ps1')
if (-not (Get-OwnedBridgeTask $TaskName $here)) { throw "Scheduled task '$TaskName' not found." }
Stop-ScheduledTask -TaskPath '\' -TaskName $TaskName -ErrorAction SilentlyContinue
Stop-BridgeProcesses $here
Start-Sleep -Seconds 1
Start-ScheduledTask -TaskPath '\' -TaskName $TaskName
Write-Host "Restarted '$TaskName'."
