# Custom Deterministic Ruffle WASM Build Script (Windows PowerShell)
# Requires: Rust + Cargo + wasm32-unknown-unknown target + Node.js + Git
$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoDir = Join-Path $RootDir "ruffle-src"
$OutDir  = Join-Path (Split-Path -Parent $RootDir) "server\public\ruffle"

Write-Host "[1/5] Checking Rust wasm32-unknown-unknown target..." -ForegroundColor Cyan
rustup target add wasm32-unknown-unknown

if (-not (Get-Command wasm-bindgen -ErrorAction SilentlyContinue)) {
  Write-Host "[2/5] Installing wasm-bindgen-cli..." -ForegroundColor Cyan
  cargo install wasm-bindgen-cli
} else {
  Write-Host "[2/5] wasm-bindgen already installed." -ForegroundColor Green
}

if (-not (Test-Path $RepoDir)) {
  Write-Host "[3/5] Cloning Ruffle (shallow)..." -ForegroundColor Cyan
  git clone --depth 1 https://github.com/ruffle-rs/ruffle.git $RepoDir
} else {
  Write-Host "[3/5] Ruffle source already present at $RepoDir" -ForegroundColor Green
}

Write-Host "[4/5] Building ruffle_web WASM (release)..." -ForegroundColor Cyan
Push-Location (Join-Path $RepoDir "web")
npm install
npm run build:release
Pop-Location

Write-Host "[5/5] Copying built Ruffle WASM assets to $OutDir..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$DistDir = Join-Path $RepoDir "web\packages\selfhosted\dist"
if (Test-Path $DistDir) {
  Copy-Item -Path (Join-Path $DistDir "*") -Destination $OutDir -Recurse -Force
  Write-Host "Done! Custom Ruffle WASM ready at $OutDir" -ForegroundColor Green
} else {
  Write-Warning "Dist folder not found at $DistDir — check npm run build:release output."
}
