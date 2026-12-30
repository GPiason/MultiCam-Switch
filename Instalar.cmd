@echo off
setlocal
cd /d "%~dp0"
python -c "import sys; assert sys.version_info >= (3,11)" >nul 2>&1
if errorlevel 1 (
 echo Instale o Python 3.11 ou mais recente com PATH e Tk em https://www.python.org/downloads/windows/
 pause
 exit /b 1
)
python -I instalar.py
if errorlevel 1 (
 echo A preparacao falhou. Consulte BUILD.md.
 pause
 exit /b 1
)
