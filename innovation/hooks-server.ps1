# PROJECT HOOKS, ELEVATED side. Dot-sourced after lib.ps1 by deploy-server.ps1 and rollback-server.ps1,
# which run ONLY from the admin-only copy in C:\ProgramData\innovation-loop-portfolio\bin (install-task.ps1
# copies this file there). After editing it, re-run `install-task.ps1 -ElevatedOnly` from an elevated
# PowerShell; until then run-loop.ps1 sees the copy differs and refuses server deploys.
#
# solid-website-api is a Spring Boot jar run by the NSSM service `solid-website-api` (LocalSystem) as
#   java -jar D:\services\solid-website-api\target\personal-site-api-0.0.1-SNAPSHOT.jar
# Its repo is PRIVATE, so server.liveDir is the elevated side's own clone under
# C:\ProgramData\innovation-loop-portfolio\clones (server.elevatedClone: install-task.ps1 clones it over SSH
# with an admin-only ssh_config). That clone's HEAD is the sha the live jar was built from: a deploy builds
# the target in a staging dir, swaps the jar (the previous one kept in <ElevHome>\backups), and moves the
# clone's HEAD; a restore puts the backup jar back and the HEAD with it.
#
# Never touches .env, NSSM settings or application config. Never sends a real email: the only contact POSTs
# (to localhost) are an empty one (validation 400) and a honeypot one (the API drops it and answers 200).
#
# TWO HOMES. D:\vms\docker-host\state.json `contactApi` says where the API runs (absent file or key = windows):
#   windows  the NSSM jar path above (unchanged).
#   vm       the docker-host VM container behind the same 127.0.0.1:8080 (netsh portproxy). Deploy and restore
#            go through `cutover-contact-api.ps1 -Redeploy -Commit <sha>` (plans repo, phase3), which builds the
#            commit in the VM, recreates the container, verifies, and on failure puts the previous files + TAG
#            back itself. That script and the homelab lib it dot-sources live in user-writable checkouts, so
#            this file never runs them in place: Install-VmDeployScripts reads each ONCE, checks its SHA-256
#            against the pin below and writes those same bytes into <ElevHome>\vendor\contact-api (admin-only),
#            and only that copy runs, with -Repo = the elevated clone, TEMP and gh's config in ElevHome and the
#            loop-health hook off. A pin mismatch refuses the deploy (precondition, nothing changed): update the
#            pins by PR, then `install-task.ps1 -ElevatedOnly`.
#   Output mapping (the script's markers; exit codes alone do not separate "refused" from "rolled back"):
#     CONTACT-API REDEPLOY PASS                          -> swapped; then Test-ServerHealthy as usual
#     "blocker(s); nothing changed" / FAILED during image|stack -> installFailed (deploy-server exit 4)
#     CONTACT-API REDEPLOY ROLLED BACK (previous serving) -> vmSelfRestored; restore only re-verifies (exit 2)
#     ROLLED BACK but "not UP" / "restore ... failed" / "still failing" -> restore redeploys the previous sha;
#                                                           if that fails too: exit 3 (human needed)
#   A later restore (rollback mode, or Test-ServerHealthy failing after a PASS) redeploys the recorded vmPrevSha
#   (the image the VM ran before, from the script's own "previous" output, else state.json contactApiImage).

function Get-ArtifactCfg {
    $a = Get-Cfg 'server.artifact'
    return [pscustomobject]@{
        ServiceDir = "$($a.serviceDir)"
        JarRel     = "$($a.jarRel)"
        LiveJar    = (Join-Path "$($a.serviceDir)" "$($a.jarRel)")
        Keep       = [int]$(if ($a.keep) { $a.keep } else { 5 })
        BackupDir  = (Join-Path $script:ElevHome 'backups')
        StagingDir = (Join-Path $script:ElevHome 'staging')
    }
}

