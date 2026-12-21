# Runs Tirion headless in build mode on a prompt file, from the project root.
# Usage: powershell -File scripts\tirion-build.ps1 prompts\01-foundation.md
param([Parameter(Mandatory = $true)][string]$PromptFile, [int]$Timeout = 900)
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
Get-Content (Join-Path $root '.env') | Where-Object { $_ -match '^[A-Z_]+=' } | ForEach-Object {
  $name, $value = $_ -split '=', 2
  Set-Item -Path "env:$name" -Value $value
}
$env:TIRION_SETTINGS_PATH = Join-Path $root 'config\tirion-settings.toml'
$env:Path = "$env:LOCALAPPDATA\Programs\tirion;$env:Path"
New-Item -ItemType Directory -Force (Join-Path $root 'runs\build') | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$out = Join-Path $root "runs\build\$stamp-$([IO.Path]::GetFileNameWithoutExtension($PromptFile)).json"
$abs = (Resolve-Path $PromptFile).Path
tirion --cd $root --prompt "@$abs" --mode build --format result-json --timeout $Timeout 2>$null | Set-Content -Encoding utf8 $out
$code = $LASTEXITCODE
$j = Get-Content -Raw $out | ConvertFrom-Json
"exit=$code status=$($j.outcome.status) tools=$($j.tools.calls)/$($j.tools.errors)err usd=$([math]::Round($j.usage.session.estimated_usd_micros / 1e6, 3)) session=$($j.session_id)"
""
$j.final_text
