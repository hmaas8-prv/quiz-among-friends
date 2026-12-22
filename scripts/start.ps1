param([string]$BindAddress)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot

if (-not $BindAddress) {
    $candidates = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() |
        Where-Object { $_.OperationalStatus -eq "Up" } |
        ForEach-Object { $_.GetIPProperties().UnicastAddresses } |
        Where-Object { $_.Address.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork -and -not [System.Net.IPAddress]::IsLoopback($_.Address) } |
        ForEach-Object { $_.Address.IPAddressToString } |
        Sort-Object -Unique
    if ($candidates) {
        "Verfuegbare lokale IPv4-Adressen: $($candidates -join ', ')"
    }
    $BindAddress = Read-Host "IPv4-Adresse des Gastnetz-Adapters (leer = nur dieser PC)"
    if (-not $BindAddress) {
        $BindAddress = "127.0.0.1"
    }
}

$parsedAddress = $null
if (-not [System.Net.IPAddress]::TryParse($BindAddress, [ref]$parsedAddress) -or $parsedAddress.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork -or $BindAddress -eq "0.0.0.0") {
    throw "Bitte eine konkrete lokale IPv4-Adresse angeben; 0.0.0.0 ist nicht erlaubt."
}
$env:HOST = $BindAddress

if (-not $env:QUIZ_HOST_PASSWORD) {
    $securePassword = Read-Host "Einmaliges Host-Passwort (mindestens 7 Zeichen)" -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    try {
        $env:QUIZ_HOST_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    }
}

if ($env:QUIZ_HOST_PASSWORD.Length -lt 7) {
    throw "Das Host-Passwort muss mindestens 7 Zeichen enthalten."
}

Set-Location $projectRoot
node src/server.js
