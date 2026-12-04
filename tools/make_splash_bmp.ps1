# ============================================================
# HyperPad - portable extractor splash (build/splash.bmp)
# Shown by the NSIS portable wrapper while the app unpacks.
# ============================================================

Add-Type -AssemblyName System.Drawing

$root = Split-Path $PSScriptRoot -Parent
$version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version

$W = 560
$H = 350

$bmp = New-Object System.Drawing.Bitmap($W, $H, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit

function Brush([int]$r, [int]$gg, [int]$b, [int]$a = 255) {
  return New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb($a, $r, $gg, $b))
}

function Font([string]$name, [int]$size, [string]$style) {
  return New-Object System.Drawing.Font($name, $size, [System.Drawing.FontStyle]::$style, [System.Drawing.GraphicsUnit]::Pixel)
}

function RoundPath([int]$x, [int]$y, [int]$w, [int]$h, [int]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

$g.Clear([System.Drawing.Color]::FromArgb(5, 6, 12))

$full = New-Object System.Drawing.Rectangle(0, 0, $W, $H)
$bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  $full,
  [System.Drawing.Color]::FromArgb(11, 14, 24),
  [System.Drawing.Color]::FromArgb(5, 6, 12),
  90
)
$g.FillRectangle($bg, $full)

$panel = RoundPath 10 10 540 330 22
$g.FillPath((Brush 9 12 19), $panel)
$border = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(55, 255, 255, 255), 1)
$g.DrawPath($border, $panel)

# ambient glow
$g.FillEllipse((Brush 34 227 255 9), 160, 190, 240, 60)
$g.FillEllipse((Brush 168 85 247 8), 60, 30, 240, 130)

# logo tile
$logo = RoundPath 36 32 46 46 13
$lg = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  (New-Object System.Drawing.Rectangle(36, 32, 46, 46)),
  [System.Drawing.Color]::FromArgb(34, 211, 238),
  [System.Drawing.Color]::FromArgb(168, 85, 247),
  45
)
$g.FillPath($lg, $logo)

$sf = New-Object System.Drawing.StringFormat
$sf.Alignment = [System.Drawing.StringAlignment]::Center
$sf.LineAlignment = [System.Drawing.StringAlignment]::Center
$g.DrawString('HP', (Font 'Segoe UI' 17 'Bold'), (Brush 5 6 12), (New-Object System.Drawing.RectangleF(36, 32, 46, 46)), $sf)

# wordmark
$fTitle = Font 'Segoe UI' 25 'Bold'
$g.DrawString('HYPER', $fTitle, (Brush 238 242 255), 96, 33)
$hyper = $g.MeasureString('HYPER', $fTitle)
$g.DrawString('PAD', $fTitle, (Brush 34 227 255), 96 + $hyper.Width - 6, 33)

$fSub = Font 'Consolas' 9 'Regular'
$g.DrawString('C O N T R O L L E R   S T U D I O', $fSub, (Brush 90 100 120), 99, 70)

$fVer = Font 'Consolas' 8 'Regular'
$g.DrawString('v' + $version, $fVer, (Brush 90 100 120), 468, 44)

# controller silhouette
$shape = New-Object System.Drawing.Drawing2D.GraphicsPath
$shape.AddBezier(280, 122, 255.8, 122, 241.8, 124.4, 232.4, 132.2)
$shape.AddBezier(232.4, 132.2, 219.2, 143.1, 211.4, 163.4, 209, 183.7)
$shape.AddBezier(209, 183.7, 205.9, 204, 215.3, 218, 230.1, 219.5)
$shape.AddBezier(230.1, 219.5, 242.6, 221.1, 248.8, 209.4, 254.3, 197.7)
$shape.AddBezier(254.3, 197.7, 259.7, 186, 268.3, 179.8, 280, 179.8)
$shape.AddBezier(280, 179.8, 291.7, 179.8, 300.3, 186, 305.7, 197.7)
$shape.AddBezier(305.7, 197.7, 311.2, 209.4, 317.4, 221.1, 329.9, 219.5)
$shape.AddBezier(329.9, 219.5, 344.7, 218, 354.1, 204, 351, 183.7)
$shape.AddBezier(351, 183.7, 348.6, 163.4, 340.8, 143.1, 327.6, 132.2)
$shape.AddBezier(327.6, 132.2, 318.2, 124.4, 304.2, 122, 280, 122)
$shape.CloseFigure()

$bodyPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(64, 255, 255, 255), 1.6)
$g.DrawPath($bodyPen, $shape)

$thin = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(42, 255, 255, 255), 1)
$g.DrawRectangle($thin, 252, 132, 56, 18)

$g.FillRectangle((Brush 34 227 255), 260, 154, 40, 3)
$g.DrawLine((New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(70, 34, 211, 238), 5)), 260, 155, 300, 155)

$g.DrawEllipse((New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(48, 255, 255, 255), 1.4)), 231, 170, 26, 26)
$g.FillEllipse((Brush 20 26 38), 236, 175, 16, 16)
$g.DrawEllipse((New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(48, 255, 255, 255), 1.4)), 303, 170, 26, 26)
$g.FillEllipse((Brush 20 26 38), 308, 175, 16, 16)

$hint = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(34, 255, 255, 255), 2)
$g.DrawLine($hint, 220, 160, 232, 160)
$g.DrawLine($hint, 226, 154, 226, 166)
$dot = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(34, 255, 255, 255), 1.2)
$g.DrawEllipse($dot, 327, 150, 7, 7)
$g.DrawEllipse($dot, 336, 159, 7, 7)
$g.DrawEllipse($dot, 327, 168, 7, 7)
$g.DrawEllipse($dot, 318, 159, 7, 7)

# status
$g.DrawString('UNPACKING STUDIO', (Font 'Consolas' 10 'Bold'), (Brush 139 149 171), 38, 254)

$g.FillRectangle((Brush 255 255 255 16), 38, 282, 484, 4)
$pgRect = New-Object System.Drawing.Rectangle(38, 282, 336, 4)
$pg = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  $pgRect,
  [System.Drawing.Color]::FromArgb(34, 211, 238),
  [System.Drawing.Color]::FromArgb(168, 85, 247),
  0
)
$g.FillRectangle($pg, $pgRect)

$g.DrawString('Extracting the studio - this takes a few seconds on first launch.', (Font 'Segoe UI' 9 'Regular'), (Brush 90 100 120), 38, 298)
$g.DrawString('HYPERPAD.STUDIO', $fVer, (Brush 58 64 78), 430, 318)

$out = Join-Path $PSScriptRoot '..\build\splash.bmp'
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Bmp)

$g.Dispose()
$bmp.Dispose()
Write-Output ('wrote ' + (Resolve-Path $out).Path)
