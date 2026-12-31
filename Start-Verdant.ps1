param([switch]$Development)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$localRuntime = Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot '.tools') -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '^node-v24\..*-win-x64$' } |
    Sort-Object Name -Descending |
    Select-Object -First 1

if ($localRuntime) {
    $env:PATH = $localRuntime.FullName + ';' + $env:PATH
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw 'Node.js is missing. Install Node.js 24 LTS, then run this script again.'
}
if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'node_modules'))) {
    & npm.cmd ci --no-fund --no-audit
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
}

Write-Host ''
Write-Host 'TriDev' -ForegroundColor Yellow
Write-Host 'Open http://127.0.0.1:5173 in your browser.'
Write-Host 'Keep this terminal open. Press Ctrl+C to stop the riverfront.'
Write-Host ''
if ($Development) {
    & npm.cmd run dev
} else {
    if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'dist\index.html'))) {
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw 'The production build failed.' }
    }
    & npm.cmd run preview -- --port 5173 --strictPort
}
exit $LASTEXITCODE
