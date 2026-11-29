@echo off
setlocal enabledelayedexpansion
rem Executado pelo Agendador de Tarefas do Windows (toda segunda, 7h).
cd /d "%~dp0.."
if not exist "robos\saida" mkdir "robos\saida"
for %%L in (amil selecionada) do (
    echo ==== %%L %date% %time% ==== >> "robos\saida\execucoes.log"
    "C:\Program Files\nodejs\node.exe" robos\amil.cjs %%L >> "robos\saida\execucoes.log" 2>&1
    echo codigo de saida: !errorlevel! >> "robos\saida\execucoes.log"
)
