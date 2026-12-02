$ErrorActionPreference = "Continue"
$env:ADMIN_PASSWORD = 'MySecureAdminPass14!'
# Kill any existing node server on port 8080
Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.Modules.ModuleName -contains 'server.local.js' } | Stop-Process -Force
Start-Sleep -Seconds 1

$server = Start-Process node -ArgumentList 'server.local.js' -WorkingDirectory (Get-Location) -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 2

$sv = New-Object Microsoft.PowerShell.Commands.WebRequestSession

function Test-Request($method, $url, $body) {
  $params = @{ Uri = $url; Method = $method; WebSession = $sv; ErrorAction = 'Stop' }
  if ($body) { $params.Body = $body; $params.ContentType = 'application/json' }
  try {
    $resp = Invoke-WebRequest @params
    return [PSCustomObject]@{ Status = $resp.StatusCode; Body = $resp.Content }
  } catch {
    $code = $_.Exception.Response.StatusCode.value__
    try { $bodyText = $_.Exception.Response.GetResponseStream() | ForEach-Object { $reader = New-Object System.IO.StreamReader($_); $reader.ReadToEnd() } } catch { $bodyText = '' }
    return [PSCustomObject]@{ Status = $code; Body = $bodyText }
  }
}

$failures = 0

Write-Host "=== TEST 1: Wrong password (expect 401) ===" -ForegroundColor Cyan
$r1 = Test-Request 'POST' 'http://localhost:8080/api/login' (@{ password = 'wrong-password' } | ConvertTo-Json)
if ($r1.Status -eq 401) { Write-Host ("PASS: " + $r1.Body) -ForegroundColor Green } else { Write-Host ("FAIL: Status " + $r1.Status + " Body: " + $r1.Body) -ForegroundColor Red; $failures++ }

Write-Host "=== TEST 2: Correct password (expect 200 success) ===" -ForegroundColor Cyan
$r2 = Test-Request 'POST' 'http://localhost:8080/api/login' (@{ password = 'MySecureAdminPass14!' } | ConvertTo-Json)
if ($r2.Status -eq 200 -and ($r2.Body -like '*success*')) { Write-Host ("PASS: " + $r2.Body) -ForegroundColor Green } else { Write-Host ("FAIL: Status " + $r2.Status + " Body: " + $r2.Body) -ForegroundColor Red; $failures++ }

Write-Host "=== TEST 3: Session check with cookie (expect 200) ===" -ForegroundColor Cyan
$r3 = Test-Request 'GET' 'http://localhost:8080/api/admin/session' $null
if ($r3.Status -eq 200 -and ($r3.Body -like '*success*')) { Write-Host ("PASS: " + $r3.Body) -ForegroundColor Green } else { Write-Host ("FAIL: Status " + $r3.Status + " Body: " + $r3.Body) -ForegroundColor Red; $failures++ }

Write-Host "=== TEST 4: GET settings (expect 200) ===" -ForegroundColor Cyan
$r4 = Test-Request 'GET' 'http://localhost:8080/api/settings' $null
if ($r4.Status -eq 200) { Write-Host ("PASS: Settings retrieved") -ForegroundColor Green } else { Write-Host ("FAIL: Status " + $r4.Status) -ForegroundColor Red; $failures++ }

Write-Host "=== TEST 5: POST settings requires auth (expect 401 before login, but we're logged in) ===" -ForegroundColor Cyan
$r5 = Test-Request 'POST' 'http://localhost:8080/api/settings' (@{ siteTitle = 'Test' } | ConvertTo-Json)
if ($r5.Status -eq 200) { Write-Host ("PASS: Settings updated while logged in") -ForegroundColor Green } else { Write-Host ("FAIL: Status " + $r5.Status + " Body: " + $r5.Body) -ForegroundColor Red; $failures++ }

Write-Host "=== TEST 6: Logout (expect 200) ===" -ForegroundColor Cyan
$r6 = Test-Request 'POST' 'http://localhost:8080/api/admin/logout' $null
if ($r6.Status -eq 200) { Write-Host ("PASS: " + $r6.Body) -ForegroundColor Green } else { Write-Host ("FAIL: Status " + $r6.Status) -ForegroundColor Red; $failures++ }

Write-Host "=== TEST 7: Session after logout (expect 401) ===" -ForegroundColor Cyan
$r7 = Test-Request 'GET' 'http://localhost:8080/api/admin/session' $null
if ($r7.Status -eq 401) { Write-Host ("PASS: Session correctly invalidated") -ForegroundColor Green } else { Write-Host ("FAIL: Status " + $r7.Status + " Body: " + $r7.Body) -ForegroundColor Red; $failures++ }

Stop-Process -Id $server.Id -ErrorAction SilentlyContinue

Write-Host "`n=== RESULTS: $failures failure(s) ===" -ForegroundColor Cyan
if ($failures -eq 0) { Write-Host "ALL TESTS PASSED`n" -ForegroundColor Green } else { Write-Host "SOME TESTS FAILED`n" -ForegroundColor Red }