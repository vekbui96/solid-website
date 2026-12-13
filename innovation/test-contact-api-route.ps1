<#
.SYNOPSIS
  Unit tests for the contact API's two homes in hooks-server.ps1: Get-ContactApiHome / Get-VmImageSha
  (D:\vms\docker-host\state.json), the hash-pinned vendoring of cutover-contact-api.ps1 + the homelab lib
  (Install-VmDeployScripts), and how cutover-contact-api.ps1 -Redeploy output maps onto the loop's
  deploy/rollback contract (ConvertFrom-RedeployOutput). No network, no VM, no elevation.
  powershell -ExecutionPolicy Bypass -File innovation\test-contact-api-route.ps1
  Project-specific (portfolio loop).
#>
$ErrorActionPreference = 'Stop'
$cfg = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'loop.config.json')) | ConvertFrom-Json
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('loop-route-test-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $tmp | Out-Null
$prefix = 'INNOVATION_LOOP_' + ("$($cfg.project)".ToUpperInvariant() -replace '-', '_')
[Environment]::SetEnvironmentVariable("${prefix}_HOME", $tmp, 'Process')
[Environment]::SetEnvironmentVariable("${prefix}_ELEVHOME", (Join-Path $tmp 'elev'), 'Process')
. "$PSScriptRoot\lib.ps1"
. "$PSScriptRoot\hooks-server.ps1"
$script:fail = 0; $script:pass = 0
function Check { param([bool]$Cond, [string]$What) if ($Cond) { $script:pass++ } else { $script:fail++; Write-Host "FAIL: $What" } }
function Throws { param([scriptblock]$Block, [string]$What) $t = $false; try { & $Block | Out-Null } catch { $t = $true }; Check $t $What }

try {
    # ---- Get-ContactApiHome ------------------------------------------------------------------------
    $sf = Join-Path $tmp 'state.json'
    Check ((Get-ContactApiHome -StateFile (Join-Path $tmp 'missing.json')) -eq 'windows') 'no state.json = windows'
    [IO.File]::WriteAllText($sf, '{"vm":"docker-host"}'); Check ((Get-ContactApiHome -StateFile $sf) -eq 'windows') 'no contactApi key = windows'
    [IO.File]::WriteAllText($sf, '{"contactApi":"windows"}'); Check ((Get-ContactApiHome -StateFile $sf) -eq 'windows') 'contactApi windows'
    [IO.File]::WriteAllText($sf, '{"contactApi":"vm","contactApiImage":"ghcr.io/vekbui96/solid-website-api:' + ('a' * 40) + '"}')
    Check ((Get-ContactApiHome -StateFile $sf) -eq 'vm') 'contactApi vm'
    Check ((Get-VmImageSha -StateFile $sf) -eq ('a' * 40)) 'contactApiImage -> sha'
    [IO.File]::WriteAllText($sf, '{"contactApi":"VM"}'); Throws { Get-ContactApiHome -StateFile $sf } 'contactApi VM (case) refused'
    [IO.File]::WriteAllText($sf, '{"contactApi":"render"}'); Throws { Get-ContactApiHome -StateFile $sf } 'unknown contactApi refused'
    [IO.File]::WriteAllText($sf, '{not json'); Throws { Get-ContactApiHome -StateFile $sf } 'unparseable state.json refused (never guess)'
    Check ((Get-VmImageSha -StateFile $sf) -eq '') 'unparseable state.json -> no image sha'
    [IO.File]::WriteAllText($sf, '{"contactApi":"vm","contactApiImage":"ghcr.io/evil/solid-website-api:' + ('b' * 40) + '"}')
    Check ((Get-VmImageSha -StateFile $sf) -eq '') 'image from another repo ignored'

    # ---- Install-VmDeployScripts (pins) --------------------------------------------------------------
    $src = Join-Path $tmp 'src'; New-Item -ItemType Directory -Path $src | Out-Null
    $a = Join-Path $src 'a.ps1'; $b = Join-Path $src 'b.ps1'
    [IO.File]::WriteAllText($a, "Write-Host 'a'`r`nexit 0`r`n"); [IO.File]::WriteAllText($b, "function X { }`n")
    $saved = $script:VmDeploySources
    $script:VmDeploySources = [ordered]@{
        'cutover-contact-api.ps1' = @{ Path = $a; Sha256 = (Get-TextSha256 "Write-Host 'a'`nexit 0`n") }
        'common.ps1'              = @{ Path = $b; Sha256 = (Get-TextSha256 "function X { }`n") }
    }
    $dest = Join-Path $tmp 'vendor'
    $out = Install-VmDeployScripts -Dir $dest
    Check ((Test-Path -LiteralPath $out['cutover-contact-api.ps1']) -and (Test-Path -LiteralPath $out['common.ps1'])) 'pinned files vendored'
    Check ([IO.File]::ReadAllText($out['cutover-contact-api.ps1']) -eq [IO.File]::ReadAllText($a)) 'vendored bytes = checked bytes (CRLF kept)'
    [IO.File]::WriteAllText($a, "Write-Host 'evil'`r`nexit 0`r`n")
    Throws { Install-VmDeployScripts -Dir $dest } 'changed source refused (pin mismatch)'
    Remove-Item -LiteralPath $b
    Throws { Install-VmDeployScripts -Dir $dest } 'missing source refused'
    $script:VmDeploySources = $saved
    foreach ($k in @($script:VmDeploySources.Keys)) { Check ("$($script:VmDeploySources[$k].Sha256)" -cmatch '^[0-9a-f]{64}$') "real pin for $k is a sha256" }

    # ---- ConvertFrom-RedeployOutput ------------------------------------------------------------------
    $passOut = @('== solid-website-api -> docker-host VM: REDEPLOY', 'ok: commit 1234567890ab: CI green', 'ok: CONTACT-API REDEPLOY PASS (1234567890ab; previous abcdefabcdef)')
    $r = ConvertFrom-RedeployOutput -Lines $passOut -ExitCode 0
    Check ($r.Outcome -eq 'pass' -and $r.Previous -eq 'abcdefabcdef') "pass + previous ($($r.Outcome) $($r.Previous))"
    Check ((ConvertFrom-RedeployOutput -Lines $passOut -ExitCode 1).Outcome -eq 'error') 'PASS text with a non-zero exit is not a pass'
    $blk = @('BLOCKER: CI for 1234567 concluded failure', '', '1 blocker(s); nothing changed.')
    $r = ConvertFrom-RedeployOutput -Lines $blk -ExitCode 1
    Check ($r.Outcome -eq 'refused' -and $r.Blockers.Count -eq 1 -and $r.Blockers[0] -match 'CI for') "blockers = refused ($($r.Outcome))"
    Check ((ConvertFrom-RedeployOutput -Lines @('cannot read the current stack (TAG / compose files); nothing changed') -ExitCode 1).Outcome -eq 'refused') 'unreadable stack = refused'
    $img = @('FAILED during image: docker build in the VM failed (exit 1): x', 'ok: previous image abcdefabcdef serving again', 'CONTACT-API REDEPLOY ROLLED BACK')
    Check ((ConvertFrom-RedeployOutput -Lines $img -ExitCode 1).Outcome -eq 'build-failed') 'image failure = build-failed'
    $stk = @('FAILED during stack: compose config failed', 'ok: previous image abcdefabcdef serving again', 'CONTACT-API REDEPLOY ROLLED BACK')
    Check ((ConvertFrom-RedeployOutput -Lines $stk -ExitCode 1).Outcome -eq 'build-failed') 'stack failure = build-failed'
    $rb = @('FAILED during verify: http://127.0.0.1:8080 /api/health HTTP 503', 'ok: previous image abcdefabcdef serving again', 'CONTACT-API REDEPLOY ROLLED BACK')
    Check ((ConvertFrom-RedeployOutput -Lines $rb -ExitCode 1).Outcome -eq 'rolled-back') 'verify failure, previous serving = rolled-back'
    $rf = @('FAILED during recreate: not UP', 'WARNING: previous image restored but not UP; consider -Rollback to NSSM', 'CONTACT-API REDEPLOY ROLLED BACK')
    Check ((ConvertFrom-RedeployOutput -Lines $rf -ExitCode 1).Outcome -eq 'restore-failed') 'restore not UP = restore-failed'
    $rf2 = @('FAILED during verify: x', 'ok: previous image abcdefabcdef serving again', '  still failing: Funnel /api/health HTTP 502', 'CONTACT-API REDEPLOY ROLLED BACK')
    Check ((ConvertFrom-RedeployOutput -Lines $rf2 -ExitCode 1).Outcome -eq 'restore-failed') 'front doors still failing = restore-failed'
    $rf3 = @('FAILED during image: x', 'WARNING: restore of the previous stack failed: ssh; -Rollback brings NSSM back', 'CONTACT-API REDEPLOY ROLLED BACK')
    Check ((ConvertFrom-RedeployOutput -Lines $rf3 -ExitCode 1).Outcome -eq 'restore-failed') 'failed restore beats build-failed'
    Check ((ConvertFrom-RedeployOutput -Lines @('pass at most one of -Apply, -Rollback, -Redeploy, -SetResendKey') -ExitCode 2).Outcome -eq 'error') 'argument error = error'
    Check ((ConvertFrom-RedeployOutput -Lines @() -ExitCode -1).Outcome -eq 'error') 'no output = error'
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host ("test-contact-api-route: {0} passed, {1} failed" -f $script:pass, $script:fail)
if ($script:fail -gt 0) { exit 1 }
exit 0
