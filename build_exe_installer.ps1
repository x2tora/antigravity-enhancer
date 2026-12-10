param(
    [string]$Version = "4.3.0",
    [string]$OutputExe = "",
    [string]$SignCertThumbprint = ""
)

$ErrorActionPreference = "Stop"

$projectRoot = $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($OutputExe)) {
    $OutputExe = Join-Path $projectRoot "Antigravity-Enhancer-Setup.exe"
}
$enhancerSrcDir = Join-Path $projectRoot "enhancer"
$installerSrcDir = Join-Path $projectRoot "installer"
$winuiDir = Join-Path $installerSrcDir "winui"
$winuiCsproj = Join-Path $winuiDir "AntigravityEnhancerSetup.csproj"
$winuiPayloadsDir = Join-Path $winuiDir "Payloads"
$assetsDir = Join-Path $projectRoot "assets"
$pngPath = Join-Path $assetsDir "icon.png"
$icoPath = Join-Path $assetsDir "icon.ico"
$manifestPath = Join-Path $installerSrcDir "app.manifest"

if (-not (Test-Path (Join-Path $enhancerSrcDir "main-enhancer.js"))) { throw "enhancer modules not found at $enhancerSrcDir" }
if (-not (Test-Path (Join-Path $installerSrcDir "AsarMicroPatcher.cs"))) { throw "AsarMicroPatcher.cs not found at $installerSrcDir" }
if (-not (Test-Path $winuiCsproj)) { throw "WinUI 3 project not found at $winuiCsproj" }
if (-not (Test-Path $manifestPath)) { throw "app.manifest not found at $manifestPath" }

# Convert icon.png to valid Windows .ico if needed
if ((Test-Path $pngPath) -and (-not (Test-Path $icoPath))) {
    $pngBytes = [System.IO.File]::ReadAllBytes($pngPath)
    $ms = New-Object System.IO.MemoryStream
    $bw = New-Object System.IO.BinaryWriter($ms)
    $bw.Write([uint16]0)
    $bw.Write([uint16]1)
    $bw.Write([uint16]1)
    $bw.Write([byte]0)
    $bw.Write([byte]0)
    $bw.Write([byte]0)
    $bw.Write([byte]0)
    $bw.Write([uint16]1)
    $bw.Write([uint16]32)
    $bw.Write([uint32]$pngBytes.Length)
    $bw.Write([uint32]22)
    $bw.Write($pngBytes)
    $bw.Flush()
    [System.IO.File]::WriteAllBytes($icoPath, $ms.ToArray())
    $bw.Close()
}

$sfxLauncherSource = @'
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;

[assembly: AssemblyTitle("Antigravity Enhancer Setup")]
[assembly: AssemblyDescription("Antigravity Multilingual UI, Quota & WinUI 3 Installer")]
[assembly: AssemblyCompany("x2tora")]
[assembly: AssemblyProduct("Antigravity Enhancer")]
[assembly: AssemblyCopyright("Copyright (C) 2026 x2tora")]
[assembly: AssemblyVersion("__ASM_VERSION__")]
[assembly: AssemblyFileVersion("__ASM_VERSION__")]

namespace AntigravityEnhancerSfx
{
    public static class Program
    {
        [STAThread]
        public static int Main(string[] args)
        {
            string tempRoot = Path.Combine(Path.GetTempPath(), "AntigravityEnhancerSetup");
            string payloadTag = "__ENHANCER_VERSION__";
            string targetExe = null;

            using (Stream resStream = Assembly.GetExecutingAssembly().GetManifestResourceStream("winui_runtime.zip"))
            {
                if (resStream == null)
                {
                    throw new FileNotFoundException("Embedded WinUI 3 runtime package not found.");
                }

                string hashTag;
                using (var sha = SHA256.Create())
                {
                    byte[] h = sha.ComputeHash(resStream);
                    hashTag = BitConverter.ToString(h, 0, 4).Replace("-", "").ToLowerInvariant();
                }

                string extractDir = Path.Combine(tempRoot, payloadTag + "_" + hashTag);
                string readyMarker = Path.Combine(extractDir, ".ready");
                targetExe = Path.Combine(extractDir, "AntigravityEnhancerSetup.exe");

                if (!File.Exists(readyMarker) || !File.Exists(targetExe))
                {
                    string stagingDir = extractDir + ".tmp." + Process.GetCurrentProcess().Id;
                    if (Directory.Exists(stagingDir)) Directory.Delete(stagingDir, true);
                    Directory.CreateDirectory(stagingDir);

                    resStream.Position = 0;
                    using (var archive = new ZipArchive(resStream, ZipArchiveMode.Read))
                    {
                        archive.ExtractToDirectory(stagingDir);
                    }
                    File.WriteAllText(Path.Combine(stagingDir, ".ready"), payloadTag);

                    if (Directory.Exists(extractDir))
                    {
                        try { Directory.Delete(extractDir, true); } catch { }
                    }
                    if (!Directory.Exists(extractDir))
                    {
                        Directory.Move(stagingDir, extractDir);
                    }
                    else
                    {
                        targetExe = Path.Combine(stagingDir, "AntigravityEnhancerSetup.exe");
                    }
                }
            }

            if (string.IsNullOrEmpty(targetExe) || !File.Exists(targetExe))
            {
                return 1;
            }

            var psi = new ProcessStartInfo
            {
                FileName = targetExe,
                WorkingDirectory = Path.GetDirectoryName(targetExe),
                UseShellExecute = false
            };
            using (var proc = Process.Start(psi))
            {
                if (proc != null) proc.WaitForExit();
                return proc != null ? proc.ExitCode : 0;
            }
        }
    }
}
'@

