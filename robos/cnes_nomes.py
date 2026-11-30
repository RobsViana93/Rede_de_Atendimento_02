"""Nome fantasia dos estabelecimentos da ANS pela base pública do CNES (DATASUS).

A ANS publica só a razão social (ex.: "SEISA SERVICOS INTEGRADOS DE SAUDE LTDA" é o Hospital Monte Klinikum).
Casa pelo código CNES; sem CNES, por CNPJ + município (só quando há um único estabelecimento).

Uso: python -I cnes_nomes.py <cnes.zip> <ans_hospitais.json> <saida.json>
Saída: {"cnes": {"3055426": "HOSPITAL MONTE KLINIKUM"}, "cnpj": {"<cnpj>-<ibge>": "..."}}
"""
import csv
import io
import json
import sys
import zipfile

caminho_zip, caminho_ans, caminho_saida = sys.argv[1:4]
cnes7 = lambda c: c.strip().zfill(7) if c and c.strip() else ''

with open(caminho_ans, encoding='utf-8') as f:
    ans = json.load(f)
precisa_cnes, precisa_cnpj = set(), set()
for lista in ans.values():
    for h in lista:
        if h.get('cnes'):
            precisa_cnes.add(cnes7(h['cnes']))
        elif h.get('cnpj') and h.get('ibge'):
            precisa_cnpj.add(f"{h['cnpj']}-{h['ibge']}")

por_cnes, por_cnpj = {}, {}
with zipfile.ZipFile(caminho_zip) as z:
    nome = next(n for n in z.namelist() if n.lower().endswith('.csv'))
    bruto = z.read(nome)
try:
    texto = bruto.decode('utf-8')
except UnicodeDecodeError:
    texto = bruto.decode('latin-1')
leitor = csv.reader(io.StringIO(texto), delimiter=';')
idx = {c: i for i, c in enumerate(next(leitor))}
for c in leitor:
    if len(c) < len(idx):
        continue
    fantasia = c[idx['NO_FANTASIA']].strip() or c[idx['NO_RAZAO_SOCIAL']].strip()
    if not fantasia:
        continue
    codigo = cnes7(c[idx['CO_CNES']])
    if codigo in precisa_cnes:
        por_cnes[codigo] = fantasia
    chave = f"{c[idx['NU_CNPJ']].strip()}-{c[idx['CO_IBGE']].strip()}"
    if chave in precisa_cnpj:
        por_cnpj.setdefault(chave, set()).add(fantasia)

with open(caminho_saida, 'w', encoding='utf-8') as out:
    json.dump({'cnes': por_cnes, 'cnpj': {k: next(iter(v)) for k, v in por_cnpj.items() if len(v) == 1}},
              out, ensure_ascii=False)
print(f'CNES: {len(por_cnes)} de {len(precisa_cnes)} por código; '
      f'{sum(len(v) == 1 for v in por_cnpj.values())} de {len(precisa_cnpj)} por CNPJ + município')
