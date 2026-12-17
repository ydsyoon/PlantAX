[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [ValidateSet('pull', 'push', 'scan', 'status')]
    [string]$Action = 'status',
    [string]$Container = 'plantax-ignition-1',
    [string]$Gateway = 'http://localhost:8088',
    [string]$ApiToken = $env:IGNITION_API_TOKEN,
    [string]$Project = 'PlantAX_HMI',
    [switch]$RemoveCoreCopy
)

$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
$DataDir = '/usr/local/bin/ignition/data'
$ExternalDir = "$DataDir/config/resources/external"
$ProjectsDir = "$DataDir/projects"
$RepoExternal = Join-Path $Root 'config/resources/external'
$RepoProjects = Join-Path $Root 'projects'
$Managed = @(
    'ignition/opc-connection/PlantSim',
    'ignition/secret-provider/plantax-files',
    'com.inductiveautomation.historian/historian-provider/PlantHistorian',
    'ignition/tag-definition/default/CDU-1'
)

function Invoke-Docker {
    param([string[]]$DockerArgs)
    & docker @DockerArgs
    if ($LASTEXITCODE -ne 0) { throw "docker $($DockerArgs -join ' ') failed ($LASTEXITCODE)" }
}

function Test-ContainerPath([string]$Path) {
    & docker exec $Container test -e $Path 2>$null
    return $LASTEXITCODE -eq 0
}

function Get-BindMounts {
    $json = & docker inspect $Container --format '{{json .Mounts}}'
    if ($LASTEXITCODE -ne 0) { throw "container $Container not found" }
    return @($json | ConvertFrom-Json | Where-Object { $_.Type -eq 'bind' } | ForEach-Object { $_.Destination })
}

function Copy-FromContainer([string]$Source, [string]$Target, [switch]$Replace) {
    $staging = Join-Path ([System.IO.Path]::GetTempPath()) ("ign-sync-" + [guid]::NewGuid())
    try {
        Invoke-Docker @('cp', "${Container}:$Source", $staging)
        if ($Replace -and (Test-Path $Target)) { Remove-Item -Recurse -Force $Target }
        New-Item -ItemType Directory -Force $Target | Out-Null
        Copy-Item -Recurse -Force (Join-Path $staging '*') $Target
    }
    finally {
        if (Test-Path $staging) { Remove-Item -Recurse -Force $staging }
    }
}

function Copy-ToContainer([string]$Source, [string]$Target) {
    Invoke-Docker @('exec', '-u', 'root', $Container, 'mkdir', '-p', $Target)
    Invoke-Docker @('cp', "$Source/.", "${Container}:$Target")
    Invoke-Docker @('exec', '-u', 'root', $Container, 'chown', '-R', 'ignition:ignition', $Target)
}

function Invoke-GatewayApi([string]$Method, [string]$Path) {
    $headers = @{ 'X-Ignition-API-Token' = $ApiToken }
    return Invoke-RestMethod -Method $Method -Uri "$Gateway/data/api/v1/$Path" -Headers $headers
}

function Request-Scan {
    if ($ApiToken) {
        Invoke-GatewayApi 'Post' 'scan/config' | Out-Null
        Invoke-GatewayApi 'Post' 'scan/projects' | Out-Null
        Write-Host 'requested config and project scan via REST API'
    }
    else {
        Write-Host 'IGNITION_API_TOKEN not set; restarting container to reload resources'
        Invoke-Docker @('restart', $Container) | Out-Null
    }
}

$mounts = Get-BindMounts
$externalMounted = $mounts -contains $ExternalDir
$projectsMounted = $mounts -contains $ProjectsDir

switch ($Action) {
    'pull' {
        $removed = $false
        foreach ($rel in $Managed) {
            $core = "$DataDir/config/resources/core/$rel"
            $ext = "$ExternalDir/$rel"
            $target = Join-Path $RepoExternal $rel
            if (Test-ContainerPath $core) {
                Copy-FromContainer $core $target
                Write-Host "pulled core override: $rel"
                if ($RemoveCoreCopy) {
                    Invoke-Docker @('exec', $Container, 'rm', '-rf', $core)
                    $removed = $true
                }
            }
            elseif ($externalMounted) {
                Write-Host "unchanged (served from bind-mounted repo): $rel"
            }
            elseif (Test-ContainerPath $ext) {
                Copy-FromContainer $ext $target -Replace
                Write-Host "pulled external: $rel"
            }
            else {
                Write-Warning "missing in gateway: $rel"
            }
        }
        if ($projectsMounted) {
            Write-Host "project $Project is bind-mounted; Designer saves already land in the repo"
        }
        else {
            Copy-FromContainer "$ProjectsDir/$Project" (Join-Path $RepoProjects $Project) -Replace
            Write-Host "pulled project $Project"
        }
        if ($removed) { Request-Scan }
    }
    'push' {
        if ($externalMounted -and $projectsMounted) {
            Write-Host 'repo is bind-mounted; only rescanning'
        }
        else {
            if (-not $externalMounted) { Copy-ToContainer $RepoExternal $ExternalDir }
            if (-not $projectsMounted) { Copy-ToContainer (Join-Path $RepoProjects $Project) "$ProjectsDir/$Project" }
            Write-Host 'pushed external config collection and project'
        }
        Request-Scan
    }
    'scan' {
        Request-Scan
    }
    'status' {
        Invoke-Docker @('ps', '--filter', "name=$Container", '--format', '{{.Names}} {{.Status}}')
        Write-Host "external bind-mounted: $externalMounted, projects bind-mounted: $projectsMounted"
        if ($ApiToken) {
            $conn = Invoke-GatewayApi 'Get' 'resources/find/ignition/opc-connection/PlantSim'
            Write-Host "PlantSim healthy: $($conn.healthchecks.status.result.healthy) collection: $($conn.collection)"
            $projects = Invoke-GatewayApi 'Get' 'projects/names'
            Write-Host "projects: $($projects.items.name -join ', ')"
        }
        else {
            Invoke-RestMethod "$Gateway/StatusPing"
        }
    }
}
