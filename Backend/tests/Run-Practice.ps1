# Модуль Run-Practice.ps1 — операции раздела tests.
param([string] $OutputDirectory)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
if (-not $OutputDirectory) {
    $OutputDirectory = Join-Path $root ('Backend/TestResults/' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
}
$run = (New-Item -ItemType Directory -Path $OutputDirectory -Force).FullName
Write-Output "Protocols: $run"
Push-Location $root
try {
    $env:ZARYA_TEST_CONFIGURATION = 'Release'
    $log = Join-Path $run 'backend-build.txt'
    & dotnet build Backend/ZaryaWebSiteBackend/ZaryaWebSiteBackend.slnx -c Release --tl:off -fl "-flp:logfile=$log;encoding=UTF-8;verbosity=minimal"
    if ($LASTEXITCODE) { throw 'Build failed' }
    Push-Location Frontend
    try {
        $unit = Join-Path $run 'unit.junit.xml'
        & npm.cmd run test:unit --workspace @zarya/web -- src/entities/news/tests/news.test.js --reporter=verbose --reporter=junit "--outputFile.junit=$unit"
        if ($LASTEXITCODE) { throw 'Unit tests failed' }
    } finally { Pop-Location }
    $env:ZARYA_SQL_TAP = Join-Path $run 'sql-public.tap'
    foreach ($name in @('news', 'database')) {
        $destination = Join-Path $run "$name.tap"
        $options = @('--test', '--test-reporter=spec', '--test-reporter-destination=stdout',
            '--test-reporter=tap', "--test-reporter-destination=$destination")
        & node @options "Backend/tests/$name.integration.test.mjs"
        if ($LASTEXITCODE) { throw "$name tests failed" }
    }

    [xml]$report = Get-Content -LiteralPath $unit -Encoding UTF8 -Raw
    $suite = $report.testsuites.testsuite
    if ($suite.tests -ne '15' -or $suite.skipped -ne '0' -or $suite.failures -ne '0' -or $suite.errors -ne '0') {
        throw 'Unexpected Vitest results'
    }
    $expected = [ordered]@{ news = 10; database = 5; 'sql-public' = 6 }
    foreach ($name in $expected.Keys) {
        $lines = Get-Content -LiteralPath (Join-Path $run "$name.tap") -Encoding UTF8
        if ($lines -notcontains "# pass $($expected[$name])" -or $lines -notcontains '# skipped 0' -or
            $lines -notcontains '# fail 0' -or $lines -notcontains '# cancelled 0') {
            throw "Unexpected or incomplete results: $name"
        }
    }
    Write-Output 'PASS 36/36 | Vitest 15 | HTTP JSON 10 | SQL database 5 | HTTP SQL 6 | skipped 0'
    Write-Output "Protocols: $run"
} finally {
    Remove-Item Env:ZARYA_SQL_TAP -ErrorAction SilentlyContinue
    Remove-Item Env:ZARYA_TEST_CONFIGURATION -ErrorAction SilentlyContinue
    Pop-Location
}
