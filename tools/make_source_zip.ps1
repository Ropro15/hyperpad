# ============================================================
# HyperPad - source archive for GitHub releases
# ============================================================

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$name = 'HyperPad-' + $version + '-source'
$stage = Join-Path $env:TEMP $name
$zip = Join-Path $root ('dist\' + $name + '.zip')

if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage | Out-Null

$items = @(
  'main.js', 'preload.js', 'preload-splash.js',
  'package.json', 'package-lock.json',
  'README.md', 'LICENSE', '.gitignore',
  'src', 'build', 'tools', 'site'
)

foreach ($item in $items) {
  $from = Join-Path $root $item
  if (Test-Path $from) {
    Copy-Item $from (Join-Path $stage $item) -Recurse -Force
  }
}

$deployAssets = Join-Path $stage 'site\_deploy\public'
if (Test-Path $deployAssets) { Remove-Item $deployAssets -Recurse -Force }
Get-ChildItem (Join-Path $stage 'site\assets') -Filter '*.zip' -ErrorAction SilentlyContinue | Remove-Item -Force

$zipDir = Split-Path $zip -Parent
if (-not (Test-Path $zipDir)) { New-Item -ItemType Directory -Path $zipDir -Force | Out-Null }
if (Test-Path $zip) { Remove-Item $zip -Force }
# bsdtar writes standard zip entries with forward slashes (Compress-Archive uses backslashes,
# which unzip and GitHub Actions' Expand-Archive cannot read reliably).
$entries = Get-ChildItem $stage -Force | ForEach-Object { $_.Name }
& "$env:SystemRoot\System32\tar.exe" -a -c -f $zip -C $stage @entries
if ($LASTEXITCODE -ne 0) { throw "tar failed with exit code $LASTEXITCODE" }
Remove-Item $stage -Recurse -Force

$kb = [math]::Round((Get-Item $zip).Length / 1KB)
Write-Output ('wrote ' + $zip + ' (' + $kb + ' KB)')
