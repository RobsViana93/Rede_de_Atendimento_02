# Le uma aba de planilha .xlsb e grava as linhas (lista de listas) em JSON. Requer: pip install pyxlsb
import json
import sys

from pyxlsb import open_workbook

arquivo, aba, saida = sys.argv[1:4]
linhas = []
with open_workbook(arquivo) as wb, wb.get_sheet(aba) as sh:
    for r in sh.rows():
        valores = ['' if c.v is None else str(c.v).replace('\xa0', ' ').strip() for c in r]
        if any(valores):
            linhas.append(valores)
with open(saida, 'w', encoding='utf-8') as f:
    json.dump(linhas, f, ensure_ascii=False)
