@echo off
title DailyLevel — Solo Leveling SYSTEM Server
color 0B
echo ====================================================
echo   DAILYLEVEL — [SYSTEM] DAILY CHECK-UP ^& LEVEL UP
echo ====================================================
echo.

cd /d "%~dp0"

set "PYTHON_EXE=python"
if exist ".venv\Scripts\python.exe" (
    set "PYTHON_EXE=.venv\Scripts\python.exe"
) else if exist "C:\laragon\bin\python\python-3.13\python.exe" (
    set "PYTHON_EXE=C:\laragon\bin\python\python-3.13\python.exe"
)

echo [1/2] Menggunakan Python: %PYTHON_EXE%
echo [2/2] Menjalankan server di http://127.0.0.1:8000 ...
echo.
echo   Catatan: Pastikan MySQL di Laragon sudah menyala agar
echo   data tersimpan ke database MySQL `dailylevel`.
echo   (Jika MySQL belum menyala, server otomatis fallback ke SQLite.)
echo.

start "" "http://127.0.0.1:8000"
"%PYTHON_EXE%" -m uvicorn backend.app:app --host 127.0.0.1 --port 8000 --reload
pause
