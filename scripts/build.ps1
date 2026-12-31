param(
    [string] $Sdk = $(if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } elseif (Test-Path 'D:\Android\Sdk') { 'D:\Android\Sdk' } else { "$env:LOCALAPPDATA\Android\Sdk" }),
    [string] $ToolsVersion = '35.0.1'
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$tools = Join-Path $Sdk "build-tools/$ToolsVersion"
$platform = Join-Path $Sdk 'platforms/android-35/android.jar'
$src = 'app/src/main'
$out = "build/apk-$([guid]::NewGuid().ToString('N').Substring(0,8))"
$apk = 'dist/Manka-eSIM-1.3.1.apk'
function Invoke-BuildTool([string] $Exe, [string[]] $Arguments) {
    & $Exe @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Exe failed ($LASTEXITCODE)" }
}
foreach ($d in @("$out/gen", "$out/classes", "$out/dex", 'dist', '.signing')) {
    New-Item -Path $d -ItemType Directory -Force | Out-Null
}
Invoke-BuildTool 'node' @('scripts/bundle.mjs')
# Gradle normally adds the application ID and version to the merged manifest.
[xml]$manifest = Get-Content "$src/AndroidManifest.xml" -Raw -Encoding UTF8
$manifest.manifest.SetAttribute('package','app.manka.esim')
$manifest.Save((Join-Path (Get-Location) "$out/AndroidManifest.xml"))
Invoke-BuildTool "$tools/aapt2.exe" @('compile','--dir',"$src/res",'-o',"$out/resources.zip")
Invoke-BuildTool "$tools/aapt2.exe" @('link','-o',"$out/base.apk",'-I',$platform,'--manifest',"$out/AndroidManifest.xml",
    '-A',"$src/assets",'--java',"$out/gen",'--min-sdk-version','26','--target-sdk-version','35',
    '--version-name','1.3.1','--version-code','9',"$out/resources.zip")
$sources = Get-ChildItem -Path "$src/java","$out/gen" -Recurse -Filter '*.java' | Select-Object -ExpandProperty FullName
Invoke-BuildTool 'javac' (@('--release','17','-encoding','UTF-8','-classpath',$platform,'-d',"$out/classes") + $sources)
Invoke-BuildTool 'jar' @('cf',"$out/code.jar",'-C',"$out/classes",'.')
Invoke-BuildTool 'java' @('-cp',"$tools/lib/d8.jar",'com.android.tools.r8.D8','--release','--lib',$platform,'--min-api','26','--output',"$out/dex","$out/code.jar")
Invoke-BuildTool 'jar' @('uf',"$out/base.apk",'-C',"$out/dex",'classes.dex')
Invoke-BuildTool "$tools/zipalign.exe" @('-f','4',"$out/base.apk","$out/aligned.apk")
$key = '.signing/manka.p12'
$secret = '.signing/password'
if (!(Test-Path -LiteralPath $key)) {
    $bytes = [byte[]]::new(32)
    [Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
    [IO.File]::WriteAllText((Join-Path (Get-Location) $secret), [Convert]::ToBase64String($bytes))
    Invoke-BuildTool 'keytool' @('-genkeypair','-keystore',$key,'-storetype','PKCS12','-storepass:file',$secret,
        '-alias','manka','-keyalg','RSA','-keysize','3072','-validity','10000','-dname','CN=Manka Android')
}
Invoke-BuildTool 'java' @('-jar',"$tools/lib/apksigner.jar",'sign','--ks',$key,'--ks-pass',"file:$secret",
    '--v4-signing-enabled','false','--out',"$out/release.apk","$out/aligned.apk")
Invoke-BuildTool 'java' @('-jar',"$tools/lib/apksigner.jar",'verify','--verbose',"$out/release.apk")
Invoke-BuildTool "$tools/zipalign.exe" @('-c','4',"$out/release.apk")
& "$PSScriptRoot/check-apk.ps1" -Apk "$out/release.apk"
Copy-Item -LiteralPath "$out/release.apk" -Destination $apk -Force
$hash = Get-FileHash -LiteralPath $apk -Algorithm SHA256
"$($hash.Hash.ToLowerInvariant())  $(Split-Path -Leaf $apk)" | Set-Content -Encoding ascii -LiteralPath "$apk.sha256"
$hash | Format-List
