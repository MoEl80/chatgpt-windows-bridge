# Helpers shared by setup, install and restart. Never manage a task owned by another checkout.
function Assert-BridgeTaskOwner($Task, [string]$Folder) {
  if (-not $Task) { return }
  $expected = '"' + (Join-Path $Folder 'run-server.vbs') + '"'
  $actions = @($Task.Actions)
  if ($actions.Count -ne 1 -or
      [System.IO.Path]::GetFileName($actions[0].Execute) -ine 'wscript.exe' -or
      $actions[0].Arguments -ine $expected) {
    throw "Scheduled task '$($Task.TaskName)' belongs to another installation or has an unexpected action. Choose a different -TaskName."
  }
}
function Get-OwnedBridgeTask([string]$TaskName, [string]$Folder) {
  $task = Get-ScheduledTask -TaskPath '\' -ErrorAction Stop | Where-Object { $_.TaskName -ieq $TaskName }
  Assert-BridgeTaskOwner $task $Folder
  return $task
}

function Stop-BridgeProcesses([string]$Folder) {
  # Recognize legacy cmd launchers and the new shell-free Node supervisor only.
  $legacy = [regex]::Escape((Join-Path $Folder '.state\server.log'))
  $launch = [regex]::Escape((Join-Path $Folder 'launch.mjs'))
  $matches = Get-CimInstance Win32_Process -Filter "Name='cmd.exe' OR Name='node.exe'" | Where-Object {
    ($_.Name -eq 'cmd.exe' -and $_.CommandLine -match $legacy) -or
    ($_.Name -eq 'node.exe' -and $_.CommandLine -match ('"' + $launch + '"(?:\s|$)'))
  }
  foreach ($proc in $matches) {
    & taskkill.exe /PID $proc.ProcessId /T /F | Out-Null
    if ($LASTEXITCODE -ne 0 -and (Get-Process -Id $proc.ProcessId -ErrorAction SilentlyContinue)) {
      throw "Could not stop bridge process $($proc.ProcessId)."
    }
  }
}
