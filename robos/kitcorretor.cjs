#!/usr/bin/env node
// Resumo da rede PME em kitcorretoramil.com.br, que informa os planos de cada prestador:
// - Amil e Amil Selecionada: só a lista de laboratórios e clínicas (os hospitais vêm da ANS, robos/ans.cjs);
// - Amil Black: hospitais e laboratórios.
// Uso: node robos/kitcorretor.cjs [amil|amil-selecionada|amil-black ...] (padrão: as três)
'use strict';
const { salvarColeta, criarMunicipio, semAcentos, nomeDePessoa } = require('./comum.cjs');
const RedeData = require('../rede-data.js');

const URL_AJAX = 'https://kitcorretoramil.com.br/wp-admin/admin-ajax.php';
// grupos: tabela do site → rótulo do plano no portal. Texto: as variantes viram um plano só, com observação
// ("Prata (exceto Prata II)"), para o filtro reunir hospitais da ANS e laboratórios. null: cada coluna é um plano.
const LINHAS = {
    'amil': { linha: 'Linha Amil', prefixo: 'amil_laboratorios', grupos: { bronze: 'Bronze', prata: 'Prata', ouro: 'Ouro', platinum: null } },
    // O S80 não entra: não é vendido com hospitais nesta página e o portal só tem S380, S450 e S750.
    'amil-selecionada': { linha: 'Linha Selecionada', prefixo: 'amil-selecionada_laboratorios', grupos: { amil: null }, ignorar: ['Amil S80'] },
    // O S1500 aparece em só 2 prontos atendimentos no país (12/2026): a rede dele ainda não está no site.
    'amil-black': { linha: 'Linha Amil Black', prefixo: 'amil-black_rede', grupos: { one_black: null }, hospitais: true, ignorar: ['S1500'] }
};
const ESTADOS = {
    AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal',
    ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul',
    MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí',
    RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima',
    SC: 'Santa Catarina', SE: 'Sergipe', SP: 'SP e Interior', TO: 'Tocantins'
};
const LEGENDA = {
    'H': 'Hospital Eletivo', 'H CARD': 'Hospital Cardiológico', 'HD': 'Hospital Dia',
    'H ORT': 'Hospital de Cirurgia Ortopédica', 'M': 'Maternidade', 'HP': 'Hospital Pediátrico',
    'PA': 'Pronto Atendimento', 'PS': 'Pronto Socorro', 'PS CARD': 'Pronto Socorro Cardiológico',
    'PS OBST': 'Pronto Socorro Obstétrico', 'PSI': 'Pronto Socorro Infantil', 'PSO': 'Pronto Socorro Ortopédico'
};
const CODIGOS = Object.fromEntries(Object.keys(LEGENDA).map(c => [c.replace(/\s/g, ''), c]));
const ACOMODACAO = { '*': 'apenas acomodação QP', '**': 'apenas acomodação QC' };
// Marca de origem: não pode ser uma modalidade da ANS (ver origemRegistro em rede-data.js).
const MODALIDADE = 'Clínica/Laboratório';
const HOSPITAL = /\b(HOSP\w*|MATERNIDADE|SANTA CASA)\b/;
const LABORATORIO = /\bLAB|LAB\b|ANALISES|PATOLOG|DIAGNOS|IMAGE[MN]|RADIOLOG|TOMOGRAF|ULTRAS+ON|RESSONANCIA|CITOLOG|MEDICINA NUCLEAR/;

async function post(action, corpo) {
    for (let tentativa = 1; ; tentativa++) {
        try {
            const r = await fetch(`${URL_AJAX}?action=${action}`, {
                method: 'POST', body: JSON.stringify(corpo), headers: { 'Content-Type': 'application/json' }
            });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return await r.json();
        } catch (e) {
            if (tentativa >= 3) throw new Error(`${action}: ${e.message}`);
            await new Promise(res => setTimeout(res, 2000 * tentativa));
        }
    }
}

// Planos de um grupo na ordem das colunas da tabela (a mesma ordenação que o site aplica).
async function planosDoGrupo(linha, produto, estado) {
    const r = await post('kc_get_planos_rede', { produto, regiao: estado, pf: 'false', linhas_de_planos: linha });
    return (r.data || []).map(p => p.attributes)
        .sort((a, b) => (a.order_resumo_rede ?? 999) - (b.order_resumo_rede ?? 999)).map(p => p.plano);
}

