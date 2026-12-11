<#
.SYNOPSIS
    One-command launcher for the Suprema Livestock & Genetics platform.

.DESCRIPTION
    Creates the Python virtual environment (first run only), installs FastAPI + uvicorn,
    seeds suprema.db if it is missing, starts the API + web app on http://localhost:8000,
    waits until /api/health answers, then opens the browser.

.EXAMPLE
    .\start.ps1                 # normal launch
    .\start.ps1 -Reset          # restore the seeded demo data (works on a running server too)
    .\start.ps1 -Lan            # also serve to tablets/phones on the same Wi-Fi; the laptop browser opens on
                                #   the network address, so the QR codes it shows open this laptop's live data
    .\start.ps1 -Lan -LanIp 10.0.0.5   # pick which of the laptop's network addresses the browser opens
    .\start.ps1 -Port 8080 -NoBrowser
#>
[CmdletBinding()]
param(
    [int]$Port = 8000,
    [switch]$Lan,
    [string]$LanIp,
    [switch]$Reset,
    [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Backend = Join-Path $Root 'backend'
$VenvPython = Join-Path $Backend '.venv\Scripts\python.exe'
$Url = "http://localhost:$Port"
$ApiBase = "http://127.0.0.1:$Port/api"   # IPv4 literal: 'localhost' tries ::1 first in PowerShell 5.1

function Write-Step($Text) { Write-Host "  > $Text" -ForegroundColor DarkYellow }

# This laptop's addresses that phones and tablets can reach, best first: the laptop's own Mobile
# Hotspot (Windows always gives it 192.168.137.1, and it works even where venue Wi-Fi keeps devices
# apart), then the network that carries the internet, then any others.
function Get-LanAddresses {
    $routeIf = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
        Sort-Object { $_.RouteMetric + $_.InterfaceMetric } | Select-Object -First 1 -ExpandProperty InterfaceIndex
    Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.PrefixOrigin -ne 'WellKnown' } |
        ForEach-Object {
            $network = (Get-NetConnectionProfile -InterfaceIndex $_.InterfaceIndex -ErrorAction SilentlyContinue | Select-Object -First 1).Name
            if ($_.IPAddress -eq '192.168.137.1') { $rank = 0; $label = "this laptop's Mobile Hotspot" }
            elseif ($_.InterfaceIndex -eq $routeIf) { $rank = 1; $label = if ($network) { "$($_.InterfaceAlias) '$network'" } else { $_.InterfaceAlias } }
            else { $rank = 2; $label = $_.InterfaceAlias }
            [pscustomobject]@{ IP = $_.IPAddress; Label = $label; Rank = $rank }
        } | Sort-Object Rank
}

# Which address the laptop browser opens with -Lan: -LanIp if given, else the best one found.
function Select-LanAddress($Addresses) {
    if ($LanIp) {
        $parsed = $null
        if (-not [ipaddress]::TryParse($LanIp, [ref]$parsed) -or $parsed.AddressFamily -ne 'InterNetwork') {
            throw "-LanIp needs a plain IPv4 address such as 192.168.137.1 (no http:// and no port)."
        }
        if ($Addresses.IP -notcontains $LanIp) { Write-Warning "-LanIp $LanIp is not one of this laptop's addresses ($($Addresses.IP -join ', '))." }
        return $LanIp
    }
    return ($Addresses | Select-Object -First 1).IP
}

function Show-LanHelp($Addresses, $OpenIp) {
    Write-Host ''
    Write-Host '  Phones & tablets (same Wi-Fi or hotspot as this laptop):' -ForegroundColor Cyan
    foreach ($a in $Addresses) {
        $mark = if ($a.IP -eq $OpenIp) { '*' } else { ' ' }
        Write-Host ("  {0} http://{1}:{2}/#/storefront/showroom   ({3})" -f $mark, $a.IP, $Port, $a.Label) -ForegroundColor Cyan
    }
    if ($OpenIp) {
        Write-Host "    Kiosk: http://${OpenIp}:$Port/#/kiosk    Command: http://${OpenIp}:$Port/#/command" -ForegroundColor Cyan
        Write-Host "  * The laptop browser opens on http://${OpenIp}:$Port, so every QR code it shows opens this" -ForegroundColor DarkGray
        Write-Host '    laptop, and orders from phones and tablets appear live in Suprema Command. Those devices' -ForegroundColor DarkGray
        Write-Host '    must be on the same network. For QR codes anyone can scan on mobile data, open' -ForegroundColor DarkGray
        Write-Host "    http://localhost:$Port instead (they then open the public website)." -ForegroundColor DarkGray
    } else {
        Write-Warning 'No network address found: connect to Wi-Fi or turn on Mobile Hotspot, then run .\start.ps1 -Lan again.'
    }
    Write-Host '  (Allow Python through Windows Firewall if prompted.)' -ForegroundColor DarkGray
}

# Runs a native command and reports success without letting stderr become a terminating
# error (Windows PowerShell 5.1 does that for redirected native output under 'Stop').
function Test-Native([scriptblock]$Command) {
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { & $Command 2>$null | Out-Null; return ($LASTEXITCODE -eq 0) }
    catch { return $false }
    finally { $ErrorActionPreference = $previous }
}

Write-Host ''
Write-Host '  SUPREMA  Livestock - Genetics - Performance' -ForegroundColor Yellow
Write-Host ''

# 1. Already running? Reuse it (and reset its data transactionally if asked).
$listening = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($listening) {
    $running = $false
    try { $running = ((Invoke-RestMethod -Uri "$ApiBase/health" -TimeoutSec 3).status -eq 'ok') } catch { }
    if (-not $running) { throw "Port $Port is in use by another program. Re-run with -Port 8080 (or close that program)." }

    Write-Step "Suprema is already running on $Url"
    if ($Reset) {
        Invoke-RestMethod -Method Post -Uri "$ApiBase/reset" -TimeoutSec 15 | Out-Null
        Write-Step 'Demo data restored to the seeded baseline'
    }
    $lanBound = $listening | Where-Object { $_.LocalAddress -in @('0.0.0.0', '::') }
    $openUrl = $Url
    if ($Lan -and -not $lanBound) {
        Write-Warning 'The running server only accepts this computer. Stop it (Ctrl+C in its window) and run .\start.ps1 -Lan again to reach tablets/phones.'
    } elseif ($Lan) {
        $addresses = @(Get-LanAddresses)
        $openIp = Select-LanAddress $addresses
        Show-LanHelp $addresses $openIp
        if ($openIp) { $openUrl = "http://${openIp}:$Port" }
    }
    if (-not $NoBrowser) { Start-Process "$openUrl/#/storefront/showroom" }
    return
}

# 2. Python virtual environment (first run only)
if (-not (Test-Path $VenvPython)) {
    $versionCheck = 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)'
    $create = $null
    if ((Get-Command py -ErrorAction SilentlyContinue) -and (Test-Native { py -3 -c $versionCheck })) {
        $create = { py -3 -m venv (Join-Path $Backend '.venv') }
    } else {
        foreach ($candidate in @('python', 'python3')) {
            # The Microsoft Store "python" stub fails this probe, so it is never selected.
            if ((Get-Command $candidate -ErrorAction SilentlyContinue) -and (Test-Native { & $candidate -c $versionCheck })) {
                $exe = $candidate
                $create = { & $exe -m venv (Join-Path $Backend '.venv') }
                break
            }
        }
    }
    if (-not $create) { throw 'Python 3.10+ was not found. Install it from https://www.python.org/downloads/ (tick "Add to PATH") and re-run.' }
    Write-Step 'Creating virtual environment'
    & $create
    if (-not (Test-Path $VenvPython)) { throw 'Virtual environment creation failed.' }
}

