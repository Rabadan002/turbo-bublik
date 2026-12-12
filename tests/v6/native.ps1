param([string]$Folder='release',[string]$Name='native',[string[]]$Flags=@('--check'))
$ErrorActionPreference='Stop'
$start=Get-Date
$exe=Get-Item -LiteralPath (Join-Path $Folder 'TurboBublik.exe')
if ($exe.VersionInfo.ProductVersion -ne '6.0.0'){throw 'Not a release executable'}
Start-Process -FilePath $exe.FullName -ArgumentList $Flags -WindowStyle Hidden -Wait
$file=Join-Path $Folder 'check/result.json'
if(!(Test-Path -LiteralPath $file) -or (Get-Item $file).LastWriteTime -lt $start){
  Get-Content -LiteralPath (Join-Path $Folder 'check/error.txt')
  throw 'Missing WebView2 test result'
}
New-Item -ItemType Directory -Force -Path 'qa/v6' | Out-Null
Copy-Item -LiteralPath $file -Destination "qa/v6/$Name.json"
$r=Get-Content $file -Raw | ConvertFrom-Json
if($r.error){throw $r.error}
$r | Select-Object title,width,height,fps,p95,p99,worst,over25,over50,voice | Format-List
if($r.audio.frames -le 0 -or $r.audio.backend -ne 'worklet-wasm' -or $r.initial.grid -ne 15){throw 'Invalid native scene or sound'}
if($Flags -notcontains '--fast' -and ($r.width -ne 3840 -or $r.height -ne 2160)){throw 'Not native 4K'}
if($Flags -contains '--check-input'){
  if(!$r.inputs[1][0].boost -or $r.inputs[1][1].boost -or !$r.inputs[2][1].boost -or $r.inputs[2][0].boost -or $r.motors -lt 1){throw 'Independent control test failed'}
}