# git archive <sha> of the elevated clone into a fresh staging dir (outside D:\services); keeps the 3 newest.
function Export-ServerSource {
    param([string]$Sha)
    $a = Get-ArtifactCfg
    if (-not (Test-Path -LiteralPath $a.StagingDir)) { New-Item -ItemType Directory -Path $a.StagingDir | Out-Null }
    $dir = Join-Path $a.StagingDir ("{0}-{1}" -f (Get-Date -Format 'yyyyMMdd-HHmmss'), $Sha.Substring(0, 7))
    $zip = "$dir.zip"
    Invoke-Git -Repo $script:LiveDir -Arguments @('archive', '--format=zip', '-o', $zip, $Sha) -Quiet | Out-Null
    Expand-Archive -LiteralPath $zip -DestinationPath $dir
    Remove-Item -LiteralPath $zip -Force
    Get-ChildItem -LiteralPath $a.StagingDir -Directory | Sort-Object Name -Descending | Select-Object -Skip 3 | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force }
    return $dir
}

# Maven under the elevated task: settings, local repository and the wrapper's distribution inside ElevHome,
# so nothing in the user-writable ~\.m2 feeds an elevated build. Tests already ran in the loop.
function Invoke-ServerBuild {
    param([string]$Dir)
    $settings = Join-Path $script:ElevHome 'config\maven-settings.xml'
    $repo = Join-Path $script:ElevHome 'm2\repository'
    if (-not (Test-Path -LiteralPath $settings)) { [IO.File]::WriteAllText($settings, "<settings><localRepository>$repo</localRepository></settings>`n", (New-Object Text.UTF8Encoding $false)) }
    $env:MAVEN_USER_HOME = Join-Path $script:ElevHome 'm2'
    $r = Invoke-Native -File 'cmd' -Arguments @('/c', ".\mvnw.cmd -B -DskipTests -s `"$settings`" -Dmaven.repo.local=`"$repo`" clean package 2>&1") -WorkDir $Dir -AllowFail -Quiet
    if ($r.Code -ne 0) { throw ("mvnw package failed (exit $($r.Code)): " + (($r.Output | Select-Object -Last 6) -join ' | ')) }
    $jar = Join-Path $Dir (Get-ArtifactCfg).JarRel
    if (-not (Test-Path -LiteralPath $jar)) { throw "the build produced no $((Get-ArtifactCfg).JarRel)" }
    if ((Get-Item -LiteralPath $jar).Length -lt 1MB) { throw 'the built jar is suspiciously small' }
    return $jar
}

# Informational copy of the deployed source in the service dir (never .env, target\ or .git), as the old
# deploy-api.ps1 did. A failure is a warning: the jar is what runs.
function Sync-ServerSource {
    param([string]$From)
    try {
        $a = Get-ArtifactCfg
        $prev = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        $null = & robocopy $From $a.ServiceDir /MIR /XD target .git /XF .env /R:2 /W:2 /NP /NFL /NDL 2>&1
        $code = $LASTEXITCODE; $ErrorActionPreference = $prev
        if ($code -ge 8) { Write-Log "source mirror into $($a.ServiceDir) failed (robocopy $code); the jar is unaffected" 'WARN' }
    } catch { Write-Log "source mirror failed: $_ (the jar is unaffected)" 'WARN' }
}

function Restart-ServerService {
    param([string]$Jar, [string]$Svc)
    $a = Get-ArtifactCfg
    Stop-Service -Name $Svc -Force
    if (-not (Wait-ServiceState -Name $Svc -State 'Stopped' -TimeoutSec 90)) { throw 'service did not stop' }
    Start-Sleep -Seconds 2   # let the JVM release the jar
    Copy-Item -LiteralPath $Jar -Destination $a.LiveJar -Force
    Start-Service -Name $Svc
    if (-not (Wait-ServiceState -Name $Svc -State 'Running' -TimeoutSec 90)) { throw 'service did not reach Running' }
}

# One local request (POST/OPTIONS allowed, unlike lib.ps1 Invoke-Http): only for the contract checks below,
# only to the local API. Returns Status, Body and the Access-Control-Allow-Origin header.
function Invoke-ApiProbe {
    param([string]$Url, [string]$Method, [hashtable]$Headers = @{}, [string]$Body = '')
    if ($Url -notmatch '^http://(localhost|127\.0\.0\.1):8080/api/contact$') { throw "probe target not allowed: $Url" }
    $req = [System.Net.HttpWebRequest]::Create($Url)
    $req.Method = $Method; $req.Timeout = 30000; $req.ReadWriteTimeout = 30000; $req.UserAgent = 'innovation-loop-verify'
    foreach ($k in $Headers.Keys) { if ($k -eq 'Content-Type') { $req.ContentType = $Headers[$k] } else { $req.Headers.Add($k, $Headers[$k]) } }
    if ($Body) {
        $bytes = [Text.Encoding]::UTF8.GetBytes($Body)
        if (-not $req.ContentType) { $req.ContentType = 'application/json' }
        $req.ContentLength = $bytes.Length
        $s = $req.GetRequestStream(); $s.Write($bytes, 0, $bytes.Length); $s.Close()
    }
    $resp = $null
    try { $resp = $req.GetResponse() }
    catch [System.Net.WebException] { if ($_.Exception.Response) { $resp = $_.Exception.Response } else { return @{ Status = 0; Body = ''; AllowOrigin = '' } } }
    try {
        $reader = New-Object IO.StreamReader($resp.GetResponseStream(), [Text.Encoding]::UTF8)
        $text = $reader.ReadToEnd(); $reader.Close()
        return @{ Status = [int]$resp.StatusCode; Body = $text; AllowOrigin = "$($resp.Headers['Access-Control-Allow-Origin'])" }
    } finally { $resp.Close() }
}

# ---- contact API in the docker-host VM ------------------------------------------------------------------
$script:VmStateFile = 'D:\vms\docker-host\state.json'
$script:VmImageRepo = 'ghcr.io/vekbui96/solid-website-api'
# Pinned: SHA-256 of the file text with CRLF normalized to LF (UTF-8). Change = PR here + install-task.ps1 -ElevatedOnly.
$script:VmDeploySources = [ordered]@{
    'cutover-contact-api.ps1' = @{ Path = 'D:\projects\plans\2026-12-02-server-architecture\phase3\cutover-contact-api.ps1'; Sha256 = '412a34f5be3ad8b956030b6e77f6674a97cf861467a1fe1601ab437a9d94f4cd' }
    'common.ps1'              = @{ Path = 'D:\projects\homelab\hosts\server-pc\lib\common.ps1'; Sha256 = 'bd2b37f641094df620aa39c60a03bc36e69847d9b1ec74a89393db524d6af805' }
}

# 'windows' or 'vm'. No state file or no key = windows (as cutover-contact-api.ps1 reads it); anything unreadable
# or unknown throws, so a deploy never guesses.
function Get-ContactApiHome {
    param([string]$StateFile = $script:VmStateFile)
    if (-not (Test-Path -LiteralPath $StateFile)) { return 'windows' }
    $s = $null
    try { $s = [IO.File]::ReadAllText($StateFile) | ConvertFrom-Json } catch { throw "cannot parse ${StateFile}: $($_.Exception.Message)" }
    if (-not $s) { throw "$StateFile is empty" }
    if (-not $s.PSObject.Properties['contactApi']) { return 'windows' }
    $v = "$($s.contactApi)"
    if ($v -cnotin @('windows', 'vm')) { throw "$StateFile contactApi is '$v' (expected windows or vm)" }
    return $v
}

# The commit the VM container was last deployed from, per state.json contactApiImage ('' when unknown).
function Get-VmImageSha {
    param([string]$StateFile = $script:VmStateFile)
    try {
        $s = [IO.File]::ReadAllText($StateFile) | ConvertFrom-Json
        $img = "$($s.contactApiImage)"
        if ($img -cmatch ('^' + [regex]::Escape($script:VmImageRepo) + ':([0-9a-f]{40})$')) { return $Matches[1] }
    } catch { }
    return ''
}

function Get-TextSha256 {
    param([string]$Text)
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return (($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($Text)) | ForEach-Object { $_.ToString('x2') }) -join '') } finally { $sha.Dispose() }
}

