# Starts a crew shift in its own window so nothing else can stop it. Console output goes to runs/console-<time>.txt.
# Usage: Start-Process powershell -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','scripts\shift-detached.ps1','-MaxIssues','12','-ShiftHours','8'
param([string]$MaxIssues = '12', [string]$ShiftHours = '8', [string]$GateTimeoutMin = '15')
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$env:MAX_ISSUES_PER_NIGHT = $MaxIssues
$env:SHIFT_HOURS = $ShiftHours
$env:GATE_TIMEOUT_MIN = $GateTimeoutMin
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$console = Join-Path $root "runs\console-$stamp.txt"
"started $(Get-Date -Format o) max=$MaxIssues hours=$ShiftHours pid=$PID" | Set-Content $console
node src/crew.mjs *>> $console
"exited $(Get-Date -Format o) code=$LASTEXITCODE" | Add-Content $console
