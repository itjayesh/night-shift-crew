# Runs one Tirion build prompt plus the test suite in its own window, logging to runs/build/<name>-console.txt.
# Usage: Start-Process powershell -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','scripts\build-detached.ps1','prompts\xx.md'
param([Parameter(Mandatory = $true)][string]$PromptFile, [int]$Timeout = 1200)
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$name = [IO.Path]::GetFileNameWithoutExtension($PromptFile)
$log = Join-Path $root "runs\build\$name-console.txt"
& (Join-Path $root 'scripts\tirion-build.ps1') (Resolve-Path $PromptFile).Path $Timeout *> $log
npm test *>> $log
'BUILD-DONE' | Add-Content $log
