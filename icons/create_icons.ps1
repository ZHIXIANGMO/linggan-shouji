# 生成简单图标脚本
# 用法：右键点击这个文件，选择"使用 PowerShell 运行"

Add-Type -AssemblyName System.Drawing

function Create-Icon($size, $filename) {
    $bitmap = New-Object System.Drawing.Bitmap($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    
    # 填充紫色背景
    $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(99, 102, 241))
    $graphics.FillRectangle($brush, 0, 0, $size, $size)
    
    # 画白色星星（简单十字）
    $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, [Math]::Max(1, $size / 8))
    $cx = $size / 2
    $cy = $size / 2
    $r = $size * 0.3
    
    $graphics.DrawLine($pen, $cx, $cy - $r, $cx, $cy + $r)
    $graphics.DrawLine($pen, $cx - $r, $cy, $cx + $r, $cy)
    
    $bitmap.Save($filename)
    Write-Host "Created $filename ($size x $size)" -ForegroundColor Green
}

Set-Location $PSScriptRoot

Create-Icon 16 "icon16.png"
Create-Icon 32 "icon32.png"
Create-Icon 48 "icon48.png"
Create-Icon 128 "icon128.png"

Write-Host "`nAll icons created successfully!" -ForegroundColor Cyan
Write-Host "Now reload the extension in Chrome." -ForegroundColor Yellow
