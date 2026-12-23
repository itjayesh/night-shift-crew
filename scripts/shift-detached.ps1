# Starts a crew shift in its own window so nothing else can stop it. Console output goes to runs/console-<time>.txt.
# Keeps Windows awake while the shift runs, and if the crew process crashes (for example a network error after
# a sleep), starts it again: the crew then continues the same shift from its saved checkpoints.
# Usage: Start-Process powershell -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','scripts\shift-detached.ps1','-MaxIssues','12','-ShiftHours','8'
param([string]$MaxIssues = '12', [string]$ShiftHours = '8', [string]$GateTimeoutMin = '15')
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$env:MAX_ISSUES_PER_NIGHT = $MaxIssues
$env:SHIFT_HOURS = $ShiftHours
$env:GATE_TIMEOUT_MIN = $GateTimeoutMin

Add-Type -Namespace NightShift -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);'
[NightShift.Power]::SetThreadExecutionState([uint32]'0x80000001') | Out-Null   # ES_CONTINUOUS | ES_SYSTEM_REQUIRED

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$console = Join-Path $root "runs\console-$stamp.txt"
$deadline = (Get-Date).AddHours([double]$ShiftHours).AddMinutes(20)
"started $(Get-Date -Format o) max=$MaxIssues hours=$ShiftHours pid=$PID" | Set-Content $console
while ($true) {
  node src/crew.mjs *>> $console
  $code = $LASTEXITCODE
  "exited $(Get-Date -Format o) code=$code" | Add-Content $console
  if ($code -eq 0 -or (Get-Date) -gt $deadline -or (Test-Path (Join-Path $root 'STOP'))) { break }
  "crew crashed, starting it again in 60s to continue the shift" | Add-Content $console
  Start-Sleep -Seconds 60
}
