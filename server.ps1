param(
  [int]$Port = 3000
)

$ErrorActionPreference = 'Stop'
$env:PORT = $Port
Set-Location $PSScriptRoot
node .\server.js
