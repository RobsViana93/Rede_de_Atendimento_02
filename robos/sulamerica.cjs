#!/usr/bin/env node
// SulAmérica: rede cadastrada manualmente no portal, mantida com os dados abertos da ANS.
//
// node robos/sulamerica.cjs --vincular
//   1ª vez: liga cada registro do portal a um hospital da ANS (nome exato ou casamento forte e único)
//   e grava a "base" (foto da ANS de hoje) em robos/dados/sulamerica_base.json. Os demais vão para
//   robos/dados/sulamerica_revisao.csv, com 3 candidatos; preencha "CNES escolhido" (ou "nenhum")
//   e rode de novo para incorporar as escolhas.
//
// A cada versão nova da ANS, robos/ans.cjs chama gerar(): parte da rede atual do portal e
//   - remove registros vinculados cujo hospital saiu da rede da SulAmérica na ANS;
//   - retira dos Planos os rótulos que existiam na base e sumiram da ANS;
//   - inclui hospitais que entraram na rede depois da base (com o nome da ANS).
// Registros sem vínculo nunca são removidos nem alterados.
'use strict';
const fs = require('fs');
const path = require('path');
const { titulo, salvarColeta, nomesDosPlanos, hospitalAns, lerPortal } = require('./comum.cjs');
const RedeData = require('../rede-data.js');

const DADOS = path.join(__dirname, 'dados');
const BASE = path.join(DADOS, 'sulamerica_base.json');
const REVISAO = path.join(DADOS, 'sulamerica_revisao.csv');
const CACHE = path.join(__dirname, 'cache');
const OP = 'sulamerica';
// Rótulos usados no portal, na ordem em que aparecem; "Todos os planos" equivale aos 10 primeiros.
const TODOS = ['Exato Enf', 'Exato Apt', 'Classico Vital Enf', 'Classico 100 Enf', 'Especial Vital Apt', 'Especial 100 Apt',
    'Esp. Mais Vital Apt', 'Especial Mais Apt', 'Executivo Apt', 'Prestige Apt'];
const ORDEM = [...TODOS, 'Direto Nacional Enf', 'Direto Nacional Apt'];
const ehTodos = p => /^Todos os planos|A partir do Exato/i.test(p.trim());

const semAcento = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
// Nome do plano na ANS → rótulos do portal (QC = enfermaria, QP = apartamento).
function rotulos(nome) {
    const n = semAcento(nome), qc = /\bQC/.test(n), qp = /\bQP/.test(n);
    const acom = (enf, apt) => qc ? [enf] : qp ? [apt] : [enf, apt];
    if (/^DIRETO NAC/.test(n)) return acom('Direto Nacional Enf', 'Direto Nacional Apt');
    if (/\bEXATO\b/.test(n)) return acom('Exato Enf', 'Exato Apt');
    if (/\bCLASSICO\b/.test(n)) return /VITAL/.test(n) ? ['Classico Vital Enf'] : /\b100\b/.test(n) ? ['Classico 100 Enf'] : ['Classico Vital Enf', 'Classico 100 Enf'];
    if (/\bESPECIAL\b|\bESP\b/.test(n)) {
        const mais = /\bMAIS\b/.test(n), vital = /VITAL/.test(n);
        if (mais && vital) return ['Esp. Mais Vital Apt'];
        if (mais) return ['Especial Mais Apt'];
        if (vital) return ['Especial Vital Apt'];
        if (/\b100\b/.test(n)) return ['Especial 100 Apt'];
        return ['Especial Vital Apt', 'Especial 100 Apt'];
    }
    if (/\bEXECUTIVO\b/.test(n)) return ['Executivo Apt'];
    if (/\bPRESTIGE\b/.test(n)) return ['Prestige Apt'];
    return [];
}

// Estabelecimentos da ANS por identificador (CNES; sem CNES, nome+cidade+UF), com seus rótulos.
function estabelecimentos(dados, nomes) {
    const m = new Map();
    for (const h of dados) {
        const id = h.cnes || `${h.nome}|${h.cidade}|${h.uf}`;
        m.set(id, { ...h, id, rotulos: new Set(h.planos.flatMap(p => rotulos(nomes.get(p) || ''))) });
    }
    return m;
}