# Read each pinned source ONCE, check it, and write those same bytes into the admin-only vendor dir (no window
# between the check and what runs). Returns name -> vendored path. Throws on any mismatch.
function Install-VmDeployScripts {
    param([string]$Dir = (Join-Path $script:ElevHome 'vendor\contact-api'))
    if (-not (Test-Path -LiteralPath $Dir)) { New-Item -ItemType Directory -Path $Dir -Force | Out-Null }
    $out = @{}
    foreach ($name in @($script:VmDeploySources.Keys)) {
        $src = $script:VmDeploySources[$name]
        if (-not (Test-Path -LiteralPath $src.Path)) { throw "$($src.Path) is missing" }
        $item = Get-Item -LiteralPath $src.Path -Force
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "$($src.Path) is a link; refusing" }
        $bytes = [IO.File]::ReadAllBytes($src.Path)
        $hash = Get-TextSha256 (([Text.Encoding]::UTF8.GetString($bytes)) -replace "`r`n", "`n")
        if ($hash -ne $src.Sha256) { throw "$($src.Path) does not match its pin (sha256 $hash, pinned $($src.Sha256))" }
        $dest = Join-Path $Dir $name
        [IO.File]::WriteAllBytes($dest, $bytes)
        $out[$name] = $dest
    }
    return $out
}