# 3. Dependencies (skipped when already importable)
if (-not (Test-Native { & $VenvPython -c 'import fastapi, uvicorn' })) {
    Write-Step 'Installing FastAPI + uvicorn'
    & $VenvPython -m pip install --disable-pip-version-check --quiet -r (Join-Path $Backend 'requirements.txt')
    if ($LASTEXITCODE -ne 0) { throw 'pip install failed. Check your internet connection and re-run.' }
}

# 4. Database (server is not running, so a full rebuild is safe)
Push-Location $Backend
try {
    if ($Reset) {
        Write-Step 'Restoring seeded demo data'
        & $VenvPython seed.py
    } else {
        & $VenvPython seed.py --if-empty
    }
    if ($LASTEXITCODE -ne 0) { throw 'Seeding suprema.db failed.' }
} finally { Pop-Location }

# 5. Launch the API + web app
$BindHost = if ($Lan) { '0.0.0.0' } else { '127.0.0.1' }
Write-Step "Starting FastAPI on $Url"
$server = Start-Process -FilePath $VenvPython -ArgumentList @('main.py', '--host', $BindHost, '--port', $Port) `
    -WorkingDirectory $Backend -NoNewWindow -PassThru

try {
    $ready = $false
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Milliseconds 250
        if ($server.HasExited) { throw 'The server stopped during start-up. See the error above.' }
        try {
            if ((Invoke-RestMethod -Uri "$ApiBase/health" -TimeoutSec 2).status -eq 'ok') { $ready = $true; break }
        } catch { }
    }
    if (-not $ready) { throw 'The server did not answer /api/health within 10 seconds.' }

    Write-Host ''
    Write-Host "  Live API Connected     $Url" -ForegroundColor Green
    Write-Host "  Customer Storefront    $Url/#/storefront/showroom"
    Write-Host "  Reception Kiosk        $Url/#/kiosk"
    Write-Host "  Suprema Command        $Url/#/command"
    Write-Host "  API docs (Swagger)     $Url/docs"
    $openUrl = $Url
    if ($Lan) {
        $addresses = @(Get-LanAddresses)
        $openIp = Select-LanAddress $addresses
        Show-LanHelp $addresses $openIp
        if ($openIp) { $openUrl = "http://${openIp}:$Port" }
    }
    Write-Host ''
    Write-Host '  Press Ctrl+C to stop.' -ForegroundColor DarkGray
    Write-Host ''

    if (-not $NoBrowser) { Start-Process "$openUrl/#/storefront/showroom" }
    Wait-Process -Id $server.Id
} finally {
    if (-not $server.HasExited) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
}
