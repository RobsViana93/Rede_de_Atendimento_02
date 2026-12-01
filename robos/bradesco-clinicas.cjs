// Rede de clínicas e laboratórios da Bradesco a partir do "buscador" (.xlsb) baixado do site da operadora
// (bradescoseguros.com.br › rede de clínicas e consultórios), que bloqueia robôs.
// Uso: node robos/bradesco-clinicas.cjs <arquivo.xlsb>
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { titulo, salvarColeta, listaMunicipios } = require('./comum.cjs');

const PYTHON = process.env.PYTHON || 'python';
const ABA = '27 ufs';
const PLANOS = {
    'REGIONAL GO': 'Regional Goiás', 'SAUDE I+': 'Bradesco Saúde 1+', 'REGIONAL NOSP': 'Regional NOSP',
    'EFETIVO IV': 'Efetivo IV', 'EFETIVO PLUS ENF': 'Efetivo Plus Enfermaria', 'EFETIVO PLUS QUARTO': 'Efetivo Plus Quarto',
    'NACIONAL FLEX': 'Nacional Flex', 'IDEAL I': 'Ideal', 'NACIONAL': 'Nacional', 'NACIONAL II': 'Nacional II',
    'NACIONAL III': 'Nacional III', 'NACIONAL PLUS': 'Nacional Plus', 'PREMIUM': 'Premium'
};
const sem = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
// Palavras de estabelecimento: com elas o nome não é de uma pessoa, mesmo começando por um prenome.
const INSTITUICAO = /\b(CL|CLI|CLIN\w*|CTO|CENTRO|INST\w*|LAB\w*|LTDA|S\/?S|ME|EPP|EIRELI|SERVICOS?|ASSOC\w*|GRUPO|NUCLEO|ESPACO|CASA|SOCIEDADE|POLICLIN\w*|UNIDADE|FUNDACAO|DIAGNOST\w*|IMAGEM|SAUDE|MEDICOS|ESPECIALIDADES|INTEGRAD\w*|COOP\w*|COMPLEXO|ODONTO\w*)\b/;
const HOSPITAL = /\b(HOSP\w*|MATERNIDADE|SANTA CASA)\b/;
const LABORATORIO = /\b(LAB\w*|ANALISES|PATOLOG\w*|DIAGNOST\w*|IMAGEM|RADIOLOG\w*|TOMOGRAF\w*|ULTRASSON\w*|RESSONANCIA)\b/;
const ESPECIALIDADES_LAB = new Set(['Análises clínicas', 'Patologia', 'Radiologia e Diagnóstico por Imagem',
    'Tomografia computadorizada', 'Ressonância magnética', 'Ultrassonografia', 'Medicina nuclear']);

const arquivo = process.argv[2];
if (!arquivo || !fs.existsSync(arquivo)) { console.error('Uso: node robos/bradesco-clinicas.cjs <arquivo.xlsb>'); process.exit(1); }
const tmp = path.join(os.tmpdir(), `bradesco-clinicas-${process.pid}.json`);
const py = spawnSync(PYTHON, ['-I', path.join(__dirname, 'xlsb_ler.py'), arquivo, ABA, tmp], { stdio: 'inherit' });
if (py.status !== 0) { console.error('Falha ao ler o .xlsb (requer: pip install pyxlsb)'); process.exit(1); }
const [cab, ...dados] = JSON.parse(fs.readFileSync(tmp, 'utf8'));
fs.unlinkSync(tmp);

const col = nome => { const i = cab.indexOf(nome); if (i < 0) throw new Error(`Coluna ausente: ${nome}`); return i; };
const [cUF, cCid, cNome, cEsp, cCod] = ['UF', 'CIDADE', 'NOME-REF', 'ESPECIALIDADE', 'CODIGO'].map(col);
const colPlanos = Object.keys(PLANOS).map(p => [col(p), PLANOS[p]]);
const desconhecidas = cab.slice(cCod + 1).filter(h => h && !PLANOS[h]);
if (desconhecidas.length) throw new Error(`Colunas de plano novas (mapeie em PLANOS): ${desconhecidas.join(', ')}`);

// Códigos com 7+ dígitos são profissionais (pessoa física) na base da Bradesco; os prenomes deles
// servem para reconhecer consultórios de pessoa física cadastrados com código de clínica.
const codigo = l => String(l[cCod]).replace(/\.0$/, '');
const pf = dados.filter(l => codigo(l).length >= 7);
const prenomes = new Map();
for (const l of new Map(pf.map(l => [codigo(l), l])).values()) {
    const p = sem(l[cNome]).split(/\s+/)[0]; prenomes.set(p, (prenomes.get(p) || 0) + 1);
}
const pessoa = nome => {
    const n = sem(nome).replace(/[.]/g, ' ');
    if (INSTITUICAO.test(n)) return false;
    const [primeiro] = n.split(/\s+/);
    return /^(DR|DRA|PROF|PROFA)$/.test(primeiro) || (prenomes.get(primeiro) || 0) >= 2;
};

