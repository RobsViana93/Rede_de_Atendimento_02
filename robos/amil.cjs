#!/usr/bin/env node
// Coleta o resumo da rede PME do kitcorretoramil.com.br e gera a planilha no formato
// de importação do portal. Uso: node robos/amil.cjs [amil|selecionada] [UF ...]
// (padrão: amil, todas as UFs)
'use strict';
const fs = require('fs');
const path = require('path');
const { gerarXlsx } = require('./xlsx.cjs');
const RedeData = require('../rede-data.js');

const URL_AJAX = 'https://kitcorretoramil.com.br/wp-admin/admin-ajax.php';
const LINHAS = {
    amil: {
        linha: 'Linha Amil', operadora: 'amil', prefixo: 'amil',
        async grupos(estado) {
            const [bronze, prataOuro, platinum] = await Promise.all([
                planos(this.linha, 'bronze', estado), planos(this.linha, ['prata', 'ouro'], estado),
                planos(this.linha, 'platinum', estado)]);
            const nPrata = prataOuro.filter(n => /prata/i.test(n)).length;
            return { bronze, prata: prataOuro.slice(0, nPrata), ouro: prataOuro.slice(nPrata), platinum };
        }
    },
    selecionada: {
        linha: 'Linha Selecionada', operadora: 'amil-selecionada', prefixo: 'amil-selecionada',
        // O site mostra só as 3 primeiras colunas (Nacional: S380, S450, S750); a 4ª (S80) fica oculta.
        async grupos(estado) { return { amil: (await planos(this.linha, 'amil', estado)).slice(0, 3) }; }
    }
};
let cfg = LINHAS.amil;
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
const ACOMODACAO = { '*': 'apenas acomodação QP', '**': 'apenas acomodação QC' };

async function post(action, corpo) {
    for (let tentativa = 1; ; tentativa++) {
        try {
            const r = await fetch(`${URL_AJAX}?action=${action}`, {
                method: 'POST', body: JSON.stringify(corpo),
                headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }
            });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return await r.json();
        } catch (e) {
            if (tentativa >= 3) throw new Error(`${action}: ${e.message}`);
            await new Promise(res => setTimeout(res, 2000 * tentativa));
        }
    }
}

async function planos(linha, produto, estado) {
    const r = await post('kc_get_planos_rede', { produto, regiao: estado, pf: 'false', linhas_de_planos: linha });
    const ordemProduto = { prata: 0, ouro: 1, platinum: 2 };
    const lista = (r.data || []).map(p => p.attributes).sort((a, b) =>
        ((ordemProduto[a.produto] ?? 99) - (ordemProduto[b.produto] ?? 99)) ||
        ((a.order_resumo_rede ?? 999) - (b.order_resumo_rede ?? 999)));
    // Mesma reordenação que o site aplica à tabela Bronze com 4 planos.
    if (produto === 'bronze' && lista.length === 4) {
        const quarto = lista.splice(3, 1)[0], terceiro = lista.splice(2, 1)[0];
        lista.unshift(quarto); lista.unshift(terceiro);
    }
    return lista.map(p => p.plano);
}

const titulo = s => String(s).toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
    .replace(/\b(De|Da|Do|Das|Dos|E)\b/g, w => w.toLowerCase());

function lerCelula(valor) {
    const texto = String(valor || '').trim();
    if (!texto || texto.startsWith('<i')) return null;
    if (texto.startsWith('<svg')) return { codigos: [], marca: '' };
    const partes = texto.split(' - ').map(s => s.trim()).filter(Boolean);
    const marcas = partes.map(p => (p.match(/\*+$/) || [''])[0]);
    const semEspaco = Object.fromEntries(Object.keys(LEGENDA).map(c => [c.replace(/\s/g, ''), c]));
    const codigos = partes.map(p => p.replace(/\*+$/, '').trim()).map(c => semEspaco[c.replace(/\s/g, '')] || c);
    return { codigos, marca: marcas.find(Boolean) || '' };
}

