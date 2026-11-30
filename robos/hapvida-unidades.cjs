#!/usr/bin/env node
// Rede própria do grupo Hapvida (Hapvida, NotreDame, Clinipam, Hapvida Minas e Porto Alegre) pela API pública
// da página de unidades (www2.hapvida.com.br/unidades). A ANS só publica hospitais; este robô traz as clínicas,
// os laboratórios e os prontos atendimentos e junta tudo à última coleta da ANS (hapvida_ans_*.json), porque
// "Atualizar a rede" no admin substitui a rede inteira da operadora nas UFs da planilha.
// Uso: node robos/hapvida-unidades.cjs
'use strict';
const fs = require('fs');
const path = require('path');
const { salvarColeta } = require('./comum.cjs');
const RedeData = require('../rede-data.js');

const URL_UNIDADES = 'https://www2.hapvida.com.br/o/c/unidades?pageSize=500&page=';
const URL_MUNICIPIOS = 'https://servicodados.ibge.gov.br/api/v1/localidades/municipios';
const CACHE_MUNICIPIOS = path.join(__dirname, 'cache', 'ibge_municipios.json');
const SAIDA = path.join(__dirname, 'saida', 'hapvida');
const PLANOS = 'Rede própria Hapvida';
const UFS = RedeData.UFS;
const N = s => RedeData.normalizar(s);
// Palavras separadas por espaço ("Cruzes/SP" → "cruzes sp"), com espaço nas pontas para casar palavras inteiras.
const palavras = s => ' ' + N(String(s || '').replace(/[^\p{L}\p{N}]+/gu, ' ')) + ' ';

// Categoria no site → modalidade no portal. "Central de Atendimento Presencial" é balcão de atendimento: fica de fora.
const MODALIDADES = {
    'Hospitais': 'Assistência Hospitalar', 'Hospitais e Maternidades': 'Maternidade', 'Atendimento 24h': 'Atendimento 24h',
    'Pronto Atendimento': 'Pronto Atendimento', 'Centros Clínicos': 'Consultas Médicas', 'Imagem e Diagnóstico': 'Exames e Diagnóstico por Imagem',
    'Terapias Integradas': 'Terapias', 'Qualivida': 'Qualivida (Medicina Preventiva)', 'Centro de Oncologia': 'Oncologia',
    'Espaço NotreLife 50+': 'NotreLife 50+'
};
const EXCLUIDAS = ['Central de Atendimento Presencial'];
const PADRAO = { clinica: 'Consultas Médicas', laboratorio: 'Exames e Diagnóstico por Imagem' }; // unidade sem categoria no site
// Unidades administrativas (biometria, autorização de guias, atendimento ao cliente) não atendem pacientes.
const ADMINISTRATIVAS = / unidade de (biometria|autorizacao)| central de (atendimento|relacionamento)| loja /;

// Unidades de diagnóstico, ambulatório e pronto atendimento anexas a hospitais vêm na categoria "Hospitais":
// o nome decide antes da categoria.
function tipoDaUnidade(categorias, nome) {
    const n = palavras(nome);
    if (/ (laboratorio|notrelabs?|diagnostico|imagem|coleta|radioterapia) /.test(n)) return 'laboratorio';
    if (/ (ambulatorio|pronto atendimento|clinica|centro clinico|consultorio|qualivida) /.test(n)) return 'clinica';
    if (/ (hospital|maternidade) /.test(n) || categorias.includes('Hospitais') || categorias.includes('Hospitais e Maternidades'))
        return 'hospital';
    if (categorias.includes('Imagem e Diagnóstico')) return 'laboratorio';
    return 'clinica';
}

async function municipios() {
    if (!fs.existsSync(CACHE_MUNICIPIOS) || Date.now() - fs.statSync(CACHE_MUNICIPIOS).mtimeMs > 30 * 24 * 3600e3) {
        const r = await fetch(URL_MUNICIPIOS);
        if (!r.ok) throw new Error(`IBGE respondeu HTTP ${r.status}`);
        const lista = (await r.json()).map(m => ({ nome: m.nome, uf: m.microrregiao?.mesorregiao?.UF?.sigla ||
            m['regiao-imediata']?.['regiao-intermediaria']?.UF?.sigla }));
        fs.mkdirSync(path.dirname(CACHE_MUNICIPIOS), { recursive: true });
        fs.writeFileSync(CACHE_MUNICIPIOS, JSON.stringify(lista));
    }
    const porUf = {};
    for (const m of JSON.parse(fs.readFileSync(CACHE_MUNICIPIOS, 'utf8')))
        (porUf[m.uf] ||= []).push({ nome: m.nome, n: palavras(m.nome) });
    return porUf;
}