// Célula → null (não atende) ou { codigos, marca }. Laboratórios trazem só um ícone de "sim" (svg).
function lerCelula(valor) {
    const texto = String(valor || '').trim();
    if (!texto || texto.startsWith('<i')) return null;
    if (texto.startsWith('<svg')) return { codigos: [], marca: '' };
    const partes = texto.split(' - ').map(s => s.trim()).filter(Boolean);
    return {
        codigos: partes.map(p => p.replace(/\*+$/, '').trim()).map(c => CODIGOS[c.replace(/\s/g, '')] || c),
        marca: partes.map(p => (p.match(/\*+$/) || [''])[0]).find(Boolean) || ''
    };
}

// Junta as variantes de um grupo num plano só: todas → "Ouro"; sem a II → "Ouro (exceto Ouro II)"; só ela → "Ouro (apenas Ouro II)".
function rotuloDoGrupo(rotulo, atendidas, oferecidas) {
    if (atendidas.length === oferecidas.length) return rotulo;
    return atendidas.includes(rotulo) ? `${rotulo} (exceto ${oferecidas.filter(p => !atendidas.includes(p)).join(' e ')})`
        : `${rotulo} (apenas ${atendidas.join(' e ')})`;
}

// Dados crus de uma UF → linhas da planilha. dados: { planos: { grupo: [nomes] }, hospitais, laboratorios }.
// existe(uf, cidade): nome no IBGE ou null; sem município válido ("REGIÃO METROPOLITANA") a linha fica de fora.
function montarLinhas(operadora, uf, dados, existe) {
    const cfg = LINHAS[operadora];
    const avisos = [], fora = new Set(), pessoas = new Set(), semCidade = new Set(), prestadores = new Map();
    const listas = { hospitais: dados.hospitais || {}, laboratorios: dados.laboratorios || {} };
    const id = linha => RedeData.chave({ nome: linha[0], cidade: existe(uf, linha[3]) || linha[3], estado: uf });
    const hospitais = new Set(Object.keys(cfg.grupos).flatMap(g => (listas.hospitais[g] || []).map(id)));
    for (const [grupo, rotulo] of Object.entries(cfg.grupos)) {
        const nomes = dados.planos[grupo] || [];
        const celulasDe = linha => linha.slice(4, -1).map(lerCelula);
        // Colunas sem nenhum prestador na UF (o site as esconde) não contam como variante oferecida.
        const todas = Object.values(listas).flatMap(l => (l[grupo] || []).map(celulasDe));
        const oferecidas = nomes.filter((_, i) => todas.some(c => c[i]));
        for (const lista of cfg.hospitais ? ['hospitais', 'laboratorios'] : ['laboratorios']) {
            for (const linha of listas[lista][grupo] || []) {
                const nome = linha[0].replace(/\s+/g, ' ').trim(), cidade = existe(uf, linha[3]), chave = id(linha);
                const celulas = celulasDe(linha), rotuloId = `${nome} | ${cidade || linha[3]} | ${uf}`;
                if (celulas.slice(nomes.length).some(Boolean)) throw new Error(`${uf}, ${grupo}: coluna sem plano correspondente (${nome}); o site mudou?`);
                if (!cfg.hospitais && (hospitais.has(chave) || HOSPITAL.test(semAcentos(nome)))) { fora.add(rotuloId); continue; }
                if (!cidade) { semCidade.add(rotuloId); continue; }
                if (!hospitais.has(chave) && nomeDePessoa(nome)) { pessoas.add(rotuloId); continue; }
                const p = prestadores.get(chave) || { nome, cidade, hospital: false, laboratorio: false, codigos: new Set(), planos: new Map() };
                const atendidas = [];
                celulas.forEach((cel, i) => {
                    if (!cel || (cfg.ignorar || []).includes(nomes[i])) return;
                    for (const c of cel.codigos) {
                        if (!LEGENDA[c]) avisos.push(`${rotuloId}: código desconhecido "${c}"`);
                        p.codigos.add(c);
                    }
                    atendidas.push(nomes[i]);
                    // Sem observação prevalece (atende nas duas acomodações em alguma das listas).
                    if (!rotulo && p.planos.get(nomes[i]) !== nomes[i])
                        p.planos.set(nomes[i], nomes[i] + (cel.marca ? ` (${ACOMODACAO[cel.marca] || cel.marca})` : ''));
                });
                if (!atendidas.length) continue;
                if (rotulo) p.planos.set(rotulo, rotuloDoGrupo(rotulo, atendidas, oferecidas));
                p[lista === 'hospitais' ? 'hospital' : 'laboratorio'] = true;
                prestadores.set(chave, p);
            }
        }
    }
    const ordem = Object.entries(cfg.grupos).flatMap(([g, rotulo]) => rotulo || dados.planos[g] || []);
    const linhas = [...prestadores.values()].map(p => ({
        Nome: p.nome, Estado: uf, Cidade: p.cidade,
        Tipo: p.hospital ? 'hospital' : LABORATORIO.test(semAcentos(p.nome)) ? 'laboratorio' : 'clinica',
        Operadoras: operadora,
        Modalidades: [...Object.keys(LEGENDA).filter(c => p.codigos.has(c)).map(c => LEGENDA[c]), ...(p.laboratorio ? [MODALIDADE] : [])].join(', '),
        Planos: ordem.filter(n => p.planos.has(n)).map(n => p.planos.get(n)).join(', '), 'Razão Social': ''
    }));
    return { linhas, avisos, fora, pessoas, semCidade };
}

