$all = Get-Content docs\js\views\faction.js -Encoding UTF8
foreach ($n in 200,240,260,265,270,275,280,285,290,295,300,305) {
  $p = Join-Path $env:TEMP "pre.mjs"
  $all[0..($n-1)] | Set-Content -Path $p -Encoding UTF8
  $out = node --check $p 2>&1 | Out-String
  if ($LASTEXITCODE -eq 0) {
    Write-Output "N=$n => OK"
  } else {
    $lines = $out.Trim() -split "`r?`n"
    $msg = ($lines | Select-Object -First 4) -join " ~ "
    Write-Output "N=$n => $msg"
  }
}