# Classify cutover-contact-api.ps1 -Redeploy output. Pure (tested by test-contact-api-route.ps1).
# Outcome: pass | refused | build-failed | rolled-back | restore-failed | error. Previous: the 12-char sha prefix
# the script read from the VM's stack before it changed anything ('' if not printed).
function ConvertFrom-RedeployOutput {
    param([string[]]$Lines, [int]$ExitCode)
    $text = (@($Lines) -join "`n")
    $prev = ''
    if ($text -match 'CONTACT-API REDEPLOY PASS \([0-9a-f]{12}; previous ([0-9a-f]{12})\)') { $prev = $Matches[1] }
    $blockers = @(@($Lines) | Where-Object { "$_" -match '^BLOCKER: ' } | ForEach-Object { ("$_" -replace '^BLOCKER: ', '').Trim() })
    $outcome = 'error'
    if ($ExitCode -eq 0 -and $text -match 'CONTACT-API REDEPLOY PASS') { $outcome = 'pass' }
    elseif ($text -match 'blocker\(s\); nothing changed' -or $text -match 'cannot read the current stack \(TAG / compose files\); nothing changed') { $outcome = 'refused' }
    elseif ($text -match 'CONTACT-API REDEPLOY ROLLED BACK') {
        if ($text -match 'previous image restored but not UP|restore of the previous stack failed|still failing:') { $outcome = 'restore-failed' }
        elseif ($text -match 'FAILED during (image|stack):') { $outcome = 'build-failed' }
        else { $outcome = 'rolled-back' }
    }
    $first = @(@($Lines) | Where-Object { "$_" -match 'FAILED during |BLOCKER: |CONTACT-API ' } | Select-Object -First 3) -join ' | '
    return [pscustomobject]@{ Outcome = $outcome; ExitCode = $ExitCode; Previous = $prev; Blockers = $blockers; Summary = $first }
}

# Run the vendored cutover-contact-api.ps1 -Redeploy for one commit of the elevated clone. Returns the
# ConvertFrom-RedeployOutput object; every output line goes into this run's log.
function Invoke-ContactApiRedeploy {
    param([string]$Sha)
    if ($Sha -cnotmatch '^[0-9a-f]{40}$') { throw "redeploy sha must be 40 lowercase hex ($Sha)" }
    $files = Install-VmDeployScripts
    $tmp = Join-Path $script:ElevHome 'tmp'
    $ghDir = Join-Path $script:ElevHome 'config\gh-empty'
    foreach ($d in $tmp, $ghDir) { if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null } }
    $names = @('TEMP', 'TMP', 'GH_CONFIG_DIR', 'GH_TOKEN', 'GITHUB_TOKEN', 'GH_HOST', 'CURL_HOME')
    $saved = @{}; foreach ($n in $names) { $saved[$n] = [Environment]::GetEnvironmentVariable($n, 'Process') }
    $lines = @(); $code = -1
    try {
        # TEMP: the script stages the source tar and curl bodies there (user TEMP is writable by the loop).
        # gh: an empty admin-only config dir, so nothing user-writable configures it (its CI check then only warns;
        # the loop already gated the merge). curl reads no rc file (-q in the script; CURL_HOME as well).
        foreach ($n in 'TEMP', 'TMP') { [Environment]::SetEnvironmentVariable($n, $tmp, 'Process') }
        [Environment]::SetEnvironmentVariable('GH_CONFIG_DIR', $ghDir, 'Process')
        [Environment]::SetEnvironmentVariable('CURL_HOME', $ghDir, 'Process')
        foreach ($n in 'GH_TOKEN', 'GITHUB_TOKEN', 'GH_HOST') { [Environment]::SetEnvironmentVariable($n, $null, 'Process') }
        $argList = @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', $files['cutover-contact-api.ps1'],
            '-Redeploy', '-Commit', $Sha, '-Repo', $script:LiveDir, '-HomelabLib', $files['common.ps1'],
            '-BackupDir', (Join-Path $script:ElevHome 'backups\contact-api'), '-SkipLoopHealth')
        Write-Log "contact API in the docker-host VM: pinned cutover-contact-api.ps1 -Redeploy -Commit $Sha"
        $prevEap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        $lines = @(& "$PSHOME\powershell.exe" @argList 2>&1 | ForEach-Object { "$_" })
        $code = $LASTEXITCODE
        $ErrorActionPreference = $prevEap
    } finally {
        foreach ($n in $names) { [Environment]::SetEnvironmentVariable($n, $saved[$n], 'Process') }
    }
    foreach ($l in $lines) { Write-Log "  vm| $l" 'OUT' }
    $r = ConvertFrom-RedeployOutput -Lines $lines -ExitCode $code
    Write-Log "redeploy of ${Sha}: $($r.Outcome) (exit $code) $($r.Summary)" $(if ($r.Outcome -eq 'pass') { 'INFO' } else { 'ERROR' })
    return $r
}

