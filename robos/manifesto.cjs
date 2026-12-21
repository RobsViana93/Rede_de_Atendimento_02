#!/usr/bin/env node
// Índice das coletas para o admin (robos/saida/manifest.json) e limpeza das coletas antigas.
// Roda no GitHub Actions depois dos robôs; o branch dados-robos guarda só a última coleta de cada prefixo,
// que também serve de comparação para a coleta seguinte. Uso: node robos/manifesto.cjs [pasta]
'use strict';
const fs = require('fs');
const path = require('path');

// Como cada coleta entra no portal. "atualizar" = Atualizar a rede da operadora; "base" = insumo de outro robô.
const MODOS = {
    'hapvida_ans': { modo: 'base', aviso: 'Já incluída em hapvida_completa; não importe separadamente.' },
    'amil_ans': { modo: 'atualizar', aviso: 'Atualiza só os hospitais da ANS; laboratórios e clínicas ficam preservados.' },
    'amil-selecionada_ans': { modo: 'atualizar', aviso: 'Atualiza só os hospitais da ANS; laboratórios e clínicas ficam preservados.' },
    'amil_laboratorios': { modo: 'atualizar', aviso: 'Atualiza só laboratórios e clínicas; hospitais da ANS ficam preservados.' },
    'amil-selecionada_laboratorios': { modo: 'atualizar', aviso: 'Atualiza só laboratórios e clínicas; hospitais da ANS ficam preservados.' },
    'bradesco_ans': { modo: 'atualizar', aviso: 'Atualiza só os hospitais da ANS; clínicas do buscador e laboratórios dos PDFs ficam preservados.' },
    'bradesco_clinicas': { modo: 'atualizar', aviso: 'Atualiza só as clínicas do buscador; hospitais da ANS e laboratórios dos PDFs ficam preservados.' },
    'bradesco_laboratorios': { modo: 'atualizar', aviso: 'Atualiza só os laboratórios dos PDFs; nomes que já existem como clínica ou hospital não são duplicados.' }
};
const ARQUIVO = /^(.+)_(\d{4}-\d{2}-\d{2})\.json$/;
// Prefixos de robôs aposentados: os arquivos são apagados e saem do índice.
// amil_27UFs, amil-selecionada_RJ...: robos/amil.cjs, trocado por amil_ans (hospitais) e kitcorretor.cjs (laboratórios).
const DESCONTINUADO = /^amil(-selecionada)?_(\d+UFs|[A-Z]{2}(-[A-Z]{2})*)$/;

// Recebe { operadora: [arquivos] } e devolve a última coleta de cada prefixo e os arquivos a apagar.
function planejar(pastas) {
    const coletas = [], apagar = [];
    for (const [operadora, arquivos] of Object.entries(pastas)) {
        const ultimas = new Map();
        for (const nome of arquivos) {
            const m = nome.match(ARQUIVO);
            if (m && (!ultimas.has(m[1]) || ultimas.get(m[1]).data < m[2])) ultimas.set(m[1], { prefixo: m[1], data: m[2] });
        }
        for (const nome of arquivos) {
            const m = nome.match(/^(.+)_(\d{4}-\d{2}-\d{2})(\.json|\.xlsx|_relatorio\.txt)$/);
            if (m && ultimas.has(m[1]) && (ultimas.get(m[1]).data !== m[2] || DESCONTINUADO.test(m[1])))
                apagar.push(operadora + '/' + nome);
        }
        for (const prefixo of ultimas.keys()) if (DESCONTINUADO.test(prefixo)) ultimas.delete(prefixo);
        for (const { prefixo, data } of ultimas.values()) {
            const base = `${operadora}/${prefixo}_${data}`;
            coletas.push({ operadora, prefixo, data, json: base + '.json', planilha: base + '.xlsx',
                relatorio: base + '_relatorio.txt', ...(MODOS[prefixo] || { modo: 'atualizar' }) });
        }
    }
    coletas.sort((a, b) => a.operadora.localeCompare(b.operadora) || a.prefixo.localeCompare(b.prefixo));
    return { coletas, apagar };
}

// Resumo do relatório: total, linha da comparação e alerta de queda.
function resumir(texto) {
    const linhas = texto.split(/\r?\n/);
    const total = Number((linhas[0].match(/Total: (\d+)/) || [])[1] || 0);
    return { total, comparacao: linhas.find(l => /^Comparação com |^Sem coleta anterior/.test(l)) || '',
        alerta: linhas.find(l => l.startsWith('ALERTA:')) || '' };
}

function main() {
    const raiz = path.resolve(process.argv[2] || path.join(__dirname, 'saida'));
    const pastas = Object.fromEntries(fs.readdirSync(raiz, { withFileTypes: true })
        .filter(d => d.isDirectory() && !d.name.startsWith('.'))
        .map(d => [d.name, fs.readdirSync(path.join(raiz, d.name))]));
    const { coletas, apagar } = planejar(pastas);
    apagar.forEach(f => fs.rmSync(path.join(raiz, f)));
    for (const c of coletas) {
        const rel = path.join(raiz, c.relatorio);
        Object.assign(c, fs.existsSync(rel) ? resumir(fs.readFileSync(rel, 'utf8')) : { total: 0, comparacao: '', alerta: '' });
    }
    fs.writeFileSync(path.join(raiz, 'manifest.json'), JSON.stringify({ geradoEm: new Date().toISOString(), coletas }, null, 1));
    const resumo = ['| Operadora | Coleta | Total | Comparação |', '|---|---|---|---|',
        ...coletas.map(c => `| ${c.operadora} | ${c.prefixo} ${c.data} | ${c.total} | ${c.comparacao}${c.alerta ? ' **' + c.alerta + '**' : ''} |`)];
    console.log(resumo.join('\n'));
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '## Coletas\n\n' + resumo.join('\n') + '\n');
    console.log(`Removidas ${apagar.length} coletas antigas.`);
}

if (require.main === module) main();
module.exports = { planejar, resumir };