async function lerUf(cfg, uf) {
    const estado = ESTADOS[uf], planos = {};
    const rede = tipo => post('ktc_get_providers', { 'Tipo de Rede': tipo, estado, linha: cfg.linha, pf: 'false', regiao: '' });
    const lerPlanos = async () => { for (const g of Object.keys(cfg.grupos)) planos[g] = await planosDoGrupo(cfg.linha, g, estado); };
    const [hospitais, laboratorios] = await Promise.all([rede('Hospitais'), rede('Laboratórios'), lerPlanos()]);
    return { planos, hospitais, laboratorios };
}

async function coletar(operadora) {
    const cfg = LINHAS[operadora], { existe } = await criarMunicipio();
    const ufs = Object.keys(ESTADOS), fila = [...ufs], porUf = {};
    // Três UFs por vez: rápido sem sobrecarregar o site.
    await Promise.all([1, 2, 3].map(async () => {
        for (let uf; (uf = fila.shift());) porUf[uf] = montarLinhas(operadora, uf, await lerUf(cfg, uf), existe);
    }));
    const linhas = ufs.flatMap(uf => porUf[uf].linhas);
    const vazias = ufs.filter(uf => !porUf[uf].linhas.length);
    // UF vazia não é erro (há redes pequenas), mas muitas vazias indicam que o site mudou.
    if (vazias.length > 5) throw new Error(`${operadora}: ${vazias.length} UFs sem nenhum prestador (${vazias.join(', ')}); o site mudou?`);
    const juntar = campo => ufs.flatMap(uf => [...porUf[uf][campo]]).sort();
    const contar = f => Object.entries(linhas.flatMap(f).reduce((m, x) => ({ ...m, [x]: (m[x] || 0) + 1 }), {}))
        .sort((a, b) => b[1] - a[1]).map(([n, q]) => `${n} ${q}`).join(', ');
    const fora = juntar('fora'), pessoas = juntar('pessoas'), semCidade = juntar('semCidade');
    salvarColeta({
        operadora, prefixo: cfg.prefixo, linhas, fonte: 'o resumo da rede PME em kitcorretoramil.com.br',
        relatorio: [
            `Fonte: kitcorretoramil.com.br, Resumo da Rede PME, ${cfg.linha}`,
            `Por tipo: ${contar(l => [l.Tipo])}`, `Por UF: ${contar(l => [l.Estado])}`,
            `Por plano: ${contar(l => l.Planos.split(', ').map(p => p.replace(/ \(.*/, '')))}`,
            ...(vazias.length ? [`AVISO: UFs sem prestador: ${vazias.join(', ')}`] : []),
            ...juntar('avisos').map(a => 'AVISO: ' + a),
            `Sem município válido na UF, deixados de fora: ${semCidade.length}`, ...semCidade.map(c => '  ' + c),
            ...(cfg.hospitais ? [] : ['', `Hospitais deixados de fora (a rede hospitalar vem da ANS): ${fora.length}`, ...fora.map(h => '  ' + h)]),
            '', `Nomes de pessoa (profissional pessoa física) deixados de fora: ${pessoas.length}`, ...pessoas.map(h => '  ' + h)
        ]
    });
}

async function main() {
    const pedidas = process.argv.slice(2);
    const desconhecida = pedidas.find(o => !LINHAS[o]);
    if (desconhecida) throw new Error(`Operadora desconhecida: ${desconhecida}`);
    for (const op of pedidas.length ? pedidas : Object.keys(LINHAS)) await coletar(op);
}

if (require.main === module) main().catch(e => { console.error('ERRO:', e.message); process.exit(1); });
module.exports = { lerCelula, montarLinhas, LINHAS, MODALIDADE };