// Comparação de nomes: palavras em comum após expandir abreviações e descartar termos genéricos.
const ABREV = { HOSP: 'HOSPITAL', HOSPIT: 'HOSPITAL', MAT: 'MATERNIDADE', MATERN: 'MATERNIDADE', CLIN: 'CLINICA', CLI: 'CLINICA',
    STA: 'SANTA', STO: 'SANTO', S: 'SAO', N: 'NOSSA', SRA: 'SENHORA', SR: 'SENHOR', MISER: 'MISERICORDIA', M: 'MISERICORDIA',
    INST: 'INSTITUTO', ASSOC: 'ASSOCIACAO', ASS: 'ASSOCIACAO', SOC: 'SOCIEDADE', BENEF: 'BENEFICENTE', BENEFIC: 'BENEFICENTE',
    FUND: 'FUNDACAO', CTO: 'CENTRO', CENT: 'CENTRO', ESP: 'ESPECIALIZADO', PED: 'PEDIATRIA', ORT: 'ORTOPEDIA', CIR: 'CIRURGIA',
    CARD: 'CARDIOLOGIA', OFT: 'OFTALMOLOGIA', HC: 'HOSPITAL CLINICAS', UNID: 'UNIDADE', GER: 'GERAL', DR: 'DOUTOR' };
const GENERICAS = new Set(('LTDA SA S/A ME EPP EIRELI DE DA DO DAS DOS E EM SERVICOS SERVICO MEDICOS MEDICA MEDICO SAUDE HOSPITAL ' +
    'HOSPITALAR CLINICA CLINICAS CASA SOCIEDADE SIMPLES ASSOCIACAO SAO SANTA SANTO NOSSA SENHORA CENTRO UNIDADE').split(' '));
const palavras = s => RedeData.normalizar(s).toUpperCase().split(' ').map(t => ABREV[t] || t).join(' ').split(' ')
    .filter(t => t.length > 1 && !GENERICAS.has(t));
function semelhanca(a, b) {
    const A = new Set(palavras(a)), B = new Set(palavras(b));
    if (!A.size || !B.size) return 0;
    let n = 0;
    A.forEach(t => { if (B.has(t)) n++; });
    return n / Math.min(A.size, B.size);
}
const chave = r => RedeData.chave({ nome: r.nome, cidade: r.cidade, estado: r.estado });
const cidadeUf = (cidade, uf) => uf + '|' + RedeData.normalizar(cidade);

// Os laboratórios das lâminas de rede (origem "sadt") são importados à parte e não entram nesta coleta.
const redeHospitalar = portal => portal.filter(r => r.operadoras.length === 1 && RedeData.origemRegistro(r) !== 'sadt');

function candidatos(registro, porCidade) {
    return (porCidade.get(cidadeUf(registro.cidade, registro.estado)) || [])
        .map(h => ({ h, s: Math.max(...[h.nome, h.fantasia].filter(Boolean).map(n =>
            RedeData.normalizar(n) === RedeData.normalizar(registro.nome) ? 2 : semelhanca(registro.nome, n))) }))
        .sort((a, b) => b.s - a.s);
}

