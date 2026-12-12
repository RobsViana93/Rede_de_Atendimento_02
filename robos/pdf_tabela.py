"""Lê as tabelas dos PDFs "Lista de laboratórios por linha de planos" da Bradesco, só com a biblioteca padrão.

Cada página tem um cabeçalho CIDADE | BAIRRO | NOME DO REFERENCIADO | <uma coluna por linha de plano>;
o plano atendido é um símbolo (✓) desenhado como texto em hexadecimal (<00DB>). O texto é reagrupado em
linhas pela altura (com tolerância: nas listas regionais o nome às vezes fica um pouco acima da linha),
e cada ✓ vai para a coluna de plano que começa mais perto, à esquerda dele.

Uso: python -I pdf_tabela.py <arquivo.pdf> <saida.json>
Saída: {"planos": [...], "registros": [{"cidade", "bairro", "nome", "planos": [...]}], "referencia": "..."}
"""
import json
import re
import sys
import zlib

MARCA = '✓'
TOLERANCIA = 4.5  # pontos de altura para considerar a mesma linha


def texto(bruto):
    if re.fullmatch(rb'\[?\s*<[0-9A-Fa-f]+>\s*\]?', bruto.strip()):
        return MARCA
    partes = []
    for m in re.finditer(rb'\(((?:\\.|[^\\)])*)\)', bruto):
        s = re.sub(rb'\\([0-7]{1,3})', lambda x: bytes([int(x.group(1), 8)]), m.group(1))
        s = re.sub(rb'\\(.)', lambda x: {b'n': b' ', b'r': b'', b't': b' '}.get(x.group(1), x.group(1)), s)
        partes.append(s)
    return b''.join(partes).decode('cp1252', 'replace')


def itens_da_pagina(fluxo):
    itens = []
    for bt in re.finditer(rb'BT(.*?)ET', fluxo, re.S):
        x = y = None
        padrao = (rb'([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) Tm'
                  rb'|(\[.*?\])\s*TJ|(\((?:\\.|[^\\)])*\))\s*Tj|(<[0-9A-Fa-f]+>)\s*Tj')
        for tok in re.finditer(padrao, bt.group(1), re.S):
            if tok.group(1):
                x, y = float(tok.group(5)), float(tok.group(6))
                continue
            t = texto(tok.group(7) or tok.group(8) or tok.group(9)).strip()
            if t and x is not None:
                itens.append((y, x, t))
    return itens


def linhas_da_pagina(itens):
    linhas = []
    for y, x, t in sorted(itens, key=lambda i: -i[0]):
        if linhas and abs(linhas[-1]['y'] - y) <= TOLERANCIA:
            linhas[-1]['itens'].append((x, t))
        else:
            linhas.append({'y': y, 'itens': [(x, t)]})
    return [sorted(l['itens']) for l in linhas]


def ler(caminho):
    dados = open(caminho, 'rb').read()
    planos, registros, referencia = [], [], ''
    for m in re.finditer(rb'stream\r?\n(.*?)\r?\nendstream', dados, re.S):
        try:
            fluxo = zlib.decompress(m.group(1))
        except Exception:
            continue
        if b'TJ' not in fluxo and b'Tj' not in fluxo:
            continue
        cab = None
        for linha in linhas_da_pagina(itens_da_pagina(fluxo)):
            textos = [(x, t) for x, t in linha if t != MARCA]
            marcas = [x for x, t in linha if t == MARCA]
            nomes = [t for x, t in textos]
            if not referencia and any(t.startswith('Refer') for t in nomes):
                referencia = next(t for t in nomes if t.startswith('Refer'))
            if 'CIDADE' in nomes and 'NOME DO REFERENCIADO' in nomes:
                cab = textos
                planos = planos or [t for x, t in cab[3:]]
                continue
            if not cab or len(textos) < 3 or not marcas:
                continue
            x_bairro, x_nome, colunas = cab[1][0], cab[2][0], cab[3:]
            # Cidade à esquerda do bairro; nome no resto (o bairro começa antes da coluna do nome).
            cidade = ' '.join(t for x, t in textos if x < x_bairro - 30)
            bairro = ' '.join(t for x, t in textos if x_bairro - 30 <= x < x_bairro + (x_nome - x_bairro) / 2)
            nome = ' '.join(t for x, t in textos if x >= x_bairro + (x_nome - x_bairro) / 2 and x < colunas[0][0] - 10)
            tem = []
            for mx in marcas:
                col = max((c for c in colunas if c[0] <= mx + 6), key=lambda c: c[0], default=None)
                if col and col[1] not in tem:
                    tem.append(col[1])
            if cidade and nome:
                registros.append({'cidade': cidade, 'bairro': bairro, 'nome': nome, 'planos': tem})
    return {'planos': planos, 'registros': registros, 'referencia': referencia}


if __name__ == '__main__':
    with open(sys.argv[2], 'w', encoding='utf-8') as f:
        json.dump(ler(sys.argv[1]), f, ensure_ascii=False)
