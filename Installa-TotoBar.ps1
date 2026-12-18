$ErrorActionPreference = 'Stop'

$required = @('TotoBar.exe', 'index.html', 'partecipanti.html', 'qrcodegen.js', 'TotoBar.ico', 'README.md')
foreach ($name in $required) {
    $source = Join-Path $PSScriptRoot $name
    if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
        throw "File richiesto mancante: $name. Estrai prima tutto il contenuto dello ZIP."
    }
}

$installDir = Join-Path $env:LOCALAPPDATA 'Programs\TotoBar'
New-Item -ItemType Directory -Force -Path $installDir | Out-Null
foreach ($name in $required) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination (Join-Path $installDir $name) -Force
}

$menuDir = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$shortcutPath = Join-Path $menuDir 'Toto Bar.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = Join-Path $installDir 'TotoBar.exe'
$shortcut.WorkingDirectory = $installDir
$shortcut.IconLocation = Join-Path $installDir 'TotoBar.ico'
$shortcut.Description = 'Avvia Toto Bar in rete locale'
$shortcut.Save()

Write-Host "Toto Bar installato in: $installDir"
Write-Host 'Avvio: menu Start > Toto Bar'
Write-Host 'L’installazione non elimina i dati locali già presenti.'