// ---------- CSV de revisão (separador ";", UTF-8 com BOM para o Excel) ----------
const celula = v => /[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
function lerCsv(arquivo) {
    const texto = fs.readFileSync(arquivo, 'utf8').replace(/^﻿/, '');
    const linhas = [];
    let campo = '', linha = [], aspas = false;
    for (let i = 0; i < texto.length; i++) {
        const c = texto[i];
        if (aspas) { if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else campo += c; }
        else if (c === '"') aspas = true;
        else if (c === ';' || c === ',' && !texto.slice(0, texto.indexOf('\n')).includes(';')) { linha.push(campo); campo = ''; }
        else if (c === '\n' || c === '\r') { if (c === '\r' && texto[i + 1] === '\n') i++; linha.push(campo); linhas.push(linha); linha = []; campo = ''; }
        else campo += c;
    }
    if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
    const [cab, ...resto] = linhas;
    return resto.filter(l => l.some(Boolean)).map(l => Object.fromEntries(cab.map((c, i) => [c.trim(), (l[i] || '').trim()])));
}

function gravarRevisao(pendentes, porCidade) {
    const cab = ['Nome no portal', 'Cidade', 'UF', 'Candidato 1', 'Candidato 2', 'Candidato 3', 'CNES escolhido'];
    const linhas = pendentes.map(r => {
        const c = candidatos(r, porCidade).slice(0, 3).map(({ h, s }) => `${h.id} - ${h.nome} (${Math.round(Math.min(s, 1) * 100)}%)`);
        return [r.nome, r.cidade, r.estado, c[0] || '(nenhum hospital da SulAmérica nesta cidade na ANS)', c[1] || '', c[2] || '', ''];
    });
    fs.writeFileSync(REVISAO, '﻿' + [cab, ...linhas].map(l => l.map(celula).join(';')).join('\r\n') + '\r\n');
}

async function vincular() {
    const dados = JSON.parse(fs.readFileSync(path.join(CACHE, 'ans_hospitais.json'), 'utf8'))[OP];
    if (!dados) throw new Error('Cache da ANS sem a SulAmérica; rode robos/ans.cjs --forcar antes.');
    const versao = JSON.parse(fs.readFileSync(path.join(CACHE, 'ans_versao.json'), 'utf8')).baixada;
    const ests = estabelecimentos(dados, nomesDosPlanos(path.join(CACHE, 'ans_caracteristicas_produtos.csv')));
    const porCidade = new Map();
    ests.forEach(h => { const k = cidadeUf(h.cidade, h.uf); (porCidade.get(k) || porCidade.set(k, []).get(k)).push(h); });
    const portal = redeHospitalar(await lerPortal(OP));
    fs.mkdirSync(DADOS, { recursive: true });

    let base;
    if (fs.existsSync(BASE)) {
        base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
        // Incorpora as escolhas feitas na planilha de revisão.
        let novos = 0, nenhum = 0, invalidos = [];
        if (fs.existsSync(REVISAO)) for (const l of lerCsv(REVISAO)) {
            const escolha = (l['CNES escolhido'] || '').trim();
            if (!escolha) continue;
            const k = chave({ nome: l['Nome no portal'], cidade: l.Cidade, estado: l.UF });
            if (/^nenhum$/i.test(escolha)) { base.vinculos[k] = null; nenhum++; }
            else if (base.estabelecimentos[escolha]) { base.vinculos[k] = escolha; novos++; }
            else invalidos.push(`${l['Nome no portal']}: "${escolha}"`);
        }
        console.log(`Revisão incorporada: ${novos} vínculos, ${nenhum} marcados como "nenhum".`);
        if (invalidos.length) console.log(`AVISO: CNES fora da base, ignorados: ${invalidos.join('; ')}`);
    } else {
        // Primeira vez: foto da ANS de hoje e vínculos automáticos (nome exato, ou forte e sem disputa).
        base = { criada: new Date().toISOString().slice(0, 10), versaoAns: versao, vinculos: {}, estabelecimentos: {} };
        ests.forEach(h => { base.estabelecimentos[h.id] = [...h.rotulos].sort(); });
        const propostas = [];
        for (const r of portal) {
            const [m, seg] = candidatos(r, porCidade);
            if (!m) continue;
            if (m.s === 2) base.vinculos[chave(r)] = m.h.id;
            else if (m.s >= 0.99 && m.s - (seg?.s || 0) > 0.2) propostas.push([chave(r), m.h.id]);
        }
        const disputados = new Set(Object.values(base.vinculos));
        const contagem = {};
        propostas.forEach(([, id]) => { contagem[id] = (contagem[id] || 0) + 1; });
        propostas.forEach(([k, id]) => { if (contagem[id] === 1 && !disputados.has(id)) base.vinculos[k] = id; });
    }
    fs.writeFileSync(BASE, JSON.stringify(base, null, 1));
    const pendentes = portal.filter(r => !(chave(r) in base.vinculos));
    gravarRevisao(pendentes, porCidade);
    const vinculados = Object.values(base.vinculos).filter(Boolean).length;
    console.log(`Base: ${BASE}\n  registros no portal: ${portal.length} | vinculados: ${vinculados} | ` +
        `"nenhum": ${Object.values(base.vinculos).filter(v => v === null).length} | para revisar: ${pendentes.length}`);
    console.log(`Revisão: ${REVISAO}`);
}

// Planilha completa da SulAmérica para "Atualizar a rede", a partir do portal e da ANS atual.
async function gerar({ dados, nomes, versao }) {
    if (!fs.existsSync(BASE)) { console.log('SulAmérica: sem base de vínculos; rode node robos/sulamerica.cjs --vincular.'); return; }
    const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
    const atual = estabelecimentos(dados, nomes);
    const portal = redeHospitalar(await lerPortal(OP));
    // Inclusões de rodadas anteriores podem ter vindo com a razão social (antes do CNES) ou com o nome fantasia.
    const atualPorChave = new Map([...atual.values()].flatMap(h => [h.nome, h.fantasia].filter(Boolean)
        .map(nome => [RedeData.chave({ nome, cidade: h.cidade, estado: h.uf }), h])));
    const usados = new Set(), saida = [], rel = { removidos: [], planos: [], verificar: [], novos: [] };

    for (const r of portal) {
        const k = chave(r);
        let id = base.vinculos[k];
        let incluidoPeloRobo = false;
        if (id === undefined) {
            // Registro incluído pelo robô numa rodada anterior: tem o nome exato de um hospital que entrou após a base.
            const h = atualPorChave.get(k);
            if (h && !(h.id in base.estabelecimentos)) { id = h.id; incluidoPeloRobo = true; }
        }
        const linha = { Nome: r.nome, Estado: r.estado, Cidade: r.cidade, Tipo: r.tipo, Operadoras: OP,
            Modalidades: r.modalidades, Planos: r.planos };
        if (!id) { saida.push(linha); continue; }
        usados.add(id);
        const h = atual.get(id);
        if (!h) { rel.removidos.push(`${r.nome} / ${r.cidade} ${r.estado}`); continue; }
        if (RedeData.normalizar(h.nome) !== RedeData.normalizar(r.nome)) linha['Razão Social'] = h.nome.slice(0, 300);
        if (incluidoPeloRobo) {
            linha.Planos = ORDEM.filter(x => h.rotulos.has(x)).join(', ') || r.planos;
        } else {
            const perdidos = (base.estabelecimentos[id] || []).filter(x => !h.rotulos.has(x));
            if (perdidos.length) {
                const lista = r.planos.split(',').map(s => s.trim()).filter(Boolean);
                const expandida = lista.some(ehTodos) ? TODOS : lista;
                const restante = expandida.filter(x => !perdidos.includes(x));
                if (restante.length === expandida.length) { /* rótulos perdidos não estavam cadastrados */ }
                else if (!restante.length) rel.verificar.push(`${r.nome} / ${r.cidade} ${r.estado}: perderia todos os planos (${perdidos.join(', ')})`);
                else {
                    linha.Planos = restante.join(', ');
                    rel.planos.push(`${r.nome} / ${r.cidade} ${r.estado}: sem ${expandida.filter(x => perdidos.includes(x)).join(', ')}`);
                }
            }
        }
        saida.push(linha);
    }
    for (const h of atual.values()) {
        if (usados.has(h.id) || h.id in base.estabelecimentos) continue;
        const nome = h.fantasia || h.nome;
        const k = RedeData.chave({ nome, cidade: h.cidade, estado: h.uf });
        if (saida.some(l => chave({ nome: l.Nome, cidade: l.Cidade, estado: l.Estado }) === k)) continue;
        saida.push({ Nome: nome, Estado: h.uf, Cidade: titulo(h.cidade), ...hospitalAns(h), Operadoras: OP,
            Planos: ORDEM.filter(x => h.rotulos.has(x)).join(', ') || 'Planos SulAmérica', 'Razão Social': h.razao || '' });
        rel.novos.push(`${nome} / ${titulo(h.cidade)} ${h.uf}`);
    }
    const vinculados = Object.values(base.vinculos).filter(Boolean).length;
    salvarColeta({ operadora: OP, prefixo: 'sulamerica_ans', linhas: saida, fonte: 'os dados abertos da ANS', relatorio: [
        `Fonte: ANS (versão ${versao}) sobre a rede atual do portal; base de vínculos de ${base.criada} (ANS ${base.versaoAns})`,
        `Registros no portal: ${portal.length} | vinculados à ANS: ${vinculados} | sem vínculo (mantidos como estão): ${portal.length - vinculados}`,
        `Saíram da rede (removidos): ${rel.removidos.length}`, ...rel.removidos.map(x => '  - ' + x),
        `Planos retirados: ${rel.planos.length}`, ...rel.planos.map(x => '  ~ ' + x),
        `Entraram na rede (incluídos): ${rel.novos.length}`, ...rel.novos.map(x => '  + ' + x),
        ...(rel.verificar.length ? [`VERIFICAR manualmente (mantidos sem alteração): ${rel.verificar.length}`, ...rel.verificar.map(x => '  ! ' + x)] : []),
        'Importe no admin com "Atualizar a rede SulAmérica"; registros sem vínculo seguem iguais.'] });
}

if (require.main === module) {
    if (process.argv.includes('--vincular')) vincular().catch(e => { console.error('ERRO:', e.message); process.exit(1); });
    else console.log('Uso: node robos/sulamerica.cjs --vincular   (a atualização mensal roda dentro de robos/ans.cjs)');
}
module.exports = { gerar, rotulos, redeHospitalar };
