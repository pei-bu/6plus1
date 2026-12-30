param(
    [string]$Version = "1.0.0"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$release = Join-Path $root "release"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$apk = Join-Path $root "android\app\build\outputs\apk\debug\app-debug.apk"
$hap = Join-Path $root "harmony\entry\build\default\outputs\default\entry-default-signed.hap"
if (-not (Test-Path $apk)) { throw "找不到 Android APK，请先构建：$apk" }
if (-not (Test-Path $hap)) { throw "找不到 HarmonyOS HAP，请先构建：$hap" }
if (-not (Test-Path (Join-Path $root "dist\index.html"))) { throw "找不到 dist，请先运行 npm run build" }

New-Item -ItemType Directory -Force -Path $release | Out-Null
# 发布目录只保留当前品牌名的产物；改名前的安装包/源码包与旧版本一并清理。
Get-ChildItem -LiteralPath $release -File -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -like "奖票夹-*" -or $_.Name -like "6+1-*" } |
    ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force }
Copy-Item -LiteralPath $apk -Destination (Join-Path $release "6+1-Android-debug.apk") -Force
Copy-Item -LiteralPath $hap -Destination (Join-Path $release "6+1-HarmonyOS-signed.hap") -Force

$stageRoot = Join-Path $root ".release-stage"
if (Test-Path $stageRoot) {
    $resolvedStage = (Resolve-Path $stageRoot).Path
    if (-not $resolvedStage.StartsWith($root)) { throw "暂存目录不在项目内：$resolvedStage" }
    Remove-Item -LiteralPath $resolvedStage -Recurse -Force
}
$stage = Join-Path $stageRoot "qiupiaojia"
New-Item -ItemType Directory -Force -Path $stage | Out-Null

$skipRoot = @("node_modules", "dist", "release", ".release-stage", ".ocr-cache", ".git")
Get-ChildItem -LiteralPath $root -Force | Where-Object { $skipRoot -notcontains $_.Name -and $_.Name -notlike ".ocr-exp*" } | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $stage -Recurse -Force
}

# 构建缓存、本机路径、可重新生成的 Web 副本不进入源码包。
$generatedDirs = @(
    "server\.cache",
    "android\.gradle",
    "android\build",
    "android\app\build",
    "android\capacitor-cordova-android-plugins\build",
    "android\app\src\main\assets\public",
    "harmony\.hvigor",
    "harmony\build",
    "harmony\entry\build",
    "harmony\.idea",
    "harmony\oh_modules",
    "harmony\entry\src\main\resources\rawfile\www",
    "ios\App\Pods",
    "ios\App\App\public",
    # 真机实拍的真实票面只用于本机验证，不进入公开源码包。
    "tests\fixtures\real"
)
foreach ($relative in $generatedDirs) {
    $target = Join-Path $stage $relative
    if (Test-Path -LiteralPath $target) {
        Remove-Item -LiteralPath $target -Recurse -Force
        Write-Host "  - 排除 $relative"
    }
}
$generatedFiles = @(
    "android\local.properties",
    "android\app\src\main\assets\capacitor.config.json",
    "ios\App\App\capacitor.config.json",
    "docs\screenshots\harmony-debug-view.jpeg",
    "docs\screenshots\harmony-debug-result.jpeg",
    "docs\screenshots\harmony-device-now.jpeg",
    "docs\screenshots\camera-test-failure.png"
)
foreach ($relative in $generatedFiles) {
    $target = Join-Path $stage $relative
    if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Force }
}
Get-ChildItem -LiteralPath $stage -Recurse -File -Filter "*.log" -ErrorAction SilentlyContinue | ForEach-Object {
    Remove-Item -LiteralPath $_.FullName -Force
}

# 源码包不携带本机签名材料（证书路径、密钥库密码、Profile 等）。
$stagedBuildProfile = Join-Path $stage "harmony\build-profile.json5"
if (Test-Path -LiteralPath $stagedBuildProfile) {
    $bpText = [System.IO.File]::ReadAllText($stagedBuildProfile, [System.Text.Encoding]::UTF8)
    $bpText = [regex]::Replace($bpText, '\s*"signingConfigs"\s*:\s*\[[\s\S]*?\n\s*\],?', '')
    $bpText = [regex]::Replace($bpText, '\s*"signingConfig"\s*:\s*"default"\s*,', '')
    [System.IO.File]::WriteAllText($stagedBuildProfile, $bpText, $utf8NoBom)
    Write-Host "  - 已从源码包移除本机 HarmonyOS 签名配置"
}

$zipPath = Join-Path $release "6+1-源码-v$Version.zip"
if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
Compress-Archive -Path $stage -DestinationPath $zipPath -CompressionLevel Optimal
Remove-Item -LiteralPath $stageRoot -Recurse -Force

$artifacts = Get-ChildItem -LiteralPath $release -File | Where-Object { $_.Name -ne "SHA256SUMS.txt" } | Sort-Object Name
$lines = foreach ($file in $artifacts) {
    $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $($file.Name)"
}
[System.IO.File]::WriteAllLines((Join-Path $release "SHA256SUMS.txt"), [string[]]$lines, $utf8NoBom)
Write-Host "发布包已生成："
$artifacts | ForEach-Object { Write-Host ("  {0}  ({1:N0} 字节)" -f $_.Name, $_.Length) }
