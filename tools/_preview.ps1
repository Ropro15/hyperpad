Add-Type -AssemblyName System.Drawing

$root = Split-Path $PSScriptRoot -Parent
$pairs = @(
  @('live.png', 'preview-live.jpg'),
  @('dualsense.png', 'preview-dualsense.jpg'),
  @('lab-bottom.png', 'preview-lab.jpg'),
  @('palette.png', 'preview-palette.jpg')
)

foreach ($p in $pairs) {
  $src = Join-Path $root ('smoke\' + $p[0])
  $dst = Join-Path $root ('smoke\' + $p[1])
  if (-not (Test-Path $src)) { continue }
  $img = [System.Drawing.Image]::FromFile($src)
  $w = 1100
  $h = [int]($img.Height * ($w / $img.Width))
  $bmp = New-Object System.Drawing.Bitmap($w, $h)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.DrawImage($img, 0, 0, $w, $h)
  $bmp.Save($dst, [System.Drawing.Imaging.ImageFormat]::Jpeg)
  $g.Dispose(); $bmp.Dispose(); $img.Dispose()
  Write-Output ('wrote ' + $dst)
}