// Município da lista citado mais perto do fim do endereço (nome de rua pode citar outra cidade).
function ultimoMunicipio(alvo, lista) {
    let melhor = null;
    for (const m of lista) {
        const pos = alvo.lastIndexOf(m.n);
        if (pos < 0) continue;
        const fim = pos + m.n.length;
        if (!melhor || fim > melhor.fim || (fim === melhor.fim && m.n.length > melhor.m.n.length)) melhor = { m, fim, empate: false };
        else if (fim === melhor.fim && m.n.length === melhor.m.n.length) melhor.empate = true;
    }
    return melhor;
}

// Cidade e UF a partir do endereço em texto livre ("..., Osasco (SP)", "... Belo Horizonte – MG", "Londrina PR").
// UF: a última sigla válida; cidade: o município dessa UF citado mais perto do fim (nome de rua pode citar outra cidade).
function localizar(endereco, regioes, porUf) {
    const texto = String(endereco || '');
    const siglas = [...texto.matchAll(/(?:^|[^A-Za-z])([A-Z]{2})(?![A-Za-z])/g)].filter(m => UFS.includes(m[1]));
    const ufs = siglas.length ? [siglas[siglas.length - 1][1]] : [];
    for (const r of regioes) if (!ufs.includes(r.uf)) ufs.push(r.uf); // "CE - Fortaleza" quando o endereço não traz a UF
    const alvo = palavras(texto);
    for (const uf of ufs) {
        const melhor = ultimoMunicipio(alvo, porUf[uf] || []);
        if (melhor) return { cidade: melhor.m.nome, uf };
        // Região do site que é o próprio município ("CE - Fortaleza"), quando o endereço não cita a cidade.
        const r = (porUf[uf] || []).find(m => regioes.some(x => x.uf === uf && palavras(x.nome) === m.n));
        if (r) return { cidade: r.nome, uf };
    }
    if (ufs.length) return null;
    // Sem UF no endereço nem na região: aceita o município do país citado no fim, se não houver empate entre UFs.
    const candidatos = Object.entries(porUf).map(([uf, lista]) => ({ uf, r: ultimoMunicipio(alvo, lista) })).filter(x => x.r);
    if (!candidatos.length) return null;
    const fim = Math.max(...candidatos.map(x => x.r.fim));
    const noFim = candidatos.filter(x => x.r.fim === fim);
    const maior = Math.max(...noFim.map(x => x.r.m.n.length));
    const vencedores = noFim.filter(x => x.r.m.n.length === maior);
    if (vencedores.length !== 1 || vencedores[0].r.empate || alvo.length - fim > 25) return null;
    return { cidade: vencedores[0].r.m.nome, uf: vencedores[0].uf };
}

async function baixarUnidades() {
    const todas = [];
    for (let p = 1; ; p++) {
        const r = await fetch(URL_UNIDADES + p, { headers: { accept: 'application/json' } });
        if (!r.ok) throw new Error(`Hapvida respondeu HTTP ${r.status}`);
        const j = await r.json();
        todas.push(...j.items);
        if (p >= j.lastPage) break;
    }
    return todas;
}

// Nome próprio do hospital, sem termos genéricos, para achar o mesmo hospital na coleta da ANS.
const GENERICOS = new Set(['hospital', 'maternidade', 'hapvida', 'notredame', 'notre', 'dame', 'intermedica', 'clinipam',
    'de', 'da', 'do', 'das', 'dos', 'e', 'unidade', 'infantil', 'ltda', 'sa', 'centro', 'medico', 'gndi', 'hosp',
    'clinica', 'clinico', 'clinicas', 'pronto', 'atendimento', 'pa', 'ps', 'socorro', 'ambulatorio', 'diagnostico',
    'laboratorio', 'laboratorios', 'diagnosticos', 'hapclinica', 'imagem', 'mais', 'qualivida', 'conheca', 'avancada', 'programas', 'especiais']);