# A 12-char prefix from the script's output -> full sha in the elevated clone ('' if unknown/ambiguous).
function Resolve-ClonePrefix {
    param([string]$Prefix)
    if ($Prefix -cnotmatch '^[0-9a-f]{7,40}$') { return '' }
    $r = Invoke-Git -Repo $script:LiveDir -Arguments @('rev-parse', '--verify', '--quiet', "$Prefix^{commit}") -AllowFail -Quiet
    if ($r.Code -ne 0) { return '' }
    $v = "$(@($r.Output | Where-Object { $_ }) | Select-Object -Last 1)".Trim()
    if ($v -cmatch '^[0-9a-f]{40}$') { return $v }
    return ''
}

# ---- HOOK: extra preconditions ----------------------------------------------------------------------
# The jar path is hardcoded in the NSSM service: a changed artifactId/version would deploy nothing.
# In the VM: the pinned scripts must match, the NSSM service must be stopped (otherwise java, not the portproxy,
# answers 127.0.0.1:8080), the target must carry the VM files, and it must not move the VM backwards/sideways.
function Test-ServerPreconditions {
    param([string]$Prev, [string]$Target, [string[]]$Changed)
    $where = ''
    try { $where = Get-ContactApiHome } catch { return "cannot tell where the contact API runs: $($_.Exception.Message)" }
    Write-Log "contact API home: $where (state.json contactApi)"
    if ($where -eq 'vm') {
        try { $null = Install-VmDeployScripts } catch { return "contactApi = vm, but the pinned VM deploy scripts do not match: $($_.Exception.Message). Update the pins in innovation\hooks-server.ps1 by PR, then install-task.ps1 -ElevatedOnly" }
        $svc = Get-Service -Name "$(Get-Cfg 'server.serviceName')" -ErrorAction SilentlyContinue
        if ($svc -and "$($svc.Status)" -eq 'Running') { return "contactApi = vm but the NSSM service $($svc.Name) is Running: the cutover is half done (cutover-contact-api.ps1 -Rollback or finish it first)" }
        foreach ($p in 'deploy/compose.yaml', 'deploy/compose.vm.yaml', 'Dockerfile') {
            $e = Invoke-Git -Repo $script:LiveDir -Arguments @('cat-file', '-e', "${Target}:$p") -AllowFail -Quiet
            if ($e.Code -ne 0) { return "target $Target has no ${p}: it cannot run in the docker-host VM" }
        }
        $vmSha = Get-VmImageSha
        if ($vmSha) {
            $k = Invoke-Git -Repo $script:LiveDir -Arguments @('cat-file', '-e', "$vmSha^{commit}") -AllowFail -Quiet
            if ($k.Code -ne 0) { return "the VM runs $vmSha (state.json), which the elevated clone does not know" }
            $anc = Invoke-Git -Repo $script:LiveDir -Arguments @('merge-base', '--is-ancestor', $vmSha, $Target) -AllowFail -Quiet
            if ($anc.Code -ne 0) { return "the VM runs $vmSha, which is not an ancestor of ${Target}: refusing to move it sideways/backwards" }
        } else { Write-Log 'state.json has no contactApiImage: the redeploy reads the running TAG itself' 'WARN' }
        return $null
    }
    $a = Get-ArtifactCfg
    if (-not (Test-Path -LiteralPath $a.LiveJar)) { return "live jar not found at $($a.LiveJar)" }
    $pom = (Invoke-Git -Repo $script:LiveDir -Arguments @('show', "${Target}:pom.xml") -Quiet).Output -join "`n"
    if ($pom -notmatch '<artifactId>personal-site-api</artifactId>\s*<version>0\.0\.1-SNAPSHOT</version>') { return 'pom artifactId/version changed; the service jar path would not match (manual / needs Ve)' }
    return $null
}

