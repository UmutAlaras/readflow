@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ======================================================
echo   Okur - Basit EPUB Okuyucu (Yerel Wi-Fi Sunucusu)
echo ======================================================
echo.
for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -notmatch 'Loopback|vEthernet|WSL' -and $_.IPAddress -notmatch '^169\.254\.' -and $_.PrefixOrigin -ne 'WellKnown' } | Select-Object -First 1 -ExpandProperty IPAddress)"`) do set LOCAL_IP=%%i
if defined LOCAL_IP (
  echo Telefondan ayni Wi-Fi aginda su adresi ac:
  echo   http://%LOCAL_IP%:8080
) else (
  echo Yerel IP otomatik bulunamadi. ipconfig ile bakip http://IP:8080 acabilirsin.
)
echo.
echo Bilgisayardan acmak icin: http://localhost:8080
echo Kapatmak icin bu pencereyi kapat veya Ctrl+C bas.
echo ======================================================
echo.
py -3 -m http.server 8080
pause
