param(
    [Parameter(Mandatory)] [string] $Apk,
    [string] $Page = (Join-Path $PSScriptRoot '../app/src/main/assets/index.html')
)
$ErrorActionPreference = 'Stop'
# Inspect the original ZIP entry names. Extracting first on Windows would
# silently turn an invalid backslash into a valid directory separator.
$archive = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Apk).Path)
try {
    $assets = @($archive.Entries | Where-Object { $_.FullName -cmatch '^assets[\\/]' -and $_.Name })
    foreach ($entry in $assets) {
        if ($entry.FullName.Contains('\')) {
            throw "Android cannot resolve a Windows-style asset path: $($entry.FullName)"
        }
    }
    if ($assets.Count -ne 1 -or $assets[0].FullName -cne 'assets/index.html') {
        throw 'The release must contain one self-contained assets/index.html.'
    }
    $stream = $assets[0].Open()
    try { $hash = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
    finally { $stream.Dispose() }
    if ($hash -cne (Get-FileHash -LiteralPath $Page -Algorithm SHA256).Hash) {
        throw 'The HTML in the APK does not match the generated page.'
    }
    Write-Host 'OK APK asset paths and page contents'
} finally { $archive.Dispose() }