const termos = s => palavras(s).trim().split(' ').filter(t => t.length > 1 && !GENERICOS.has(t));
const COMUNS = new Set(['santa', 'santo', 'sao', 'nossa', 'senhora', 'rio', 'vida', 'saude', 'sul', 'norte', 'conjunto', 'parque',
    ...RedeData.UFS.map(uf => uf.toLowerCase()), 'acre', 'alagoas', 'amapa', 'amazonas', 'bahia', 'ceara', 'goias', 'maranhao',
    'para', 'paraiba', 'parana', 'pernambuco', 'piaui', 'sergipe', 'tocantins', 'minas', 'gerais', 'paulo', 'janeiro', 'catarina', 'grande', 'campinense']);
// Mesmo hospital se compartilham ao menos metade dos termos próprios e um deles é distintivo ("onix", "solimoes").
// Palavras do nome da cidade não contam ("Clínica Alagoinhas" não é o "HCA" de Alagoinhas).
// Hospitais: se o nome é só a cidade ("Hospital São Bernardo"), a cidade volta a contar e a razão social também é comparada.
// Clínicas (clinica = true): só o nome, e a cidade nunca conta ("Clínica Uberlândia" não é qualquer clínica de Uberlândia).
function mesmoHospital(nome, h, clinica = false) {
    const comRazao = !clinica;
    const cidade = new Set(termos(h.Cidade));
    const semCidade = termos(nome).filter(x => !cidade.has(x));
    if (clinica && !semCidade.length) return N(h.Nome) === N(nome);
    const t = semCidade.length ? semCidade : termos(nome);
    const outro = new Set(termos(h.Nome + ' ' + (comRazao ? h['Razão Social'] || '' : '')).filter(x => !semCidade.length || !cidade.has(x)));
    const comuns = t.filter(x => outro.has(x) || [...outro].some(o => o.length > 5 && x.length > 5 && (o.startsWith(x.slice(0, -1)) || x.startsWith(o.slice(0, -1)))));
    // Hospital cujo nome só tem termos comuns ("Maternidade da Paraíba") casa quando todos eles estão no outro nome.
    return N(h.Nome) === N(nome) || (t.length > 0 && comuns.length * 2 >= t.length &&
        (comuns.some(x => !COMUNS.has(x)) || (!clinica && comuns.length === t.length)));
}

