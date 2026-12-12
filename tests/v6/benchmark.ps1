param([string]$Folder='release',[string]$Part='all',[string]$Prefix='run')
$ErrorActionPreference='Stop'
function Invoke-GameMeasurement {
 param([string]$Kind,[string]$Layout,[int]$Track=0,[int]$Quality=1,[string]$Side='both')
 $base="$Prefix-$Kind-$Layout-$Track-q$Quality"
 $flags=@()
 if ($Layout -ne 'solo'){$flags+='--check-pair'}else{$flags+='--check-full'}
 if ($Kind -eq 'controls'){$flags+='--check-input'}
 if ($Kind -eq 'stress'){$flags+='--stress'}
 if ($Kind -eq 'pad'){$flags+='--check-pad'}
 if ($Kind -eq 'quick'){$flags+='--check'}
 if ($Layout -eq 'vertical'){$flags+='--vertical'}
 if ($Quality -eq 0){$flags+='--fast'}
 if ($Quality -eq 2){$flags+='--max'}
 if ($Track){$flags+="--track=$Track"}
 if($Side -ne 'exe'){
   node tests/v6/bench.mjs $Folder $Kind $Layout $Track "$base-html" $Quality
   if($LASTEXITCODE){throw "HTML $base"}
 }
 if($Side -ne 'html'){
   ./tests/v6/native.ps1 -Folder $Folder -Name "$base-exe" -Flags $flags
 }
}
if($Part -in 'all','primary'){
 foreach($layout in 'solo','horizontal','vertical'){Invoke-GameMeasurement 'test' $layout}
}
if($Part -in 'all','inputs'){
 foreach($layout in 'horizontal','vertical'){Invoke-GameMeasurement 'controls' $layout}
 Invoke-GameMeasurement 'pad' 'solo'
}
if($Part -in 'all','stress'){
 foreach($track in 2,5,7,8,9,10){Invoke-GameMeasurement 'stress' 'horizontal' $track}
}
if($Part -eq 'sample'){Invoke-GameMeasurement 'quick' 'horizontal' 0 1 'html'}
if($Part -eq 'fast'){Invoke-GameMeasurement 'test' 'horizontal' 0 0}
if($Part -eq 'maximum'){Invoke-GameMeasurement 'stress' 'vertical' 8 2}
