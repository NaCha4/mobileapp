param([switch]$Test)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$env:Path = "$(Split-Path (Get-Command node).Source);$env:Path"
if (Test-Path '.tools/java/bin/java.exe') {
    $env:Path = "$PSScriptRoot\.tools\java\bin;$env:Path"
}
$env:FIREBASE_EMULATORS_PATH = "$PSScriptRoot\.tools\emulators"
$env:BACKEND = 'emulator'
$env:MODE = 'demo'
$env:CI = 'true'
$env:PORT = '4174'
$env:FIREBASE_CLI_DISABLE_UPDATE_CHECK = 'true'
$cli = '.tools/firebase/node_modules/firebase-tools/lib/bin/firebase.js'
if (!(Test-Path $cli)) { $cli = 'node_modules/firebase-tools/lib/bin/firebase.js' }
if (!(Test-Path $cli)) { throw 'Install firebase-tools locally first (npm install --no-save firebase-tools).' }
$command = if ($Test) { 'node --test tests.mjs && node ui-test.cjs && node web-test.cjs' } else { 'node server.mjs' }
node $cli emulators:exec --project demo-erica-share --only auth,firestore $command
exit $LASTEXITCODE
