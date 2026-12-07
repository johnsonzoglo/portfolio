param(
  [int]$Port = 8002
)

$ErrorActionPreference = 'Stop'
$env:PORT = $Port
Set-Location $PSScriptRoot
node .\server.js
