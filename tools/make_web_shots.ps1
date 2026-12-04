# ============================================================
# HyperPad - turn smoke gallery captures into website assets
# ============================================================

Add-Type -AssemblyName System.Drawing

$root = Split-Path $PSScriptRoot -Parent
$out = Join-Path $root 'site\assets'
New-Item -ItemType Directory -Force -Path $out | Out-Null

$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$encParams = New-Object System.Drawing.Imaging.EncoderParameters(1)
$encParams.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]86)

$shots = @(
  @('gallery-live.png', 'live.jpg'),
  @('gallery-dualsense.png', 'dualsense.jpg'),
  @('gallery-lab.png', 'lab.jpg'),
  @('gallery-macros.png', 'macros.jpg')
)

foreach ($shot in $shots) {
  $src = Join-Path $root ('smoke\' + $shot[0])
  $dst = Join-Path $out $shot[1]
  if (-not (Test-Path $src)) { Write-Output ('missing ' + $src); continue }

  $img = [System.Drawing.Image]::FromFile($src)
  $w = 1460
  $h = [int]($img.Height * ($w / $img.Width))
  $bmp = New-Object System.Drawing.Bitmap($w, $h)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.DrawImage($img, 0, 0, $w, $h)
  $bmp.Save($dst, $codec, $encParams)
  $g.Dispose(); $bmp.Dispose(); $img.Dispose()

  $size = [math]::Round((Get-Item $dst).Length / 1KB)
  Write-Output ('wrote ' + $dst + ' (' + $size + ' KB)')
}
