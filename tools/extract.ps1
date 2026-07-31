<#
Extracts Tanabe-Sugano term energies from the CAMMAG 4.5 .xlsm workbooks
(the 'ord' sheet, always xl/worksheets/sheet1.xml) into data/ts-d{n}.json.

This is the authoritative build step for this project's data/*.json files.
Run it whenever the source workbooks change. It is not part of the shipped
site — the site only ever reads the committed JSON.
#>

param(
    [string]$SourceDir = 'C:\Users\ASUS\AppData\Local\Temp',
    [string]$OutDir    = (Join-Path $PSScriptRoot '..\data'),
    [string]$WorkDir   = (Join-Path $env:TEMP 'ts-extract-work')
)

$ErrorActionPreference = 'Stop'
$M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'

function ColLetterToNum([string]$ref) {
    $letters = ($ref -replace '[0-9]', '')
    $num = 0
    foreach ($ch in $letters.ToCharArray()) { $num = $num * 26 + ([int][char]$ch - 64) }
    return $num
}

# --- per-workbook layout, verified by hand against the source files ---
$configs = @(
    [pscustomobject]@{ N=2; File='TSd2cammag.xlsm'; HeaderRow=13; XCol='A'; YFrom=2;  YTo=12; RowFrom=14; RowTo=80;  B=886;  C=3916 }
    [pscustomobject]@{ N=3; File='TSd3cammag.xlsm'; HeaderRow=13; XCol='A'; YFrom=2;  YTo=21; RowFrom=14; RowTo=102; B=933;  C=4199 }
    [pscustomobject]@{ N=4; File='TSd4cammag.xlsm'; HeaderRow=12; XCol='A'; YFrom=2;  YTo=44; RowFrom=13; RowTo=82;  B=796;  C=3662 }  # row83 dropped: corrupt (missing cell)
    [pscustomobject]@{ N=5; File='TSd5cammag.xlsm'; HeaderRow=12; XCol='A'; YFrom=2;  YTo=43; RowFrom=13; RowTo=93;  B=859;  C=3848 }
    [pscustomobject]@{ N=6; File='TSd6cammag.xlsm'; HeaderRow=9;  XCol='B'; YFrom=3;  YTo=45; RowFrom=10; RowTo=100; B=1080; C=4774 }
    [pscustomobject]@{ N=7; File='TSd7cammag.xlsm'; HeaderRow=13; XCol='A'; YFrom=2;  YTo=21; RowFrom=14; RowTo=94;  B=986;  C=4565 }
    [pscustomobject]@{ N=8; File='TSd8cammag.xlsm'; HeaderRow=13; XCol='B'; YFrom=3;  YTo=13; RowFrom=14; RowTo=94;  B=1042; C=4908 }  # col A is a bogus row index, not delta/B
)