(async () => {
// Cidade com a grafia do IBGE (o arquivo vem sem acentos: "SAO PAULO" → "São Paulo").
const ibge = new Map((await listaMunicipios()).map(m => [m.uf + '|' + sem(m.nome).replace(/[-']/g, ' ').replace(/\s+/g, ' '), m.nome]));
const semIbge = new Set();
const ALIAS = { 'RN|ACU': 'Assú', 'PA|SANTA ISABEL DO PARA': 'Santa Izabel do Pará', 'RS|SANTANA DO LIVRAMENTO': "Sant'Ana do Livramento" };
const municipio = (uf, cidade) => {
    if (uf === 'DF') return 'Brasília'; // o arquivo traz regiões administrativas (Gama, Lago Sul...)
    const n = ALIAS[uf + '|' + sem(cidade).trim()] || ibge.get(uf + '|' + sem(cidade).replace(/[-']/g, ' ').replace(/\s+/g, ' ').trim());
    if (!n) semIbge.add(`${cidade} | ${uf}`);
    return n || titulo(cidade.trim());
};
const grupos = new Map();
const fora = { profissional: new Set(), consultorio: new Set(), hospital: new Set() };
for (const l of dados) {
    const nome = l[cNome].replace(/\s+/g, ' ').trim();
    const estado = l[cUF].toUpperCase(), cidade = municipio(estado, l[cCid]);
    const id = `${nome} | ${cidade} | ${estado}`;
    if (codigo(l).length >= 7) { fora.profissional.add(id); continue; }
    if (HOSPITAL.test(sem(nome))) { fora.hospital.add(id); continue; }
    if (pessoa(nome)) { fora.consultorio.add(id); continue; }
    const chave = sem(id);
    const g = grupos.get(chave) || { nome, estado, cidade, esp: new Set(), planos: new Set() };
    g.esp.add(l[cEsp]);
    for (const [i, p] of colPlanos) if (l[i]) g.planos.add(p);
    grupos.set(chave, g);
}

const ordemPlanos = Object.values(PLANOS);
const linhas = [...grupos.values()].map(g => {
    const esp = [...g.esp].filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt'));
    const lab = LABORATORIO.test(sem(g.nome)) || esp.some(e => ESPECIALIDADES_LAB.has(e));
    return {
        Nome: g.nome, Estado: g.estado, Cidade: g.cidade, Tipo: lab ? 'laboratorio' : 'clinica', Operadoras: 'bradesco',
        Modalidades: esp.join(', '), Planos: ordemPlanos.filter(p => g.planos.has(p)).join(', ') || 'Bradesco Saúde', 'Razão Social': ''
    };
});

const porUF = {};
linhas.forEach(l => { porUF[l.Estado] = (porUF[l.Estado] || 0) + 1; });
const conta = t => linhas.filter(l => l.Tipo === t).length;
salvarColeta({
    operadora: 'bradesco', prefixo: 'bradesco_clinicas', linhas, fonte: path.basename(arquivo),
    relatorio: [
        `Fonte: ${path.basename(arquivo)}, aba "${ABA}" (${dados.length} linhas prestador × especialidade)`,
        `Clínicas: ${conta('clinica')} | Laboratórios: ${conta('laboratorio')}`,
        `Fora: ${fora.profissional.size} profissionais (código de 7+ dígitos), ${fora.consultorio.size} consultórios com nome de pessoa, ` +
        `${fora.hospital.size} hospitais (a rede hospitalar vem da ANS)`,
        'Por UF: ' + Object.entries(porUF).sort((a, b) => b[1] - a[1]).map(([u, n]) => `${u} ${n}`).join(', '),
        `Cidades sem correspondência no IBGE (mantidas como no arquivo): ${semIbge.size}`, ...[...semIbge].sort().map(c => '  ' + c),
        '', 'Hospitais deixados de fora:', ...[...fora.hospital].sort().map(h => '  ' + h),
        '', 'Consultórios com nome de pessoa deixados de fora:', ...[...fora.consultorio].sort().map(h => '  ' + h)
    ]
});
})().catch(e => { console.error(e.message); process.exit(1); });
