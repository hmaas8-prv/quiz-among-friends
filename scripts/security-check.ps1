[CmdletBinding()]
param(
    [string]$SemgrepConfig = "p/default",
    [switch]$RequireTools
)

$ErrorActionPreference = "Continue"
$projectRoot = Split-Path -Parent $PSScriptRoot
$resultsDirectory = Join-Path $projectRoot "security-results"
$failedChecks = 0
$skippedChecks = 0

Set-Location $projectRoot
New-Item -ItemType Directory -Force -Path $resultsDirectory | Out-Null

function Test-Tool {
    param([Parameter(Mandatory = $true)][string]$Name)

    return $null -ne (Get-Command $Name -ErrorAction SilentlyContinue)
}

function Resolve-Tool {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][string]$LocalPath
    )

    $globalTool = Get-Command $Name -ErrorAction SilentlyContinue
    if ($globalTool) {
        return $globalTool.Source
    }
    if (Test-Path -LiteralPath $LocalPath) {
        return $LocalPath
    }
    return $null
}

function Skip-SecurityCheck {
    param([Parameter(Mandatory = $true)][string]$Reason)

    Write-Host "SKIPPED $Reason"
    $script:skippedChecks++
    if ($RequireTools) {
        $script:failedChecks++
    }
}

function Invoke-SecurityCheck {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][string]$Command,
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [Parameter(Mandatory = $true)][string]$LogFile
    )

    Write-Host "RUN     $Name"
    & $Command @Arguments 2>&1 | ForEach-Object {
        $text = if ($_ -is [System.Management.Automation.ErrorRecord]) { $_.Exception.Message } else { $_.ToString() }
        if (-not [string]::IsNullOrWhiteSpace($text)) { $text }
    } | Tee-Object -FilePath (Join-Path $resultsDirectory $LogFile)
    $exitCode = $LASTEXITCODE

    if ($exitCode -ne 0) {
        Write-Host "FAILED  $Name (exit $exitCode)"
        $script:failedChecks++
        return
    }

    Write-Host "PASSED  $Name"
}

if ((Test-Path "package-lock.json") -and (Test-Tool "npm")) {
    Invoke-SecurityCheck `
        -Name "npm audit (high and critical)" `
        -Command "npm" `
        -Arguments @("audit", "--audit-level=high") `
        -LogFile "npm-audit.log"
} else {
    Skip-SecurityCheck "npm audit (npm or package-lock.json missing)"
}

$semgrep = Resolve-Tool "semgrep" (Join-Path $projectRoot "tools\semgrep-venv\Scripts\semgrep.exe")
if ($semgrep) {
    Invoke-SecurityCheck `
        -Name "Semgrep Community Edition" `
        -Command $semgrep `
        -Arguments @(
            "scan",
            "--config", $SemgrepConfig,
            "--metrics", "off",
            "--disable-version-check",
            "--exclude", "tools",
            "--exclude", "data",
            "--exclude", "security-results",
            "--exclude", "*.docx",
            "--error",
            "--severity", "WARNING",
            "--severity", "ERROR",
            "."
        ) `
        -LogFile "semgrep.log"
} else {
    Skip-SecurityCheck "Semgrep (not installed)"
}

$gitleaks = Resolve-Tool "gitleaks" (Join-Path $projectRoot "tools\gitleaks\gitleaks.exe")
if ($gitleaks) {
    Invoke-SecurityCheck `
        -Name "Gitleaks Git history" `
        -Command $gitleaks `
        -Arguments @(
            "git", ".",
            "--log-opts=--all",
            "--redact",
            "--exit-code", "1",
            "--report-format", "json",
            "--report-path", (Join-Path $resultsDirectory "gitleaks-history.json")
        ) `
        -LogFile "gitleaks-history.log"

    & git diff --cached --quiet
    if ($LASTEXITCODE -ne 0) {
        Invoke-SecurityCheck `
            -Name "Gitleaks staged changes" `
            -Command $gitleaks `
            -Arguments @(
                "git", ".",
                "--staged",
                "--redact",
                "--exit-code", "1",
                "--report-format", "json",
                "--report-path", (Join-Path $resultsDirectory "gitleaks-staged.json")
            ) `
            -LogFile "gitleaks-staged.log"
    } else {
        Write-Host "SKIPPED Gitleaks staged changes (no staged changes)"
    }
} else {
    Skip-SecurityCheck "Gitleaks (not installed)"
}

if ((Test-Path "package.json") -and (Test-Tool "npm")) {
    Invoke-SecurityCheck `
        -Name "Project security tests" `
        -Command "npm" `
        -Arguments @("run", "test:security", "--if-present") `
        -LogFile "project-security-tests.log"
} else {
    Skip-SecurityCheck "project security tests (npm or package.json missing)"
}

Write-Host "SUMMARY failed=$failedChecks skipped=$skippedChecks"
if ($failedChecks -gt 0) {
    exit 1
}

exit 0
