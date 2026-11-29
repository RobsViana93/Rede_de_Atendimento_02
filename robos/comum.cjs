// Partes comuns aos robôs: grafia de cidades e gravação da coleta (planilha, JSON e relatório).
'use strict';
const fs = require('fs');
const path = require('path');
const { gerarXlsx } = require('./xlsx.cjs');

const CABECALHOS = ['Nome', 'Estado', 'Cidade', 'Tipo', 'Operadoras', 'Modalidades', 'Planos'];

const titulo = s => String(s).toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
    .replace(/\b(De|Da|Do|Das|Dos|E)\b/g, w => w.toLowerCase());

// Grava em robos/saida/<operadora>/<prefixo>_<data>.* e compara com a coleta anterior de mesmo prefixo.
function salvarColeta({ operadora, prefixo, linhas, relatorio, fonte }) {
    const saida = path.join(__dirname, 'saida', operadora);
    fs.mkdirSync(saida, { recursive: true });
    const todas = [...linhas].sort((a, b) =>
        a.Tipo.localeCompare(b.Tipo) || a.Cidade.localeCompare(b.Cidade) || a.Nome.localeCompare(b.Nome));
    const data = new Date().toISOString().slice(0, 10);
    const base = path.join(saida, `${prefixo}_${data}`);
    const anterior = fs.readdirSync(saida).filter(f => f.startsWith(prefixo + '_') &&
        /_\d{4}-\d{2}-\d{2}\.json$/.test(f) && f < `${prefixo}_${data}`).sort().pop();
    relatorio = [`Total: ${todas.length} prestadores — coleta de ${data}`, ...relatorio];
    if (anterior) {
        const antes = JSON.parse(fs.readFileSync(path.join(saida, anterior), 'utf8'));
        const chave = l => [l.Nome, l.Cidade, l.Estado].join(' | ');
        const mapa = new Map(antes.map(l => [chave(l), l]));
        const atuais = new Set(todas.map(chave));
        const entraram = todas.filter(l => !mapa.has(chave(l)));
        const sairam = antes.filter(l => !atuais.has(chave(l)));
        const mudaram = todas.filter(l => mapa.has(chave(l)) &&
            ['Tipo', 'Modalidades', 'Planos'].some(c => mapa.get(chave(l))[c] !== l[c]));
        relatorio.push('', `Comparação com ${anterior}: ${entraram.length} entraram, ${sairam.length} saíram, ${mudaram.length} mudaram`,
            ...entraram.map(l => '  + ' + chave(l)), ...sairam.map(l => '  - ' + chave(l)), ...mudaram.map(l => '  ~ ' + chave(l)));
        if (antes.length && sairam.length / antes.length > 0.2)
            relatorio.push(`ALERTA: ${sairam.length} de ${antes.length} prestadores sumiram. Confira ${fonte} antes de importar.`);
    } else relatorio.push('', 'Sem coleta anterior para comparar.');
    fs.writeFileSync(base + '.xlsx', gerarXlsx('Hospitais', CABECALHOS, todas));
    fs.writeFileSync(base + '.json', JSON.stringify(todas, null, 1));
    fs.writeFileSync(base + '_relatorio.txt', relatorio.join('\n') + '\n');
    console.log(relatorio.join('\n'));
    console.log(`Gerado: ${base}.xlsx`);
}

module.exports = { titulo, salvarColeta };
