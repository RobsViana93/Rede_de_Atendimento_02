@echo off
setlocal enabledelayedexpansion
rem Executado pelo Agendador de Tarefas do Windows (toda segunda, 7h).
cd /d "%~dp0.."
if not exist "robos\saida" mkdir "robos\saida"
set NODE="C:\Program Files\nodejs\node.exe"
for %%L in (amil selecionada) do (
    echo ==== %%L %date% %time% ==== >> "robos\saida\execucoes.log"
    %NODE% robos\amil.cjs %%L >> "robos\saida\execucoes.log" 2>&1
    echo codigo de saida: !errorlevel! >> "robos\saida\execucoes.log"
)
echo ==== liv-saude %date% %time% ==== >> "robos\saida\execucoes.log"
%NODE% robos\liv.cjs >> "robos\saida\execucoes.log" 2>&1
echo codigo de saida: !errorlevel! >> "robos\saida\execucoes.log"
rem Bradesco (e outras do ans.cjs): só baixa e processa quando a ANS publica versão nova.
set PYTHON=C:\Users\rober\AppData\Local\Python\pythoncore-3.15-64\python.exe
echo ==== ans %date% %time% ==== >> "robos\saida\execucoes.log"
%NODE% robos\ans.cjs >> "robos\saida\execucoes.log" 2>&1
echo codigo de saida: !errorlevel! >> "robos\saida\execucoes.log"
rem Rede propria da Hapvida (clinicas e laboratorios), junta-se a ultima coleta da ANS.
echo ==== hapvida-unidades %date% %time% ==== >> "robos\saida\execucoes.log"
%NODE% robos\hapvida-unidades.cjs >> "robos\saida\execucoes.log" 2>&1
echo codigo de saida: !errorlevel! >> "robos\saida\execucoes.log"