async function coletarEstado(uf) {
    const estado = ESTADOS[uf];
    if (!estado) throw new Error(`UF desconhecida: ${uf}`);
    const grupos = await cfg.grupos(estado);
    const avisos = [], prestadores = new Map();
    for (const [tipoRede, tipo] of [['Hospitais', 'hospital'], ['Laboratórios', 'clinica']]) {
        const dados = await post('ktc_get_providers',
            { 'Tipo de Rede': tipoRede, estado, linha: cfg.linha, pf: 'false', regiao: '' });
        for (const [grupo, nomesPlanos] of Object.entries(grupos)) {
            for (const linha of dados[grupo] || []) {
                const [nome, , regiao, cidade] = linha;
                const celulas = linha.slice(4, -1);
                if (celulas.length > nomesPlanos.length && celulas.slice(nomesPlanos.length).some(c => lerCelula(c)))
                    avisos.push(`${nome} (${grupo}): plano em coluna oculta no site; ignorado`);
                const chave = [tipo, nome.trim(), cidade.trim()].join('|');
                if (!prestadores.has(chave))
                    prestadores.set(chave, { nome: nome.trim(), cidade: titulo(cidade.trim()), regiao, tipo, codigos: new Set(), planos: [] });
                const p = prestadores.get(chave);
                celulas.slice(0, nomesPlanos.length).forEach((c, i) => {
                    const cel = lerCelula(c);
                    if (!cel) return;
                    cel.codigos.forEach(cod => {
                        if (!LEGENDA[cod]) avisos.push(`${nome}: código desconhecido "${cod}"`);
                        p.codigos.add(cod);
                    });
                    const nomePlano = nomesPlanos[i] + (cel.marca ? ` (${ACOMODACAO[cel.marca] || cel.marca})` : '');
                    if (!p.planos.includes(nomePlano)) p.planos.push(nomePlano);
                });
            }
        }
    }
    // O portal identifica registros por nome + cidade + UF: quem é hospital e laboratório vira um só registro.
    const unidos = new Map();
    for (const p of [...prestadores.values()].filter(p => p.planos.length)) {
        const chave = RedeData.chave({ nome: p.nome, cidade: p.cidade, estado: uf });
        const atual = unidos.get(chave);
        if (!atual) { unidos.set(chave, { ...p, laboratorio: p.tipo === 'clinica' }); continue; }
        atual.tipo = 'hospital';
        atual.laboratorio = true;
        p.codigos.forEach(c => atual.codigos.add(c));
        p.planos.forEach(n => { if (!atual.planos.includes(n)) atual.planos.push(n); });
    }
    const ordem = Object.keys(LEGENDA);
    const linhas = [...unidos.values()].map(p => ({
        Nome: p.nome, Estado: uf, Cidade: p.cidade, Tipo: p.tipo, Operadoras: cfg.operadora,
        Modalidades: [...ordem.filter(c => p.codigos.has(c)).map(c => LEGENDA[c]),
            ...(p.laboratorio ? ['Clínica/Laboratório'] : [])].join(', '),
        Planos: p.planos.join(', ')
    }));
    return { linhas, avisos, planos: grupos };
}

async function main() {
    const args = process.argv.slice(2);
    if (LINHAS[String(args[0]).toLowerCase()]) cfg = LINHAS[args.shift().toLowerCase()];
    const ufs = (args.length ? args : Object.keys(ESTADOS)).map(s => s.toUpperCase());
    const saida = path.join(__dirname, 'saida', cfg.operadora);
    fs.mkdirSync(saida, { recursive: true });
    const todas = [], relatorio = [];
    for (const uf of ufs) {
        const { linhas, avisos, planos: p } = await coletarEstado(uf);
        todas.push(...linhas);
        const hosp = linhas.filter(l => l.Tipo === 'hospital').length;
        relatorio.push(`${uf}: ${linhas.length} prestadores (${hosp} hospitais, ${linhas.length - hosp} clínicas/laboratórios)`,
            `  Planos com prestadores: ${Object.values(p).flat().filter(n => linhas.some(l => l.Planos.split(', ').some(x => x.startsWith(n + ' (') || x === n))).join(', ')}`, ...avisos.map(a => '  AVISO: ' + a));
        if (!linhas.length) relatorio.push(`  ALERTA: nenhum prestador retornado para ${uf}; o site pode ter mudado.`);
    }
    todas.sort((a, b) => a.Tipo.localeCompare(b.Tipo) || a.Cidade.localeCompare(b.Cidade) || a.Nome.localeCompare(b.Nome));
    const data = new Date().toISOString().slice(0, 10);
    const prefixo = `${cfg.prefixo}_${ufs.length > 3 ? ufs.length + 'UFs' : ufs.join('-')}_`;
    const base = path.join(saida, prefixo + data);
    const anterior = fs.readdirSync(saida).filter(f => f.startsWith(prefixo) && /^\S+_\d{4}-\d{2}-\d{2}\.json$/.test(f)
        && f < prefixo + data).sort().pop();
    relatorio.unshift(`Total: ${todas.length} prestadores em ${ufs.length} UF(s) — coleta de ${data}`);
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
            relatorio.push(`ALERTA: ${sairam.length} de ${antes.length} prestadores sumiram. Confira o site da Amil antes de importar.`);
    } else relatorio.push('', 'Sem coleta anterior para comparar.');
    const cabecalhos = ['Nome', 'Estado', 'Cidade', 'Tipo', 'Operadoras', 'Modalidades', 'Planos'];
    fs.writeFileSync(base + '.xlsx', gerarXlsx('Hospitais', cabecalhos, todas));
    fs.writeFileSync(base + '.json', JSON.stringify(todas, null, 1));
    fs.writeFileSync(base + '_relatorio.txt', relatorio.join('\n') + '\n');
    console.log(relatorio.join('\n'));
    console.log(`Gerado: ${base}.xlsx`);
}

main().catch(e => { console.error('ERRO:', e.message); process.exit(1); });
