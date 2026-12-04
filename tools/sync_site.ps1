# Sync site/ into the deploy staging copy and verify it matches exactly.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$src = Join-Path $root 'site'
$dst = Join-Path $src '_deploy\public'

New-Item -ItemType Directory -Path $dst -Force | Out-Null
foreach ($file in @('index.html', 'app.js', 'styles.css')) {
  Copy-Item (Join-Path $src $file) (Join-Path $dst $file) -Force
}
Copy-Item (Join-Path $src 'assets') $dst -Recurse -Force

$files = @('index.html', 'app.js', 'styles.css')
$files += Get-ChildItem (Join-Path $src 'assets') -File | ForEach-Object { "assets/$($_.Name)" }

$allowed = @{}
foreach ($relative in $files) { $allowed[$relative] = $true }
Get-ChildItem $dst -Recurse -File | ForEach-Object {
  $relative = $_.FullName.Substring($dst.Length + 1) -replace '\\', '/'
  if (-not $allowed.ContainsKey($relative)) {
    Remove-Item $_.FullName -Force
    Write-Output "pruned $relative"
  }
}

foreach ($relative in $files) {
  $source = Join-Path $src $relative
  $target = Join-Path $dst $relative
  if (-not (Test-Path $target)) { throw "Deploy copy is missing $relative" }
  $a = (Get-FileHash $source -Algorithm SHA256).Hash
  $b = (Get-FileHash $target -Algorithm SHA256).Hash
  if ($a -ne $b) { throw "Deploy copy is stale: $relative" }
}
Write-Output "site deploy copy is in sync ($($files.Count) files)"
