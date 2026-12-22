$ErrorActionPreference = 'Stop'

$required = @('TotoBar.exe', 'index.html', 'partecipanti.html', 'giocatori.html', 'impostazioni.html', 'app.js', 'omr.js', 'cifre-rete.js', 'style.css', 'qrcodegen.js', 'jsQR.js', 'TotoBar.ico')
$optional = @('README.md')
foreach ($name in $required) {
    if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot $name) -PathType Leaf)) {
        throw "File mancante: $name. Estrai prima TUTTO il contenuto dello ZIP in una cartella e riprova."
    }
}

# Se Toto Bar e' acceso lo chiudo, altrimenti Windows non permette di aggiornarlo.
Get-Process -Name 'TotoBar' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500

$installDir = Join-Path $env:LOCALAPPDATA 'Programs\TotoBar'
New-Item -ItemType Directory -Force -Path $installDir | Out-Null
foreach ($name in $required + $optional) {
    $source = Join-Path $PSScriptRoot $name
    if (Test-Path -LiteralPath $source -PathType Leaf) { Copy-Item -LiteralPath $source -Destination (Join-Path $installDir $name) -Force }
}

$shell = New-Object -ComObject WScript.Shell
foreach ($folder in @((Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'), [Environment]::GetFolderPath('Desktop'))) {
    $shortcut = $shell.CreateShortcut((Join-Path $folder 'Toto Bar.lnk'))
    $shortcut.TargetPath = Join-Path $installDir 'TotoBar.exe'
    $shortcut.WorkingDirectory = $installDir
    $shortcut.IconLocation = Join-Path $installDir 'TotoBar.ico'
    $shortcut.Description = 'Schedine e classifica del bar'
    $shortcut.Save()
}

Write-Host ''
Write-Host "Toto Bar installato in: $installDir"
Write-Host 'Lo trovi sul Desktop e nel menu Start (Toto Bar).'
Write-Host "I dati restano in: $(Join-Path $env:LOCALAPPDATA 'TotoBar\dati') e non vengono toccati dagli aggiornamenti."
