@echo off
setlocal
title Arret de Mochi
echo == Arret de Mochi ==

rem 1) tout ce qui ecoute sur les ports du projet (3001 api, 3002 bot, 5173 web)
rem 2) tout processus dont la ligne de commande cite le runner, les apps ou le vite du projet
rem 3) arret de l'arbre complet de chaque PID trouve (donc ffmpeg/tsx enfants inclus)

powershell -NoProfile -ExecutionPolicy Bypass -Command "$pat='bot-runner\.mjs|apps[\\/](bot|api|web)[\\/]|vite\.config\.ts'; $ids=New-Object System.Collections.Generic.HashSet[int]; Get-NetTCPConnection -LocalPort 3001,3002,5173 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { [void]$ids.Add([int]$_.OwningProcess) }; Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match $pat } | ForEach-Object { [void]$ids.Add([int]$_.ProcessId) }; $ids.Remove([int]$PID) | Out-Null; if ($ids.Count -eq 0) { Write-Host '  rien a arreter.' } else { foreach ($id in $ids) { $p = Get-Process -Id $id -ErrorAction SilentlyContinue; if ($p) { Write-Host ('  arret de ' + $p.ProcessName + ' (' + $id + ')'); & taskkill.exe /PID $id /T /F 2>$null | Out-Null } } }"

ping -n 3 127.0.0.1 >nul
echo.
echo == Verification ==
powershell -NoProfile -ExecutionPolicy Bypass -Command "$left = Get-NetTCPConnection -LocalPort 3001,3002,5173 -State Listen -ErrorAction SilentlyContinue; if ($left) { $left | ForEach-Object { Write-Host ('  port ' + $_.LocalPort + ' toujours occupe par ' + $_.OwningProcess) } } else { Write-Host '  aucun port 3001/3002/5173 occupe : tout est arrete.' }"

echo.
pause