async function main() {
    const porUf = await municipios();
    const unidades = await baixarUnidades();
    const ans = fs.readdirSync(SAIDA).filter(f => /^hapvida_ans_\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().pop();
    if (!ans) throw new Error('Sem coleta da ANS da Hapvida em robos/saida/hapvida; rode node robos/ans.cjs.');
    const hospitaisAns = JSON.parse(fs.readFileSync(path.join(SAIDA, ans), 'utf8'));

    const rel = { semLocal: [], excluidas: 0, repetidas: 0, hospitaisNaAns: 0, hospitaisFora: [], naAns: [] };
    const linhas = new Map(), porEndereco = new Map();
    for (const u of unidades) {
        const cats = (u.taxonomyCategoryBriefs || []).map(c => c.taxonomyCategoryName);
        const regioes = cats.map(c => c.match(/^([A-Z]{2}) - (.+)$/)).filter(Boolean).map(m => ({ uf: m[1], nome: m[2] }));
        const servicos = cats.filter(c => !/^[A-Z]{2} - /.test(c));
        if (servicos.length && servicos.every(c => EXCLUIDAS.includes(c))) { rel.excluidas++; continue; }
        const nome = String(u.nomeUnidade || '').trim();
        if (!nome || nome === '-') continue;
        if (ADMINISTRATIVAS.test(palavras(nome))) { rel.excluidas++; continue; }
        const local = localizar(u.enderecoUnidade, regioes, porUf);
        if (!local) { rel.semLocal.push(`${nome} | ${u.enderecoUnidade || '(sem endereço)'}`); continue; }
        const tipo = tipoDaUnidade(servicos, nome);
        if (tipo === 'hospital') {
            const mesmo = hospitaisAns.find(h => N(h.Cidade) === N(local.cidade) && h.Estado === local.uf && mesmoHospital(nome, h));
            if (mesmo) rel.hospitaisNaAns++;
            else rel.hospitaisFora.push(`${nome} / ${local.cidade} ${local.uf}`);
            continue; // hospitais vêm da ANS, que traz os planos de cada um
        }
        const chave = RedeData.chave({ nome, cidade: local.cidade, estado: local.uf });
        // Clínicas e prontos atendimentos que a ANS já traz (ex.: "HAPVIDA PA BARRA BONITA") ficam com o registro da ANS.
        const naAns = hospitaisAns.find(h => h.Tipo === tipo && h.Estado === local.uf && N(h.Cidade) === N(local.cidade) &&
            (RedeData.chave({ nome: h.Nome, cidade: h.Cidade, estado: h.Estado }) === chave || mesmoHospital(nome, h, true)));
        if (naAns) { rel.naAns.push(`${nome} = ${naAns.Nome} / ${local.cidade} ${local.uf}`); continue; }
        const modalidades = servicos.map(c => MODALIDADES[c]).filter(Boolean);
        if (/ pronto atendimento /.test(palavras(nome))) modalidades.push('Pronto Atendimento');
        // Mesmo tipo no mesmo endereço (ex.: "Clínica Canoas" e "Pronto Atendimento CCG Canoas"): um registro, com as modalidades somadas.
        const endereco = tipo + '|' + palavras(u.enderecoUnidade).trim();
        const existente = linhas.get(chave) || linhas.get(porEndereco.get(endereco));
        if (existente) {
            rel.repetidas++;
            existente.Modalidades = [...new Set([...existente.Modalidades.split(', ').filter(Boolean), ...modalidades])].join(', ');
            continue;
        }
        if (palavras(u.enderecoUnidade).trim()) porEndereco.set(endereco, chave);
        const razao = String(u.razoSocialUnidade || '').trim();
        linhas.set(chave, {
            Nome: nome, Estado: local.uf, Cidade: local.cidade, Tipo: tipo, Operadoras: 'hapvida',
            Modalidades: [...new Set(modalidades.length ? modalidades : [PADRAO[tipo]])].join(', '),
            Planos: PLANOS, 'Razão Social': N(razao) === N(nome) ? '' : razao.slice(0, 300)
        });
    }
    const proprias = [...linhas.values()];
    const conta = t => proprias.filter(l => l.Tipo === t).length;
    salvarColeta({ operadora: 'hapvida', prefixo: 'hapvida_completa', linhas: [...hospitaisAns, ...proprias],
        fonte: 'a página de unidades da Hapvida e os dados abertos da ANS', relatorio: [
            `Hospitais (ANS, ${ans}): ${hospitaisAns.length}`,
            `Rede própria (www2.hapvida.com.br/unidades): ${unidades.length} unidades no site → ${proprias.length} incluídas ` +
                `(${conta('clinica')} clínicas, ${conta('laboratorio')} laboratórios)`,
            `Fora: ${rel.excluidas} unidades administrativas (central de atendimento, biometria, autorização), ` +
                `${rel.repetidas} repetidas (mesmo nome ou endereço), ${rel.hospitaisNaAns} hospitais já presentes na ANS`,
            `Clínicas que a ANS já traz (fica o registro da ANS): ${rel.naAns.length}`, ...rel.naAns.map(x => '  = ' + x),
            `Hospitais do site não achados na ANS (não incluídos; conferir): ${rel.hospitaisFora.length}`,
            ...rel.hospitaisFora.map(x => '  ? ' + x),
            `Unidades sem cidade/UF reconhecida (não incluídas): ${rel.semLocal.length}`,
            ...rel.semLocal.map(x => '  ! ' + x),
            'Importe no admin com "Atualizar a rede" da Hapvida: esta planilha já traz os hospitais da ANS.'] });
}

if (require.main === module) main().catch(e => { console.error('ERRO:', e.message); process.exit(1); });
module.exports = { localizar, tipoDaUnidade, mesmoHospital, palavras };
