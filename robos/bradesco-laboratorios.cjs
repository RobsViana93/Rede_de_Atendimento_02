#!/usr/bin/env node
// Laboratórios e serviços de diagnóstico (SADT) da Bradesco pelos PDFs "Lista de laboratórios por linha
// de planos" (um por UF, mais as listas das linhas regionais), publicados na página abaixo. Cada PDF é lido
// por robos/pdf_tabela.py (só biblioteca padrão). Hospitais ficam de fora: a rede hospitalar vem da ANS.
// Uso: node robos/bradesco-laboratorios.cjs
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { salvarColeta, criarMunicipio, semAcentos, nomeDePessoa } = require('./comum.cjs');
const RedeData = require('../rede-data.js');

const SITE = 'https://www.bradescoseguros.com.br';
const PAGINA = SITE + '/clientes/produtos/plano-saude/laboratorios-por-linha-de-planos';
const CACHE = path.join(__dirname, 'cache', 'bradesco-laboratorios');
const PYTHON = process.env.PYTHON || 'python';
const CABECALHOS = { 'User-Agent': 'Mozilla/5.0 (rede-de-atendimento)' };
// Colunas dos PDFs → nomes de plano usados no portal (os mesmos do buscador de clínicas).
const PLANOS = {
    'EFETIVO': 'Efetivo IV', 'EFETIVO PLUS ENFERMARIA': 'Efetivo Plus Enfermaria', 'EFETIVO PLUS QUARTO': 'Efetivo Plus Quarto',
    'FLEX': 'Nacional Flex', 'IDEAL': 'Ideal', 'NACIONAL II': 'Nacional II', 'NACIONAL III': 'Nacional III',
    'NACIONAL PLUS': 'Nacional Plus', 'PREMIUM': 'Premium', 'REGIONAL GO I': 'Regional Goiás', 'REGIONAL NOSP': 'Regional NOSP',
    'SÃO PAULO+': 'São Paulo+', 'SAO PAULO+': 'São Paulo+', 'RIO+': 'Rio+'
};
const HOSPITAL = /\b(HOSP\w*|MATERNIDADE|SANTA CASA)\b/;
const LABORATORIO = /\b(LAB\w*|ANALISES|PATOLOG\w*|DIAGNOST\w*|IMAGEM|RADIOLOG\w*|TOMOGRAF\w*|ULTRASSON\w*|RESSONANCIA|CITOLOG\w*)\b/;

