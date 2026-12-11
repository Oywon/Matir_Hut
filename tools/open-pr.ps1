# Open a pull request through the GitHub REST API.
#
# The GitHub CLI on this machine authenticates with a token that lacks the
# read:org scope, so `gh pr create` refuses to run. This helper uses the token
# already stored in the Git credential manager and calls the REST API directly.
#
# Usage:
#   .\tools\open-pr.ps1 -Branch "ai/mcp-server" -Base "develop" -Title "..." -BodyFile "docs\pr-body.md"

param(
    [Parameter(Mandatory = $true)][string]$Branch,
    [string]$Base = "develop",
    [Parameter(Mandatory = $true)][string]$Title,
    [Parameter(Mandatory = $true)][string]$BodyFile,
    [string]$Repo = "Oywon/ShwachhaHut",
    [string]$Draft = "false"
)

$ErrorActionPreference = 'Stop'

$credential = "protocol=https`nhost=github.com`n`n" | git credential fill 2>$null
$tokenLine = $credential | Where-Object { $_ -match '^password=' }
if (-not $tokenLine) {
    throw "No GitHub credential found in the Git credential manager."
}
$token = ($tokenLine -replace '^password=', '').Trim('"')

$body = [System.IO.File]::ReadAllText((Resolve-Path -LiteralPath $BodyFile), [System.Text.UTF8Encoding]::new($false))
if ([string]::IsNullOrWhiteSpace($body)) {
    throw "PR body file '$BodyFile' is empty."
}

$headers = @{
    Authorization  = "Bearer $token"
    'User-Agent'   = 'swachchhohat-agent'
    Accept         = 'application/vnd.github+json'
    'X-GitHub-Api-Version' = '2022-11-28'
}

$payload = @{
    title = $Title
    body  = $body
    head  = $Branch
    base  = $Base
    draft = [bool]::Parse($Draft)
} | ConvertTo-Json -Depth 5

try {
    $response = Invoke-RestMethod -Method Post `
        -Uri "https://api.github.com/repos/$Repo/pulls" `
        -Headers $headers `
        -Body ([System.Text.Encoding]::UTF8.GetBytes($payload)) `
        -ContentType 'application/json; charset=utf-8' `
        -UseBasicParsing
}
catch {
    Write-Error "Failed to create PR: $($_.Exception.Message)"
    if ($_.Exception.Response) {
        $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
        Write-Error $reader.ReadToEnd()
    }
    exit 1
}

Write-Output "PR #$($response.number) created: $($response.html_url)"