# ---- HOOK: swap -------------------------------------------------------------------------------------
# Build first (a build failure throws BEFORE the service is touched, installFailed = true), back up the live
# jar, stop / copy / start, then move the clone's HEAD to the target.
function Invoke-ServerSwap {
    param([string]$Prev, [string]$Target, [string[]]$Changed, $Record, [string]$StateFile)
    $where = Get-ContactApiHome
    $Record.contactApi = $where
    if ($where -eq 'vm') {
        $Record.vmPrevSha = Get-VmImageSha
        Save-JsonFile -Path $StateFile -Object $Record
        $r = Invoke-ContactApiRedeploy -Sha $Target
        $Record.vmRedeploy = $r.Outcome
        if ($r.Previous) {
            # the script's own reading of the VM's TAG beats state.json (user-writable, and not set by every path)
            $full = Resolve-ClonePrefix $r.Previous
            if ($full -and $full -ne "$($Record.vmPrevSha)") { Write-Log "previous VM image per the redeploy: $full (state.json said '$($Record.vmPrevSha)')" 'WARN'; $Record.vmPrevSha = $full }
        }
        Save-JsonFile -Path $StateFile -Object $Record
        switch ($r.Outcome) {
            'pass' { Invoke-Git -Repo $script:LiveDir -Arguments @('reset', '--hard', $Target) -Quiet | Out-Null; return }
            'refused' { $Record.installFailed = $true; throw "VM redeploy refused, nothing changed: $($r.Blockers -join '; ')" }
            'build-failed' { $Record.installFailed = $true; throw "VM image build/stack write failed before the container was touched: $($r.Summary)" }
            'rolled-back' { $Record.vmSelfRestored = $true; throw "VM redeploy failed its checks; the script put the previous image back: $($r.Summary)" }
            'restore-failed' { throw "VM redeploy failed AND its own restore is not healthy: $($r.Summary)" }
            default { throw "VM redeploy ended without a known result (exit $($r.ExitCode)): $($r.Summary)" }
        }
    }
    $svc = "$(Get-Cfg 'server.serviceName')"
    $a = Get-ArtifactCfg
    try {
        $staging = Export-ServerSource -Sha $Target
        Write-Log "staging $staging"
        $newJar = Invoke-ServerBuild -Dir $staging
    } catch { $Record.installFailed = $true; throw "build failed, nothing changed: $_" }
    if (-not (Test-Path -LiteralPath $a.BackupDir)) { New-Item -ItemType Directory -Path $a.BackupDir | Out-Null }
    $backup = Join-Path $a.BackupDir ("personal-site-api-{0}-{1}.jar" -f (Get-Date -Format 'yyyyMMdd-HHmmss'), $Prev.Substring(0, 7))
    Copy-Item -LiteralPath $a.LiveJar -Destination $backup
    if ((Get-Item -LiteralPath $backup).Length -ne (Get-Item -LiteralPath $a.LiveJar).Length) { throw 'backup size mismatch' }
    Get-ChildItem -LiteralPath $a.BackupDir -Filter 'personal-site-api-*.jar' | Sort-Object Name -Descending | Select-Object -Skip $a.Keep | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force }
    $Record.backup = $backup; $Record.staging = $staging
    Save-JsonFile -Path $StateFile -Object $Record
    Write-Log "backed up the live jar to $backup"
    Restart-ServerService -Jar $newJar -Svc $svc
    Invoke-Git -Repo $script:LiveDir -Arguments @('reset', '--hard', $Target) -Quiet | Out-Null
    Sync-ServerSource -From $staging
}

