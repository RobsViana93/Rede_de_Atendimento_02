// Partes comuns aos robôs: grafia de cidades e gravação da coleta (planilha, JSON e relatório).
'use strict';
const fs = require('fs');
const path = require('path');
const { gerarXlsx } = require('./xlsx.cjs');

const CABECALHOS = ['Nome', 'Estado', 'Cidade', 'Tipo', 'Operadoras', 'Modalidades', 'Planos', 'Razão Social'];

const titulo = s => String(s).toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
    .replace(/\b(De|Da|Do|Das|Dos|E)\b/g, w => w.toLowerCase());

// LGPD: o portal lista estabelecimentos, não profissionais (pessoa física).
// Palavras de estabelecimento: com elas o nome não é de uma pessoa, mesmo começando por um prenome.
const INSTITUICAO = /\b(CL|CLI|CLIN\w*|CTO|CENTRO|INST\w*|LAB\w*|LTDA|S\/?S|ME|EPP|EIRELI|SERVICOS?|ASSOC\w*|GRUPO|NUCLEO|ESPACO|CASA|SOCIEDADE|POLICLIN\w*|UNIDADE|FUNDACAO|DIAGNOST\w*|IMAGEM|SAUDE|MEDICOS|ESPECIALIDADES|INTEGRAD\w*|COOP\w*|COMPLEXO|ODONTO\w*)\b/;
// Redes com nome de pessoa que são empresas.
const MARCAS = /^(SERGIO FRANCO|HERMES PARDINI|FATIMA (DIGITAL|EMPRESARIAL)|DR CARDIO)\b/;
// Prenomes que aparecem 2+ vezes entre os profissionais do buscador da Bradesco (só primeiros nomes).
const PRENOMES = new Set(require('./prenomes.json'));
function nomeDePessoa(nome, prenomes = PRENOMES) {
    const n = semAcentos(nome).replace(/[.]/g, ' ').replace(/\s+/g, ' ').trim();
    if (INSTITUICAO.test(n) || MARCAS.test(n)) return false;
    const [primeiro] = n.split(' ');
    return /^(DR|DRA|PROF|PROFA)$/.test(primeiro) || prenomes.has(primeiro);
}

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

// Lê o CSV de características dos produtos da ANS (separador ";", campos entre aspas) → Map ID_PLANO → NM_PLANO.
function nomesDosPlanos(arquivo) {
    const linhas = fs.readFileSync(arquivo, 'utf8').split(/\r?\n/);
    const cab = linhas[0].split(';');
    const [iId, iNome] = ['ID_PLANO', 'NM_PLANO'].map(c => cab.indexOf(c));
    const campos = l => (l.match(/("([^"]|"")*"|[^;]*)(;|$)/g) || []).map(c => c.replace(/;$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'));
    const nomes = new Map();
    for (const l of linhas.slice(1)) {
        if (!l) continue;
        const c = campos(l);
        nomes.set(c[iId], c[iNome]);
    }
    return nomes;
}

// Tipo e Modalidades de um estabelecimento da base hospitalar da ANS.
const CLASSIFICACAO = {
    'Assistencia Hospitalar': 'Assistência Hospitalar', 'Servicos de Alta Complexidade': 'Serviços de Alta Complexidade'
};
const hospitalAns = h => ({
    Tipo: h.classificacao === 'Assistencia Hospitalar' ? 'hospital' : 'clinica',
    Modalidades: [CLASSIFICACAO[h.classificacao] || 'Serviços Hospitalares', ...(h.urgencia ? ['Urgência e Emergência'] : [])].join(', ')
});

// Cópia compacta publicada pelo admin (meta + partes, ~3 leituras). Devolve null se ausente ou defasada.
async function lerPublicacaoRest(docs) {
    const doc = async id => {
        const r = await fetch(`${docs}/publicacao/${id}`);
        if (r.status === 404) return null;
        if (!r.ok) throw new Error(`Leitura da publicação: HTTP ${r.status}`);
        return (await r.json()).fields;
    };
    const [meta, pendente] = await Promise.all([doc('meta'), doc('pendente')]);
    if (!meta || pendente) return null;
    const versao = meta.versao.stringValue, partes = Number(meta.partes.integerValue);
    const lista = await Promise.all(Array.from({ length: partes }, (_, i) => doc('parte-' + i)));
    if (!lista.every(p => p && p.versao.stringValue === versao)) return null;
    return require('../rede-data.js').lerPublicacao(lista.map(p => p.dados.stringValue));
}

// Registros atuais de uma operadora no portal: a cópia publicada; sem ela, a coleção (1 leitura por documento).
async function lerPortal(operadora) {
    // PORTAL_JSON aponta para uma cópia local (lista de registros), para não gastar leituras do Firestore.
    if (process.env.PORTAL_JSON) {
        return JSON.parse(fs.readFileSync(process.env.PORTAL_JSON, 'utf8')).map(r => ({
            nome: r.nome, estado: String(r.estado).trim().toUpperCase(), cidade: r.cidade, tipo: r.tipo,
            operadoras: r.operadoras || r.ops || [operadora], modalidades: r.modalidades ?? r.mod ?? '', planos: r.planos ?? '' }))
            .filter(r => r.operadoras.includes(operadora));
    }
    // Leitura pública, sem chave: o projeto vem do .firebaserc (também existe no GitHub Actions).
    const projeto = process.env.FIREBASE_PROJECT ||
        JSON.parse(fs.readFileSync(path.join(__dirname, '..', '.firebaserc'), 'utf8')).projects.default;
    const docs = `https://firestore.googleapis.com/v1/projects/${projeto}/databases/(default)/documents`;
    const publicada = await lerPublicacaoRest(docs);
    if (publicada) return publicada.filter(r => (r.operadoras || []).includes(operadora)).map(r => ({
        nome: r.nome, estado: String(r.estado).trim().toUpperCase(), cidade: r.cidade, tipo: r.tipo,
        operadoras: r.operadoras, modalidades: r.modalidades || '', planos: r.planos || '' }));
    const r = await fetch(docs + ':runQuery', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        structuredQuery: { from: [{ collectionId: 'hospitais' }],
            where: { fieldFilter: { field: { fieldPath: 'operadoras' }, op: 'ARRAY_CONTAINS', value: { stringValue: operadora } } } } }) });
    if (!r.ok) throw new Error(`Leitura do portal: HTTP ${r.status}`);
    const v = o => o ? (o.stringValue ?? (o.arrayValue?.values || []).map(a => a.stringValue)) : '';
    return (await r.json()).filter(x => x.document).map(x => {
        const f = x.document.fields;
        return { nome: v(f.nome), estado: String(v(f.estado)).trim().toUpperCase(), cidade: v(f.cidade), tipo: v(f.tipo),
            operadoras: v(f.operadoras) || [], modalidades: v(f.modalidades), planos: v(f.planos) };
    });
}

