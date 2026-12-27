# Instala os dois instaladores do Windows em silencio, um de cada vez, arranca a app e desinstala. So para o CI.
$ErrorActionPreference = 'Stop'
if ($env:CI -ne 'true') { throw 'install-check: CI only (it installs packages)' }

function Find-App {
  $roots = @("$env:LOCALAPPDATA\dxtutor IDE", "$env:ProgramFiles\dxtutor IDE")
  foreach ($r in $roots) { $p = Join-Path $r 'dxtutor-ide.exe'; if (Test-Path $p) { return $p } }
  throw "the app is not in: $($roots -join ', ')"
}
function Test-App([string]$how) {
  $exe = Find-App
  $err = New-TemporaryFile; $out = New-TemporaryFile
  Start-Process $exe -ArgumentList 'agent', '--help' -Wait -RedirectStandardError $err -RedirectStandardOutput $out
  if ((Get-Content $err -Raw) -notmatch 'usage: dxtutor-ide agent') { throw "$how`: the command line did not answer" }
  $app = Start-Process $exe -PassThru
  Start-Sleep 20
  if ($app.HasExited) { throw "$how`: the app closed on start ($($app.ExitCode))" }
  Stop-Process -Id $app.Id -Force
  Start-Sleep 3
  Write-Host "ok: $how ($exe)"
}

$setup = (Get-ChildItem target\release\bundle\nsis\*-setup.exe | Select-Object -First 1).FullName
$p = Start-Process $setup -ArgumentList '/S' -Wait -PassThru
if ($p.ExitCode -ne 0) { throw "setup.exe: exit $($p.ExitCode)" }
Test-App 'setup.exe'
$un = Join-Path (Split-Path (Find-App)) 'uninstall.exe'
Start-Process $un -ArgumentList '/S' -Wait
Start-Sleep 10

$msi = (Get-ChildItem target\release\bundle\msi\*.msi | Select-Object -First 1).FullName
$p = Start-Process msiexec -ArgumentList '/i', "`"$msi`"", '/qn', '/norestart' -Wait -PassThru
if ($p.ExitCode -ne 0) { throw "msi: exit $($p.ExitCode)" }
Test-App 'msi'