# ---- HOOK: restore ----------------------------------------------------------------------------------
# Put the recorded backup jar back (from the record only, never from a request) and the clone's HEAD with it.
function Invoke-ServerRestore {
    param($Record)
    $head = Get-GitValue -Repo $script:LiveDir -Arguments @('rev-parse', 'HEAD')
    if ("$($Record.contactApi)" -eq 'vm') {
        if ($Record.installFailed) { Write-Log 'the VM redeploy changed nothing: no restore needed' }
        elseif ($Record.vmSelfRestored) { Write-Log 'the VM redeploy already put the previous image back: verifying only' }
        else {
            $prevVm = "$($Record.vmPrevSha)"
            if ($prevVm -cnotmatch '^[0-9a-f]{40}$') { throw 'no previous VM image recorded: restore by hand (cutover-contact-api.ps1 -Redeploy -Commit <sha>, or -Rollback to NSSM)' }
            $now = Get-ContactApiHome
            if ($now -ne 'vm') { throw "state.json contactApi is now '$now', not vm: not redeploying in the VM (human needed)" }
            Write-Log "restoring the VM to $prevVm"
            $r = Invoke-ContactApiRedeploy -Sha $prevVm
            if ($r.Outcome -ne 'pass') { throw "redeploy of the previous image $prevVm ended '$($r.Outcome)': $($r.Summary)" }
        }
        if ($head -ne $Record.prevSha) { Invoke-Git -Repo $script:LiveDir -Arguments @('reset', '--hard', $Record.prevSha) -Quiet | Out-Null }
        return
    }
    $svc = "$(Get-Cfg 'server.serviceName')"
    $a = Get-ArtifactCfg
    $backup = "$($Record.backup)"
    if ($backup) {
        if (-not (Test-Path -LiteralPath $backup)) { throw "backup jar not found: $backup" }
        $root = (Resolve-Path -LiteralPath $a.BackupDir).Path
        if (-not (Resolve-Path -LiteralPath $backup).Path.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase)) { throw "backup jar must live under $root" }
        Write-Log "restoring $backup"
        Restart-ServerService -Jar $backup -Svc $svc
    } elseif ($Record.installFailed) {
        Write-Log 'the build failed before the swap: the live jar was never replaced'
        if ((Get-Service -Name $svc).Status -ne 'Running') { Start-Service -Name $svc }
    } else { throw 'no backup jar recorded for this deploy' }
    if ($head -ne $Record.prevSha) { Invoke-Git -Repo $script:LiveDir -Arguments @('reset', '--hard', $Record.prevSha) -Quiet | Out-Null }
    if (-not (Wait-ServiceState -Name $svc -State 'Running' -TimeoutSec 90)) { throw 'service did not reach Running' }
    if ($backup) { try { Sync-ServerSource -From (Export-ServerSource -Sha $Record.prevSha) } catch { Write-Log "source mirror of the previous sha failed: $_" 'WARN' } }
}