// Municípios do IBGE [{ nome, uf }], com cache de 30 dias em robos/cache/.
const CACHE_MUNICIPIOS = path.join(__dirname, 'cache', 'ibge_municipios.json');
async function listaMunicipios() {
    if (!fs.existsSync(CACHE_MUNICIPIOS) || Date.now() - fs.statSync(CACHE_MUNICIPIOS).mtimeMs > 30 * 24 * 3600e3) {
        const r = await fetch('https://servicodados.ibge.gov.br/api/v1/localidades/municipios');
        if (!r.ok) throw new Error(`IBGE respondeu HTTP ${r.status}`);
        const lista = (await r.json()).map(m => ({ nome: m.nome, uf: m.microrregiao?.mesorregiao?.UF?.sigla ||
            m['regiao-imediata']?.['regiao-intermediaria']?.UF?.sigla }));
        fs.mkdirSync(path.dirname(CACHE_MUNICIPIOS), { recursive: true });
        fs.writeFileSync(CACHE_MUNICIPIOS, JSON.stringify(lista));
    }
    return JSON.parse(fs.readFileSync(CACHE_MUNICIPIOS, 'utf8'));
}

// Cidade sem acentos ("SAO PAULO") → grafia do IBGE ("São Paulo"). No DF as fontes trazem regiões
// administrativas (Gama, Lago Sul...), que viram Brasília. semIbge acumula o que não casou.
const semAcentos = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const ALIAS_MUNICIPIOS = { 'RN|ACU': 'Assú', 'PA|SANTA ISABEL DO PARA': 'Santa Izabel do Pará', 'RS|SANTANA DO LIVRAMENTO': "Sant'Ana do Livramento",
    'RO|ESPIGAO DO OESTE': "Espigão D'Oeste" };
async function criarMunicipio() {
    const limpo = s => semAcentos(s).replace(/[-']/g, ' ').replace(/\s+/g, ' ').trim();
    const ibge = new Map((await listaMunicipios()).map(m => [m.uf + '|' + limpo(m.nome), m.nome]));
    const semIbge = new Set();
    const municipio = (uf, cidade) => {
        if (uf === 'DF') return 'Brasília';
        const n = ALIAS_MUNICIPIOS[uf + '|' + semAcentos(cidade).trim()] || ibge.get(uf + '|' + limpo(cidade));
        if (!n) semIbge.add(`${cidade} | ${uf}`);
        return n || titulo(String(cidade).trim());
    };
    // Nome da cidade no IBGE, sem registrar falha (para testar pedaços de texto), ou null.
    const existe = (uf, cidade) => uf === 'DF' ? 'Brasília' : (ALIAS_MUNICIPIOS[uf + '|' + semAcentos(cidade).trim()] || ibge.get(uf + '|' + limpo(cidade)) || null);
    return { municipio, semIbge, existe };
}

module.exports = { titulo, salvarColeta, nomesDosPlanos, hospitalAns, lerPortal, listaMunicipios, criarMunicipio, semAcentos, nomeDePessoa };