// UF de cada PDF pelo nome do arquivo: "CE.pdf", "SADT_BA2.pdf", "PR - SADT.pdf", "Lista de laboratórios - RJ.pdf";
// listas regionais: "REGIONAL GO I", "REGIONAL NOSP" (SP), "RIO+" (RJ), "SAO PAULO+" (SP).
function ufDoArquivo(arquivo) {
    const n = semAcentos(arquivo.replace(/\.pdf$/i, '')).replace(/[+_]/g, m => m === '+' ? ' MAIS ' : ' ');
    if (/^RIO MAIS\b/.test(n.trim())) return 'RJ';
    if (/^SAO PAULO MAIS\b|\bNOSP\b/.test(n.trim())) return 'SP';
    const uf = n.split(/[^A-Z0-9]+/).map(p => p.replace(/\d+$/, '')).find(p => RedeData.UFS.includes(p));
    return uf || null;
}
function linksDosPdfs(html) {
    const vistos = new Map();
    for (const m of html.matchAll(/["']([^"']*\/wcm\/connect\/[^"']*\.pdf[^"']*)["']/gi)) {
        const href = m[1].replace(/&amp;/g, '&');
        const arquivo = decodeURIComponent(href.split('?')[0].split('/').pop().replace(/\+/g, ' '));
        if (!vistos.has(arquivo)) vistos.set(arquivo, { arquivo, url: href.startsWith('http') ? href : SITE + href, uf: ufDoArquivo(arquivo) });
    }
    return [...vistos.values()];
}
// O texto das colunas é centralizado: um bairro longo começa à esquerda e cai na coluna da cidade
// ("AGUA CLARA JARDIM NOVA AGUA CLARA"). A cidade é o maior começo do texto que é município do IBGE na UF.
function separarCidade(uf, texto, existe) {
    const palavras = String(texto).trim().split(/\s+/);
    for (let n = palavras.length; n > 0; n--) {
        const cidade = existe(uf, palavras.slice(0, n).join(' '));
        if (cidade) return cidade;
    }
    return null;
}
// Linhas lidas dos PDFs → registros do portal (agrupa o mesmo nome + cidade + UF de vários PDFs).
function montarLinhas(lidos, municipio, existe = () => null) {
    const ordem = [...new Set(Object.values(PLANOS))];
    const grupos = new Map(), fora = new Set(), pessoas = new Set(), planosNovos = new Set();
    for (const { uf, registros } of lidos) for (const r of registros) {
        const nome = r.nome.replace(/\s+/g, ' ').trim(), cidade = separarCidade(uf, r.cidade, existe) || municipio(uf, r.cidade);
        const id = `${nome} | ${cidade} | ${uf}`;
        if (HOSPITAL.test(semAcentos(nome))) { fora.add(id); continue; }
        if (nomeDePessoa(nome)) { pessoas.add(id); continue; }
        const g = grupos.get(semAcentos(id)) || { nome, cidade, uf, planos: new Set() };
        for (const p of r.planos) {
            const nomePlano = PLANOS[p] || p.toLowerCase().replace(/(^|\s)\S/g, s => s.toUpperCase());
            if (!PLANOS[p]) { planosNovos.add(p); if (!ordem.includes(nomePlano)) ordem.push(nomePlano); }
            g.planos.add(nomePlano);
        }
        grupos.set(semAcentos(id), g);
    }
    const linhas = [...grupos.values()].filter(g => g.planos.size).map(g => ({
        Nome: g.nome, Estado: g.uf, Cidade: g.cidade, Tipo: LABORATORIO.test(semAcentos(g.nome)) ? 'laboratorio' : 'clinica',
        Operadoras: 'bradesco', Modalidades: RedeData.MODALIDADE_SADT, Planos: ordem.filter(p => g.planos.has(p)).join(', '), 'Razão Social': ''
    }));
    return { linhas, fora, pessoas, planosNovos };
}

async function main() {
    const r = await fetch(PAGINA, { headers: CABECALHOS });
    if (!r.ok) throw new Error(`Página da Bradesco respondeu HTTP ${r.status}`);
    const pdfs = linksDosPdfs(await r.text());
    if (!pdfs.length) throw new Error('Nenhum PDF encontrado na página: o site mudou?');
    fs.mkdirSync(CACHE, { recursive: true });
    const lidos = [], semUf = [], resumo = [];
    for (const p of pdfs) {
        if (!p.uf) { semUf.push(p.arquivo); continue; }
        const destino = path.join(CACHE, p.arquivo.replace(/[^\w.-]+/g, '_'));
        const d = await fetch(p.url, { headers: CABECALHOS });
        if (!d.ok) throw new Error(`Download de ${p.arquivo}: HTTP ${d.status}`);
        fs.writeFileSync(destino, Buffer.from(await d.arrayBuffer()));
        const json = destino + '.json';
        const py = spawnSync(PYTHON, ['-I', path.join(__dirname, 'pdf_tabela.py'), destino, json], { stdio: 'inherit' });
        if (py.status !== 0) throw new Error(`Leitura de ${p.arquivo} terminou com código ${py.status}`);
        const t = JSON.parse(fs.readFileSync(json, 'utf8'));
        if (!t.registros.length) throw new Error(`${p.arquivo}: nenhuma linha lida (o formato do PDF mudou?)`);
        lidos.push({ uf: p.uf, registros: t.registros });
        resumo.push(`  ${p.arquivo} (${p.uf}): ${t.registros.length} linhas, ${t.referencia || 'sem referência'}`);
    }
    const { municipio, semIbge, existe } = await criarMunicipio();
    const { linhas, fora, pessoas, planosNovos } = montarLinhas(lidos, municipio, existe);
    const porUF = {};
    linhas.forEach(l => { porUF[l.Estado] = (porUF[l.Estado] || 0) + 1; });
    salvarColeta({
        operadora: 'bradesco', prefixo: 'bradesco_laboratorios', linhas, fonte: 'os PDFs de laboratórios por linha de planos da Bradesco',
        relatorio: [
            `Fonte: ${PAGINA}`, `PDFs lidos: ${lidos.length}`, ...resumo,
            ...(semUf.length ? [`PDFs sem UF reconhecida (não lidos): ${semUf.join(', ')}`] : []),
            `Laboratórios: ${linhas.filter(l => l.Tipo === 'laboratorio').length} | Outros serviços de diagnóstico: ${linhas.filter(l => l.Tipo === 'clinica').length}`,
            'Por UF: ' + Object.entries(porUF).sort((a, b) => b[1] - a[1]).map(([u, n]) => `${u} ${n}`).join(', '),
            ...(planosNovos.size ? [`Colunas de plano novas (mapeie em PLANOS): ${[...planosNovos].join(', ')}`] : []),
            `Cidades sem correspondência no IBGE (mantidas como no PDF): ${semIbge.size}`, ...[...semIbge].sort().map(c => '  ' + c),
            '', `Hospitais deixados de fora (a rede hospitalar vem da ANS): ${fora.size}`, ...[...fora].sort().map(h => '  ' + h),
            '', `Nomes de pessoa (profissional pessoa física) deixados de fora: ${pessoas.size}`, ...[...pessoas].sort().map(h => '  ' + h)
        ]
    });
}

if (require.main === module) main().catch(e => { console.error('ERRO:', e.message); process.exit(1); });
module.exports = { ufDoArquivo, linksDosPdfs, montarLinhas, separarCidade, PLANOS };
