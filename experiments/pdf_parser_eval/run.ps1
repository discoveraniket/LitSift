param(
  [string]$InputPdf = (Join-Path $PSScriptRoot 'sample.pdf')
)

$ErrorActionPreference = 'Stop'
$experimentDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$rootDir = (Resolve-Path (Join-Path $experimentDir '..\..')).Path
$samplePdf = (Resolve-Path -LiteralPath $InputPdf).Path
$outputBase = [IO.Path]::GetFileNameWithoutExtension($samplePdf)
$pdfJsOutput = Join-Path $experimentDir "$outputBase.pdfjs.llm.txt"
$pymupdfOutput = Join-Path $experimentDir "$outputBase.pymupdf4llm.llm.txt"
$contextOutput = Join-Path $experimentDir "$outputBase.pymupdf4llm.context.llm.txt"
$grobidOutput = Join-Path $experimentDir "$outputBase.grobid.llm.txt"
$venvDir = Join-Path $experimentDir '.venv'
$pythonExe = Join-Path $venvDir 'Scripts\python.exe'
$fallbackPython = Join-Path $rootDir 'scripts\pdf_eval\.venv\Scripts\python.exe'

if (-not $samplePdf.ToLowerInvariant().EndsWith('.pdf')) {
  throw "Input must be a PDF file: $samplePdf"
}
function Test-PinnedPyMuEnvironment([string]$Candidate) {
  if (-not (Test-Path -LiteralPath $Candidate)) { return $false }
  & $Candidate -c "import pymupdf,pymupdf4llm; assert pymupdf.VersionBind == '1.28.2'; assert pymupdf4llm.__version__ == '1.28.2'" 2>$null
  return $LASTEXITCODE -eq 0
}

$parserPython = $pythonExe
if (Test-PinnedPyMuEnvironment $pythonExe) {
  $parserPython = $pythonExe
} elseif (Test-PinnedPyMuEnvironment $fallbackPython) {
  Write-Warning 'Using the existing local evaluation environment with matching pinned parser versions (offline fallback).'
  $parserPython = $fallbackPython
} else {
  if (-not (Test-Path -LiteralPath $venvDir)) {
    py -3.12 -m venv $venvDir
  }
  if (-not (Test-Path -LiteralPath $pythonExe)) {
    throw 'Could not create the sandbox Python environment.'
  }
  & $pythonExe -m pip --version 2>$null | Out-Null
  if ($LASTEXITCODE -eq 0) {
    & $pythonExe -m pip install -r (Join-Path $experimentDir 'requirements.txt')
  } else {
    py -3.12 -m pip --python $pythonExe install -r (Join-Path $experimentDir 'requirements.txt')
  }
  if ($LASTEXITCODE -ne 0) {
    throw 'Python dependencies are unavailable. Restore network access or install requirements.txt in the sandbox virtual environment.'
  }
  $parserPython = $pythonExe
}

$nodeModules = Join-Path $experimentDir 'node_modules'
if (-not (Test-Path -LiteralPath (Join-Path $nodeModules 'pdfjs-dist')) -and -not (Test-Path -LiteralPath (Join-Path $rootDir 'node_modules\pdfjs-dist'))) {
  Push-Location $experimentDir
  try {
    npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'Node dependency installation failed.' }
  } finally {
    Pop-Location
  }
}

Push-Location $rootDir
try {
  node (Join-Path $experimentDir 'pdfjs_extract.mjs') $samplePdf $pdfJsOutput
  if ($LASTEXITCODE -ne 0) { throw 'PDF.js extraction failed.' }
  & $parserPython (Join-Path $experimentDir 'pymupdf_extract.py') $samplePdf $pymupdfOutput
  if ($LASTEXITCODE -ne 0) { throw 'PyMuPDF4LLM extraction failed.' }
  & $parserPython (Join-Path $experimentDir 'clean_context.py') $pymupdfOutput $contextOutput
  if ($LASTEXITCODE -ne 0) { throw 'LLM context cleanup failed.' }

  try {
    $env:GROBID_REPARSE_XML = "1"
    & $parserPython (Join-Path $experimentDir 'grobid_extract.py') $samplePdf $grobidOutput
  } catch {
    Write-Warning "GROBID extraction skipped or failed: $_"
  }
} finally {
  Pop-Location
}

Write-Host "Done. Outputs:"
Write-Host " - PDF.js:       $(Split-Path -Leaf $pdfJsOutput)"
Write-Host " - PyMuPDF4LLM:  $(Split-Path -Leaf $pymupdfOutput)"
Write-Host " - Clean Context:$(Split-Path -Leaf $contextOutput)"
Write-Host " - GROBID:       $(Split-Path -Leaf $grobidOutput)"
