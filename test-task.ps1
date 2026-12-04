# Opt-in Windows integration test. Creates a uniquely named temporary scheduled task,
# never runs the real bridge/tunnel, and removes only its own fixture task.
$ErrorActionPreference = 'Stop'
$source = Split-Path -Parent $MyInvocation.MyCommand.Definition
$root = Join-Path $env:TEMP ('cgb task test ' + [Guid]::NewGuid().ToString('N'))
$taskName = 'CgbReview-' + [Guid]::NewGuid().ToString('N')
$first = Join-Path $root 'first'
$second = Join-Path $root 'second'
New-Item -ItemType Directory -Path $first,$second -Force | Out-Null
try {
  foreach ($folder in $first,$second) {
    Copy-Item -Path (Join-Path $source 'install-task.ps1'),(Join-Path $source 'restart.ps1'),(Join-Path $source 'task-safety.ps1') -Destination $folder
    [IO.File]::WriteAllText((Join-Path $folder 'launch.mjs'),"import fs from 'node:fs'; fs.appendFileSync('fixture-runs.txt','run\n'); console.log('FIXTURE_ONLY');")
  }
  & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File (Join-Path $first 'install-task.ps1') -TaskName $taskName -Port 18797
  if ($LASTEXITCODE -ne 0) { throw 'fixture installation failed' }
  $runs = Join-Path $first 'fixture-runs.txt'
  for ($i=0; $i -lt 20 -and -not (Test-Path -LiteralPath $runs); $i++) { Start-Sleep -Milliseconds 500 }
  if (-not (Test-Path -LiteralPath $runs)) {
    Get-ScheduledTask -TaskName $taskName | Get-ScheduledTaskInfo | Select-Object LastTaskResult,LastRunTime | Format-List
    Get-Content -LiteralPath (Join-Path $first 'run-server.vbs')
    throw 'fixture launch did not run'
  }
  'PASS actual scheduled task and VBS launcher'
  # The other checkout must not be able to restart or remove this task.
  . (Join-Path $second 'task-safety.ps1')
  try { Get-OwnedBridgeTask $taskName $second | Out-Null; throw 'collision unexpectedly accepted' }
  catch { if ($_.Exception.Message -notmatch 'belongs to another installation') { throw } }
  'PASS actual cross-checkout task collision refused'
  & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File (Join-Path $first 'restart.ps1') -TaskName $taskName
  if ($LASTEXITCODE -ne 0) { throw 'fixture restart failed' }
  for ($i=0; $i -lt 20 -and @(Get-Content -LiteralPath $runs).Count -lt 2; $i++) { Start-Sleep -Milliseconds 500 }
  if (@(Get-Content -LiteralPath $runs).Count -lt 2) { throw 'fixture restart not observed' }
  'PASS actual restart'
} finally {
  . (Join-Path $first 'task-safety.ps1')
  $owned = Get-OwnedBridgeTask $taskName $first
  if ($owned) {
    & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File (Join-Path $first 'install-task.ps1') -TaskName $taskName -Remove
    if ($LASTEXITCODE -ne 0) { throw "fixture cleanup failed: $taskName" }
  }
  if (Get-OwnedBridgeTask $taskName $first) { throw "fixture task remains: $taskName" }
  Remove-Item -LiteralPath $root -Recurse -Force
  'PASS isolated task cleanup'
}