if (-not (Test-Path $OutDir))  { New-Item -ItemType Directory -Force -Path $OutDir | Out-Null }
if (Test-Path $WorkDir) { Remove-Item $WorkDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null

function Parse-Label([string]$raw) {
    $s = ($raw -replace '\s', '')
    # plain: 3T1g(F)  or  6A1g   (no parent)
    if ($s -match '^(\d)(A1g|A2g|Eg|T1g|T2g)(?:\(([A-Za-z0-9]+)\))?$') {
        return [pscustomobject]@{ Mult = [int]$Matches[1]; Sym = $Matches[2]; Parent = $(if ($Matches[3]) { $Matches[3] } else { $null }) }
    }
    # compound: two accidentally-degenerate CAMMAG states merged into one column, e.g. 4A1g/4Eg(G)
    if ($s -match '^(\d)(A1g|A2g|Eg|T1g|T2g)\/(\d)(A1g|A2g|Eg|T1g|T2g)(?:\(([A-Za-z0-9]+)\))?$') {
        $m1 = [int]$Matches[1]; $m2 = [int]$Matches[3]
        if ($m1 -ne $m2) { throw "Compound label '$raw' has mismatched multiplicities" }
        return [pscustomobject]@{ Mult = $m1; Sym = "$($Matches[2])/$($Matches[4])"; Parent = $(if ($Matches[5]) { $Matches[5] } else { $null }) }
    }
    throw "Could not parse term label '$raw'"
}

$summary = @()

foreach ($cfg in $configs) {
    Write-Output "=== d$($cfg.N) ($($cfg.File)) ==="

    $src = Join-Path $SourceDir $cfg.File
    if (-not (Test-Path $src)) { throw "Source not found: $src" }
    $extractDir = Join-Path $WorkDir "d$($cfg.N)"
    Copy-Item $src "$extractDir.zip" -Force -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Force -Path $extractDir | Out-Null
    Copy-Item $src (Join-Path $WorkDir "d$($cfg.N).zip") -Force
    Expand-Archive -Path (Join-Path $WorkDir "d$($cfg.N).zip") -DestinationPath $extractDir -Force

    # shared strings
    $sst = @()
    $sstPath = Join-Path $extractDir 'xl\sharedStrings.xml'
    if (Test-Path $sstPath) {
        $sd = New-Object System.Xml.XmlDocument; $sd.Load((Resolve-Path $sstPath).Path)
        $n2 = New-Object System.Xml.XmlNamespaceManager($sd.NameTable); $n2.AddNamespace('m', $M)
        foreach ($si in $sd.SelectNodes('//m:sst/m:si', $n2)) { $sst += (($si.SelectNodes('.//m:t', $n2) | ForEach-Object { $_.InnerText }) -join '') }
    }

    $doc = New-Object System.Xml.XmlDocument; $doc.Load((Join-Path $extractDir 'xl\worksheets\sheet1.xml'))
    $nsm = New-Object System.Xml.XmlNamespaceManager($doc.NameTable); $nsm.AddNamespace('m', $M)

    # index rows by row number, cells by column number
    $rowsByNum = @{}
    foreach ($r in $doc.SelectNodes('//m:sheetData/m:row', $nsm)) {
        $rn = [int]$r.GetAttribute('r')
        if ($rn -ne $cfg.HeaderRow -and ($rn -lt $cfg.RowFrom -or $rn -gt $cfg.RowTo)) { continue }
        $cells = @{}
        foreach ($cell in $r.SelectNodes('m:c', $nsm)) {
            $cn = ColLetterToNum $cell.GetAttribute('r')
            $t = $cell.GetAttribute('t')
            $vn = $cell.SelectSingleNode('m:v', $nsm)
            if (-not $vn) { continue }
            $v = $vn.InnerText
            if ($t -eq 's') { $v = $sst[[int]$v] } else { $v = [double]$v }
            $cells[$cn] = $v
        }
        $rowsByNum[$rn] = $cells
    }

    # --- header / term metadata ---
    $xColNum = ColLetterToNum $cfg.XCol
    $header = $rowsByNum[$cfg.HeaderRow]
    $termCols = @()
    $seenLabels = @{}
    for ($c = $cfg.YFrom; $c -le $cfg.YTo; $c++) {
        if (-not $header.ContainsKey($c)) { throw "d$($cfg.N): missing header at column $c" }
        $raw = [string]$header[$c]
        $parsed = Parse-Label $raw
        if (-not $seenLabels.ContainsKey($raw)) { $seenLabels[$raw] = 0 }
        $seenLabels[$raw]++
        $termCols += [pscustomobject]@{
            Col = $c; Label = $raw; Mult = $parsed.Mult; Sym = $parsed.Sym; Parent = $parsed.Parent
        }
    }
    # assign dedup occurrence indices (2nd+ instance of an identical label)
    $occurCount = @{}
    foreach ($t in $termCols) {
        if (-not $occurCount.ContainsKey($t.Label)) { $occurCount[$t.Label] = 0 }
        $occurCount[$t.Label]++
        $t | Add-Member -NotePropertyName Occurrence -NotePropertyValue $occurCount[$t.Label]
    }

    # --- rows, hard-fail on any missing cell in the required range ---
    $rowNums = $cfg.RowFrom..$cfg.RowTo
    $x = @()
    $rawE = @{}
    foreach ($t in $termCols) { $rawE[$t.Col] = @() }
    foreach ($rn in $rowNums) {
        if (-not $rowsByNum.ContainsKey($rn)) { throw "d$($cfg.N): missing row $rn" }
        $row = $rowsByNum[$rn]
        if (-not $row.ContainsKey($xColNum)) { throw "d$($cfg.N): missing x cell at row $rn" }
        $x += [double]$row[$xColNum]
        foreach ($t in $termCols) {
            if (-not $row.ContainsKey($t.Col)) { throw "d$($cfg.N): missing cell at row $rn col $($t.Col) (term $($t.Label)) - source data is incomplete for this row" }
            $rawE[$t.Col] += [double]$row[$t.Col]
        }
    }

    # monotonic strictly increasing x check
    for ($i = 1; $i -lt $x.Count; $i++) {
        if ($x[$i] -le $x[$i - 1]) { throw "d$($cfg.N): x grid not strictly increasing at index $i ($($x[$i-1]) -> $($x[$i]))" }
    }

    # --- re-reference every row to the row minimum (the running ground state) ---
    $refE = @{}
    foreach ($t in $termCols) { $refE[$t.Col] = New-Object double[] $rowNums.Count }
    $groundColPerRow = New-Object int[] $rowNums.Count
    for ($i = 0; $i -lt $rowNums.Count; $i++) {
        $min = [double]::PositiveInfinity
        $minCol = -1
        foreach ($t in $termCols) {
            $v = $rawE[$t.Col][$i]
            if ($v -lt $min) { $min = $v; $minCol = $t.Col }
        }
        $groundColPerRow[$i] = $minCol
        foreach ($t in $termCols) { $refE[$t.Col][$i] = $rawE[$t.Col][$i] - $min }
    }

    # ground multiplicity at x=0 (tie group - all identically 0 at the free-ion limit)
    $tieAtZero = $termCols | Where-Object { $refE[$_.Col][0] -eq 0 }
    $distinctMults = ($tieAtZero | Select-Object -ExpandProperty Mult -Unique)
    if ($distinctMults.Count -ne 1) { throw "d$($cfg.N): inconsistent multiplicities tied at x=0: $($distinctMults -join ',')" }
    $groundMultHS = $distinctMults[0]

    # HS ground column = whichever column stays at the row minimum immediately after x=0
    $groundColHS = $groundColPerRow[1]

    # crossover detection: first row where the ground *multiplicity* changes
    $crossoverIdx = -1
    $groundMultLS = $null
    $groundColLS = $null
    for ($i = 0; $i -lt $rowNums.Count; $i++) {
        $gc = $groundColPerRow[$i]
        $gm = ($termCols | Where-Object { $_.Col -eq $gc }).Mult
        if ($gm -ne $groundMultHS) { $crossoverIdx = $i; $groundMultLS = $gm; break }
    }
    $crossoverX = $null
    if ($crossoverIdx -ge 0) {
        $crossoverX = $x[$crossoverIdx]
        $groundColLS = $groundColPerRow[$rowNums.Count - 1]
        $lsGroundMultAtEnd = ($termCols | Where-Object { $_.Col -eq $groundColLS }).Mult
        # sanity: at most one switch across the whole range
        $observedMults = @($groundMultHS)
        foreach ($gc2 in $groundColPerRow) {
            $gm2 = ($termCols | Where-Object { $_.Col -eq $gc2 }).Mult
            if ($observedMults -notcontains $gm2) { $observedMults += $gm2 }
        }
        if ($observedMults.Count -gt 2) { throw "d$($cfg.N): more than one ground-state crossover detected ($($observedMults -join ',')) - needs manual review" }
    }

    # --- spin-allowed tagging ---
    $bandsHS = 0
    $bandsLS = 0
    foreach ($t in $termCols) {
        $isGroundHS = ($t.Col -eq $groundColHS)
        $spinAllowedHS = (-not $isGroundHS) -and ($t.Mult -eq $groundMultHS)
        if ($spinAllowedHS) { $bandsHS++ }
        $t | Add-Member -NotePropertyName SpinAllowedHS -NotePropertyValue $spinAllowedHS

        $spinAllowedLS = $false
        if ($null -ne $groundMultLS) {
            $isGroundLS = ($t.Col -eq $groundColLS)
            $spinAllowedLS = (-not $isGroundLS) -and ($t.Mult -eq $groundMultLS)
            if ($spinAllowedLS) { $bandsLS++ }
        }
        $t | Add-Member -NotePropertyName SpinAllowedLS -NotePropertyValue $spinAllowedLS
        $t | Add-Member -NotePropertyName IsGroundHS -NotePropertyValue $isGroundHS
        $t | Add-Member -NotePropertyName IsGroundLS -NotePropertyValue ($groundColLS -and $t.Col -eq $groundColLS)
    }

    Write-Output ("  groundHS=" + ($termCols | Where-Object IsGroundHS).Label + "  mult=$groundMultHS  bandsHS=$bandsHS")
    if ($crossoverX) {
        Write-Output ("  groundLS=" + ($termCols | Where-Object IsGroundLS).Label + "  mult=$groundMultLS  bandsLS=$bandsLS  crossoverX=$([math]::Round($crossoverX,3))")
    } else {
        Write-Output "  no spin crossover in range"
    }

    # --- assemble JSON-ready structure ---
    $termsOut = foreach ($t in $termCols) {
        $display = $t.Label
        if ($occurCount[$t.Label] -gt 1) { $display = "$($t.Label) (state $($t.Occurrence))" }
        [ordered]@{
            col           = $t.Col
            label         = $t.Label
            display       = $display
            mult          = $t.Mult
            sym           = $t.Sym
            parent        = $t.Parent
            isGroundHS    = [bool]$t.IsGroundHS
            isGroundLS    = [bool]$t.IsGroundLS
            spinAllowedHS = [bool]$t.SpinAllowedHS
            spinAllowedLS = [bool]$t.SpinAllowedLS
            E             = @($refE[$t.Col] | ForEach-Object { [math]::Round($_, 6) })
        }
    }

    $out = [ordered]@{
        n           = $cfg.N
        source      = $cfg.File
        cammag      = [ordered]@{ B = $cfg.B; C = $cfg.C; CoverB = [math]::Round($cfg.C / $cfg.B, 6); zeta = 0 }
        groundMultHS = $groundMultHS
        groundMultLS = $groundMultLS
        crossoverX  = $(if ($crossoverX) { [math]::Round($crossoverX, 6) } else { $null })
        xMax        = [math]::Round($x[-1], 6)
        x           = @($x | ForEach-Object { [math]::Round($_, 6) })
        terms       = @($termsOut)
    }

    $json = $out | ConvertTo-Json -Depth 6 -Compress
    $outPath = Join-Path $OutDir "ts-d$($cfg.N).json"
    [System.IO.File]::WriteAllText($outPath, $json, (New-Object System.Text.UTF8Encoding($false)))
    $sizeKb = [math]::Round((Get-Item $outPath).Length / 1024, 1)
    Write-Output "  -> $outPath ($sizeKb KB)"

    $summary += [pscustomobject]@{
        d = $cfg.N; groundHS = ($termCols | Where-Object IsGroundHS).Label; bandsHS = $bandsHS
        groundLS = $(if ($crossoverX) { ($termCols | Where-Object IsGroundLS).Label } else { '-' })
        bandsLS = $bandsLS; crossoverX = $(if ($crossoverX) { [math]::Round($crossoverX,2) } else { $null })
    }
}

Write-Output ""
Write-Output "=== summary ==="
$summary | Format-Table -AutoSize
