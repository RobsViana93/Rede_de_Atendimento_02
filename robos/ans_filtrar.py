"""Lê a base "Produtos e Prestadores Hospitalares" da ANS (zip com um CSV por UF) sem descompactar
no disco e grava, por operadora, os hospitais com vínculo ativo em planos ativos.

Uso: python -I ans_filtrar.py <zip> <saida.json> '{"bradesco": ["005711", "421715"]}'
"""
import csv
import json
import sys
import zipfile

caminho_zip, caminho_saida, alvos = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
operadora_do_registro = {r: op for op, regs in alvos.items() for r in regs}
marcas = [f'"{r}"'.encode() for r in operadora_do_registro]
resultado = {op: {} for op in alvos}

with zipfile.ZipFile(caminho_zip) as z:
    for info in z.infolist():
        with z.open(info) as f:
            cab = f.readline().decode('utf-8').strip().split(';')
            idx = {c: i for i, c in enumerate(cab)}
            for linha in f:
                if not any(m in linha for m in marcas):
                    continue
                c = next(csv.reader([linha.decode('utf-8', 'replace')], delimiter=';'))
                op = operadora_do_registro.get(c[idx['REGISTRO_OPERADORA']])
                # Vínculo ativo (sem data de fim) em plano ativo (inclui comercialização suspensa, que segue atendendo).
                if not op or c[idx['DT_VINCULO_FIM']] or not c[idx['DE_SITUACAO_PRINCIPAL']].startswith('ATIVO'):
                    continue
                chave = c[idx['CD_CNES']] or (c[idx['CD_CNPJ_ESTB_SAUDE']] + '-' + c[idx['CD_MUNICIPIO']])
                h = resultado[op].setdefault(chave, {
                    'nome': c[idx['NM_ESTABELECIMENTO_SAUDE']].strip(), 'cidade': c[idx['NM_MUNICIPIO']].strip(),
                    'uf': c[idx['SG_UF']].strip(), 'classificacao': c[idx['DE_CLAS_ESTB_SAUDE']].strip(),
                    'cnes': c[idx['CD_CNES']], 'cnpj': c[idx['CD_CNPJ_ESTB_SAUDE']].strip(),
                    'ibge': c[idx['CD_MUNICIPIO']].strip(), 'urgencia': False, 'planos': set()})
                h['urgencia'] |= c[idx['LG_URGENCIA_EMERGENCIA']] == '1'
                # ID_PLANO é único; CD_PLANO se repete entre operadoras diferentes.
                h['planos'].add(c[idx['ID_PLANO']])
        print(info.filename, {op: len(v) for op, v in resultado.items()}, flush=True)

with open(caminho_saida, 'w', encoding='utf-8') as out:
    json.dump({op: [{**h, 'planos': sorted(h['planos'])} for h in v.values()] for op, v in resultado.items()},
              out, ensure_ascii=False)