$buildTmp = Join-Path $env:TEMP ("agy_exe_build_" + [Guid]::NewGuid().ToString("N").Substring(0, 8))
New-Item -ItemType Directory -Path $buildTmp -Force | Out-Null

try {
    function Compress-ToGzipFile([string]$srcFile, [string]$dstGz) {
        $inBytes = [System.IO.File]::ReadAllBytes($srcFile)
        $fsOut = New-Object System.IO.FileStream($dstGz, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write)
        $gz = New-Object System.IO.Compression.GZipStream($fsOut, [System.IO.Compression.CompressionLevel]::Optimal)
        $gz.Write($inBytes, 0, $inBytes.Length)
        $gz.Close()
        $fsOut.Close()
    }

    function Maybe-SignBinary([string]$targetFile) {
        if ([string]::IsNullOrWhiteSpace($SignCertThumbprint)) { return "Unsigned" }
        $cert = Get-ChildItem -Path Cert:\CurrentUser\My -CodeSigningCert -ErrorAction SilentlyContinue |
            Where-Object { $_.Thumbprint -eq $SignCertThumbprint } | Select-Object -First 1
        if (-not $cert) { throw "Specified -SignCertThumbprint not found in Cert:\CurrentUser\My: $SignCertThumbprint" }
        $res = Set-AuthenticodeSignature -FilePath $targetFile -Certificate $cert -HashAlgorithm SHA256 -TimestampServer "http://timestamp.digicert.com"
        return $res.Status
    }

    $csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
    if (-not (Test-Path $csc)) { throw "csc.exe not found at $csc" }
    if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) { throw ".NET 8 SDK (dotnet) is required to build WinUI 3 installer." }

    # [1/4] Refresh enhancer/manifest.json SHA-256 digests
    $manifestGen = Join-Path $projectRoot "generate_enhancer_manifest.js"
    if ((Get-Command node -ErrorAction SilentlyContinue) -and (Test-Path $manifestGen)) {
        Write-Host "[1/4] Refreshing enhancer/manifest.json SHA-256 digests..." -ForegroundColor Cyan
        & node $manifestGen
        if ($LASTEXITCODE -ne 0) { throw "Manifest generation failed" }
    }

    # [2/4] Prepare compressed enhancer payloads for WinUI 3 project
    Write-Host "[2/4] Compressing modular enhancer & icon payloads (GZip)..." -ForegroundColor Cyan
    if (Test-Path $winuiPayloadsDir) { Remove-Item $winuiPayloadsDir -Recurse -Force }
    New-Item -ItemType Directory -Path $winuiPayloadsDir -Force | Out-Null

    Compress-ToGzipFile -srcFile $icoPath -dstGz (Join-Path $winuiPayloadsDir "app_icon.ico.gz")
    $moduleNames = @("manifest.json", "main-enhancer.js", "renderer-enhancer.js", "gsap-core.js", "dictionaries.json", "asar-patcher.js", "auto-repatch.js", "CHANGELOG.md")
    foreach ($mod in $moduleNames) {
        Compress-ToGzipFile -srcFile (Join-Path $enhancerSrcDir $mod) -dstGz (Join-Path $winuiPayloadsDir ("enhancer_" + $mod + ".gz"))
    }

    # [3/4] Build native WinUI 3 (.NET 8 + WindowsAppSDK) self-contained installer & package single EXE
    Write-Host "[3/4] Building WinUI 3 Antigravity-Enhancer-Setup.exe v$Version..." -ForegroundColor Cyan
    $asmVer = if (($Version -split '\.').Count -ge 4) { $Version } else { "$Version.0" }
    $winuiPublishDir = Join-Path $buildTmp "winui_pub"
    & dotnet publish $winuiCsproj -c Release -p:Platform=x64 -p:Version=$Version -p:AssemblyVersion=$asmVer -p:FileVersion=$asmVer -o $winuiPublishDir
    if ($LASTEXITCODE -ne 0) { throw "WinUI 3 dotnet publish failed with exit code $LASTEXITCODE" }

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $runtimeZip = Join-Path $buildTmp "winui_runtime.zip"
    [System.IO.Compression.ZipFile]::CreateFromDirectory($winuiPublishDir, $runtimeZip, [System.IO.Compression.CompressionLevel]::Optimal, $false)

    $sfxCsFile = Join-Path $buildTmp "SfxLauncher.cs"
    $utf8WithBom = New-Object System.Text.UTF8Encoding($true)
    $sfxCompiled = $sfxLauncherSource.Replace('__ASM_VERSION__', $asmVer).Replace('__ENHANCER_VERSION__', $Version)
    [System.IO.File]::WriteAllText($sfxCsFile, $sfxCompiled, $utf8WithBom)

    Get-Process -Name "Antigravity-Enhancer-Setup", "Antigravity-Enhancer-v*-Setup", "AntigravityEnhancerSetup" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 150

    $cscArgs = @(
        "/nologo",
        "/target:winexe",
        "/optimize+",
        "/platform:x64",
        "/codepage:65001",
        "/win32manifest:$manifestPath",
        "/out:$OutputExe",
        "/r:System.dll",
        "/r:System.IO.Compression.dll",
        "/r:System.IO.Compression.FileSystem.dll",
        "/resource:$runtimeZip,winui_runtime.zip"
    )
    if (Test-Path $icoPath) { $cscArgs += "/win32icon:$icoPath" }
    $cscArgs += $sfxCsFile

    & $csc @cscArgs
    if ($LASTEXITCODE -ne 0) { throw "SFX packaging failed with exit code $LASTEXITCODE" }

    $sigStatus = Maybe-SignBinary $OutputExe
    $versionedExe = Join-Path $projectRoot "Antigravity-Enhancer-v$Version-Setup.exe"
    Copy-Item -Path $OutputExe -Destination $versionedExe -Force

    # [4/4] Generate SHA256SUMS.txt and release archive
    Write-Host "[4/4] Writing SHA256SUMS.txt & packaging Antigravity-Enhancer-v$Version-Win.zip..." -ForegroundColor Cyan
    $shaFile = Join-Path $projectRoot "SHA256SUMS.txt"
    $hashLines = @()
    foreach ($f in @($OutputExe, $versionedExe)) {
        $h = (Get-FileHash -Path $f -Algorithm SHA256).Hash.ToLowerInvariant()
        $hashLines += "$h  $(Split-Path $f -Leaf)"
    }
    [System.IO.File]::WriteAllLines($shaFile, $hashLines, (New-Object System.Text.UTF8Encoding($false)))

    $zipPath = Join-Path $projectRoot "Antigravity-Enhancer-v$Version-Win.zip"
    $zipItems = @($OutputExe, $enhancerSrcDir, $icoPath, $shaFile)
    if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
    Compress-Archive -Path $zipItems -DestinationPath $zipPath -CompressionLevel Optimal

    $sizeMb = [math]::Round((Get-Item $OutputExe).Length / 1MB, 2)
    $zipMb = [math]::Round((Get-Item $zipPath).Length / 1MB, 2)
    Write-Host "`n[SUCCESS] Build Complete:" -ForegroundColor Green
    Write-Host "  Setup EXE  : $OutputExe ($sizeMb MB) [$sigStatus]" -ForegroundColor White
    Write-Host "  Versioned  : $versionedExe" -ForegroundColor White
    Write-Host "  Checksums  : $shaFile" -ForegroundColor White
    Write-Host "  ZIP Archive: $zipPath ($zipMb MB)" -ForegroundColor White
}
finally {
    if (Test-Path $winuiPayloadsDir) {
        Remove-Item -Path $winuiPayloadsDir -Recurse -Force -ErrorAction SilentlyContinue
    }
    if (Test-Path $buildTmp) {
        Remove-Item -Path $buildTmp -Recurse -Force -ErrorAction SilentlyContinue
    }
}