# ---- HOOK: verification -----------------------------------------------------------------------------
# Local /api/health UP, then N more checks with the service Running and the java pid stable (NSSM's restart
# can hide a crash loop); actuator health (smokeGets); Funnel /api/health; then the contract checks that
# cannot mutate anything: an empty contact POST must be a 400 "Validation failed", a honeypot-only POST must
# be the normal 200 "received" (dropped by the API, no email), and the CORS preflight from the Pages origin
# must echo exactly that origin.
function Test-ServerHealthy {
    $svc = "$(Get-Cfg 'server.serviceName')"
    $health = "$(Get-Cfg 'server.healthUrl')"
    $expect = "$(Get-Cfg 'server.healthExpect' '.')"
    $stable = [int](Get-Cfg 'server.stableChecks' 4)
    $interval = [int](Get-Cfg 'server.checkIntervalSec' 10)
    $deadline = (Get-Date).AddSeconds([int](Get-Cfg 'server.startupTimeoutSec' 120))
    $up = $false
    while ((Get-Date) -lt $deadline) {
        $h = Invoke-Http -Url $health -TimeoutSec 10
        if ($h.Status -eq 200 -and $h.Body -match $expect) { $up = $true; break }
        Start-Sleep -Seconds 3
    }
    if (-not $up) { Write-Log "local health ($health) never reported UP" 'ERROR'; return $false }
    # In the VM there is no local java child to watch: 127.0.0.1:8080 is the portproxy, and the NSSM service must
    # stay stopped (if it ran, java would answer instead of the container). A crash-looping container shows up
    # as failed health in the stable window (cutover-contact-api.ps1 already checked its shape and UP state).
    $vm = $false
    try { $vm = ((Get-ContactApiHome) -eq 'vm') } catch { Write-Log "cannot tell where the contact API runs: $_" 'ERROR'; return $false }
    $pid0 = $null
    if (-not $vm) { $pid0 = Get-ServiceChildPid }
    Write-Log "health ok; $(if ($vm) { 'docker-host VM via the portproxy' } else { "app pid $pid0" }); watching for $($stable * $interval)s"
    for ($i = 1; $i -le $stable; $i++) {
        Start-Sleep -Seconds $interval
        $st = "$((Get-Service -Name $svc -ErrorAction SilentlyContinue).Status)"
        $h = Invoke-Http -Url $health -TimeoutSec 10
        if ($vm) {
            Write-Log "check $i/${stable} (vm): nssm=$st health=$($h.Status)"
            if ($st -eq 'Running') { Write-Log "contactApi = vm but the NSSM service is Running" 'ERROR'; return $false }
            if (-not ($h.Status -eq 200 -and $h.Body -match $expect)) { Write-Log "health failed: $($h.Status)" 'ERROR'; return $false }
            continue
        }
        $p = Get-ServiceChildPid
        Write-Log "check $i/${stable}: service=$st health=$($h.Status) pid=$p"
        if ("$st" -ne 'Running') { Write-Log "service is $st" 'ERROR'; return $false }
        if (-not ($h.Status -eq 200 -and $h.Body -match $expect)) { Write-Log "health failed: $($h.Status)" 'ERROR'; return $false }
        if ($pid0 -and $p -and $p -ne $pid0) { Write-Log "app pid changed ${pid0} -> ${p}: the service manager restarted a crashing app" 'ERROR'; return $false }
    }
    foreach ($g in @(Get-Cfg 'server.smokeGets' @())) {
        $attempts = 5; if ($g.attempts) { $attempts = [int]$g.attempts }
        $r = Invoke-HttpRetry -Url $g.url -ExpectRegex "$($g.expect)" -Attempts $attempts
        if (-not $r.Ok) { Write-Log "$($g.url) failed on every attempt ($($r.Status))" 'ERROR'; return $false }
    }
    $pub = "$(Get-Cfg 'server.publicHealthUrl' '')"
    if ($pub) {
        $r = Invoke-HttpRetry -Url $pub -ExpectRegex $expect -Attempts 6 -DelaySec 10 -TimeoutSec 20
        if (-not $r.Ok) { Write-Log "public health ($pub) failed" 'ERROR'; return $false }
    }
    $contact = 'http://127.0.0.1:8080/api/contact'
    $bad = Invoke-ApiProbe -Url $contact -Method 'POST' -Headers @{ 'Content-Type' = 'application/json' } -Body '{"name":"","email":"","message":""}'
    if (-not ($bad.Status -eq 400 -and $bad.Body -match 'Validation failed')) { Write-Log "validation check failed: $($bad.Status)" 'ERROR'; return $false }
    $hp = Invoke-ApiProbe -Url $contact -Method 'POST' -Headers @{ 'Content-Type' = 'application/json' } `
        -Body '{"name":"Innovation Loop Verify","email":"verify@example.com","message":"Automated post-deploy honeypot check. Not a real message.","website":"x"}'
    if (-not ($hp.Status -eq 200 -and $hp.Body -match '"status"\s*:\s*"received"')) { Write-Log "honeypot check failed: $($hp.Status)" 'ERROR'; return $false }
    $opt = Invoke-ApiProbe -Url $contact -Method 'OPTIONS' -Headers @{ 'Origin' = 'https://vekbui96.github.io'; 'Access-Control-Request-Method' = 'POST' }
    if ($opt.AllowOrigin -ne 'https://vekbui96.github.io') { Write-Log "CORS preflight failed: $($opt.Status) allow-origin=$($opt.AllowOrigin)" 'ERROR'; return $false }
    if (-not $vm -and (Get-ServiceChildPid) -ne $pid0) { Write-Log 'app pid changed during the checks' 'ERROR'; return $false }
    Write-Log 'server verification passed (health, actuator, Funnel, validation 400, honeypot 200, CORS)'
    return $true
}
