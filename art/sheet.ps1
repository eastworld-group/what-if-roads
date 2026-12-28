# Puts preview pictures side by side. sheet.ps1 -Names a,b,c -Out file.jpg -Columns 4
param([string[]]$Names, [string]$Out, [int]$Columns = 4, [int]$Wide = 480, [int]$Quality = 85)
Add-Type -AssemblyName System.Drawing
$from = Join-Path $PSScriptRoot 'raw\previews'; $high = [int]($Wide * 560 / 900); $rows = [math]::Ceiling($Names.Count / $Columns)
$sheet = New-Object Drawing.Bitmap ($Columns * $Wide), ($rows * $high); $g = [Drawing.Graphics]::FromImage($sheet); $g.InterpolationMode = 'HighQualityBicubic'
for ($i = 0; $i -lt $Names.Count; $i++) {
  $p = Join-Path $from "$($Names[$i]).png"; if (-not (Test-Path $p)) { "missing $p"; continue }
  $im = [Drawing.Image]::FromFile($p); $g.DrawImage($im, ($i % $Columns) * $Wide, [math]::Floor($i / $Columns) * $high, $Wide, $high); $im.Dispose()
}
$g.Dispose(); $c = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
$e = New-Object Drawing.Imaging.EncoderParameters 1; $e.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), ([long]$Quality); $sheet.Save($Out, $c, $e); $sheet.Dispose()
