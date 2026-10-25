$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$venvPython = Join-Path $scriptDir '.venv\Scripts\python.exe'

if (-not (Test-Path -LiteralPath $venvPython)) {
  py -3.12 -m venv (Join-Path $scriptDir '.venv')
  & $venvPython -m pip install --upgrade pip
}

& $venvPython -m pip install -r (Join-Path $scriptDir 'requirements.txt')
& $venvPython (Join-Path $scriptDir 'server.py')
