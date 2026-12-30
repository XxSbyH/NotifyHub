<#
.SYNOPSIS
  NotifyHub 零依赖 PowerShell 客户端（兼容 Windows PowerShell 5.1 与 PowerShell 7+）
  默认静默容错（记录 Warning 不阻断主脚本）；如需抛错可传 -ThrowOnError。
.EXAMPLE
  . .\Notify-Hub.ps1
  $env:NOTIFYHUB_URL = "https://your-worker.workers.dev"
  $env:NOTIFYHUB_TOKEN = "nh_your_key"
  Send-NotifyHub -Project "win-backup" -Level "success" -Title "备份完成" -Message "耗时 8 秒"
#>

function Send-NotifyHub {
  [CmdletBinding()]
  param(
    [Parameter(ValueFromPipeline = $true)]
    [string]$Message,

    [string]$Title,
    [ValidateSet("", "debug", "info", "success", "warning", "error", "critical")]
    [string]$Level = "",
    [string]$Project = $env:NOTIFYHUB_PROJECT,
    [string]$Target = $env:NOTIFYHUB_TARGET,
    [string[]]$Tags,
    [hashtable]$Metadata,
    [string]$DedupKey,
    [int]$DedupTtl,
    [Nullable[bool]]$Silent = $null,
    [string]$Template,
    [hashtable]$Vars,
    [string]$BaseUrl = $env:NOTIFYHUB_URL,
    [string]$Token = $env:NOTIFYHUB_TOKEN,
    [string]$HmacSecret = $env:NOTIFYHUB_HMAC_SECRET,
    [int]$TimeoutSec = 5,
    [switch]$ThrowOnError
  )

  process {
    try {
      if (-not $BaseUrl) {
        throw "Missing BaseUrl (or NOTIFYHUB_URL environment variable)"
      }
      if (-not $Message -and -not $Template) {
        throw "Either -Message or -Template must be provided"
      }

      $endpoint = $BaseUrl.TrimEnd("/")
      if (-not ($endpoint.EndsWith("/v1/notify") -or $endpoint.EndsWith("/notify"))) {
        $endpoint = "$endpoint/v1/notify"
      }

      $payload = @{}
      if ($Level) {
        $payload.level = $Level
      } elseif (-not $Template) {
        $payload.level = "info"
      }
      if ($Message) { $payload.message = $Message }
      if ($Project) { $payload.project = $Project }
      if ($Target) { $payload.target = $Target }
      if ($Title) { $payload.title = $Title }
      if ($Tags) { $payload.tags = $Tags }
      if ($Metadata) { $payload.metadata = $Metadata }
      if ($DedupKey) { $payload.dedup_key = $DedupKey }
      if ($DedupTtl -gt 0) { $payload.dedup_ttl = $DedupTtl }
      if ($null -ne $Silent) { $payload.silent = [bool]$Silent }
      if ($Template) { $payload.template = $Template }
      if ($Vars) { $payload.vars = $Vars }

      $jsonBody = $payload | ConvertTo-Json -Depth 6 -Compress
      $bodyBytes = [System.Text.Encoding]::UTF8.GetBytes($jsonBody)
      $headers = @{ "Content-Type" = "application/json; charset=UTF-8" }

      if ($Token) {
        $headers["Authorization"] = "Bearer $Token"
      } elseif ($HmacSecret) {
        $ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds().ToString()
        $hmac = New-Object System.Security.Cryptography.HMACSHA256
        $hmac.Key = [System.Text.Encoding]::UTF8.GetBytes($HmacSecret)
        $hashBytes = $hmac.ComputeHash([System.Text.Encoding]::UTF8.GetBytes("$ts.$jsonBody"))
        $hmac.Dispose()
        $sig = -join ($hashBytes | ForEach-Object { $_.ToString("x2") })
        $headers["X-Timestamp"] = $ts
        $headers["X-Signature-256"] = "sha256=$sig"
      } else {
        throw "Missing Token or HmacSecret"
      }

      return Invoke-RestMethod -Uri $endpoint -Method Post -Headers $headers -Body $bodyBytes -TimeoutSec $TimeoutSec
    } catch {
      if ($ThrowOnError) {
        throw
      }
      Write-Warning "NotifyHub delivery failed: $($_.Exception.Message)"
      return $null
    }
  }
}
