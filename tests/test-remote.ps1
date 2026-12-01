param([string]$Destination=(Join-Path ([IO.Path]::GetTempPath()) ('Hub-remote-'+[Guid]::NewGuid().ToString('N'))))
$ErrorActionPreference='Stop'
$src=Split-Path -Parent $PSScriptRoot
$bin=New-Item -ItemType Directory -Force -Path $Destination
$tester=Join-Path $bin.FullName 'RemoteControlTests.exe'
$csc=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
& $csc /nologo /target:exe /platform:x64 /codepage:65001 "/out:$tester" (Join-Path $src 'RemoteControl.cs') (Join-Path $PSScriptRoot 'RemoteControlTests.cs')
if($LASTEXITCODE -ne 0){throw 'Remote-control tests failed to compile'}
& $tester
if($LASTEXITCODE -ne 0){throw 'Remote-control tests failed'}
