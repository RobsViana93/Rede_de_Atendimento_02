#!/usr/bin/env node
// Rede hospitalar por operadora a partir dos dados abertos da ANS ("Produtos e Prestadores
// Hospitalares"). Baixa o zip (~2,3 GB) só quando a ANS publica versão nova e gera uma planilha
// por operadora. Uso: node robos/ans.cjs [--forcar]
// Para operadoras cujo site bloqueia robôs (ex.: Bradesco, com reCAPTCHA).
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { titulo, salvarColeta, nomesDosPlanos, hospitalAns } = require('./comum.cjs');
const RedeData = require('../rede-data.js');

const URL_ZIP = 'https://dadosabertos.ans.gov.br/FTP/PDA/produtos_e_prestadores_hospitalares/produtos_e_prestadores_hospitalares.zip';
// Nome de cada plano pelo código ANS (CD_PLANO); ~72 MB, baixado junto com cada versão nova da base hospitalar.
const URL_PLANOS = 'https://dadosabertos.ans.gov.br/FTP/PDA/caracteristicas_produtos_saude_suplementar-008/pda-008-caracteristicas_produtos_saude_suplementar.csv';
const CACHE = path.join(__dirname, 'cache');
const ZIP = path.join(CACHE, 'ans_produtos_prestadores_hospitalares.zip');
const VERSAO = path.join(CACHE, 'ans_versao.json');
const PLANOS = path.join(CACHE, 'ans_caracteristicas_produtos.csv');
// Base pública do CNES (DATASUS, ~57 MB, atualizada mensalmente): nome fantasia de cada estabelecimento.
const URL_CNES = 'https://s3.sa-east-1.amazonaws.com/ckan.saude.gov.br/CNES/cnes_estabelecimentos_csv.zip';
const CNES = path.join(CACHE, 'cnes_estabelecimentos.zip');
const FORMATO_FILTRO = 2; // muda quando ans_filtrar.py passa a gravar campos novos
const PYTHON = process.env.PYTHON || 'python';
// Operadora do portal → registros ANS e linhas comerciais. Cada plano entra na primeira linha cujo
// padrão casa com o nome registrado na ANS (sem acentos, em maiúsculas); os demais vão para "outros".
const OPERADORAS = {
    bradesco: {
        registros: ['005711', '421715'],
        linhas: [
            ['Premium', /PREMIUM/], ['Top Nacional Plus', /TOP N ?PLUS|TOP NACIONAL PLUS/],
            ['Hospitalar Nacional Plus', /HOSPITALAR N ?PLUS|HOSPITALAR NACIONAL PLUS/],
            ['Top Nacional', /TOP (SEM OBST\w*\s)?NACIONAL/], ['Hospitalar Nacional', /HOSPITALAR (SEM OBST\w*\s)?NACIONAL/],
            ['Referência Nacional', /\bREFERENCIA\b/],
            ['Nacional Flex', /FLEX/], ['Efetivo', /EFETIVO/], ['Ideal', /IDEAL/], ['Perfil', /PERFIL/],
            ['Preferencial', /PREFERENCIAL/], ['Top (regionais)', /\bTOP\b/], ['Global Internacional', /INTERNACIONAL|GLOBAL/],
            ['Planos PME (SPP)', /\bSPP\b/], ['Planos empresariais sob medida', /EMPRESARIAL COLETIVO|PLANO EMPRESA/],
            ['Planos antigos (SPG / Multi / Individual)', /\bSPG\b|\bMULTI\b|INDIVIDUAL L\.?E\.?|GRUPO ESPECIAL/],
            // Padrões genéricos por último, para não tomar planos das linhas acima.
            ['Nacional Plus', /\bNPLUS/], ['Nacional', /SAUDE NACIONAL\b/],
            ['Regionais (Goiás / Pará / NESC / NOSP)', /\bREGIONAL\b/], ['Bradesco Saúde 1+', /SAUDE 1\+/],
            ['Planos empresariais numerados', /SAUDE \d{3}\b/]
        ],
        outros: 'Outros planos Bradesco Saúde'
    },
    // Grupo Hapvida: Hapvida, NotreDame Intermédica (SP/RJ e MG), H.B. Saúde, Clinipam e Centro Clínico Gaúcho.
    hapvida: {
        registros: ['368253', '359017', '350249', '348520', '340782', '392804'],
        linhas: [
            ['Nosso Plano', /^NOSSO PLANO/], ['Nosso Médico', /^NOSSO MEDICO/], ['Mix', /\bMIX\b/], ['Smart', /\bSMART\b/],
            ['Advance', /\bADVANCE\b/], ['Premium', /\bPREMIUM\b/], ['Infinity', /\bINFINITY\b/], ['Adapt', /\bADAPT\b/],
            ['Personal', /\bPERSONAL\b/], ['Green', /\bGREEN\b/], ['NotreDame Prata / Ouro / Diamante', /^NDS? /],
            ['Pleno', /\bPLENO\b/], ['Max', /\bMAX\b/], ['Essencial', /\bESSENCIAL\b/], ['Ideal', /\bIDEAL\b/],
            ['Standard', /\bSTANDARD\b/], ['Executivo', /\bEXECUTIVO\b/], ['Especial', /\bESPECIAL\b/]
        ],
        outros: 'Planos de operadoras incorporadas'
    },
    // SulAmérica Seguro Saúde e SulAmérica Paraná Clínicas. A rede foi cadastrada manualmente no portal; em vez
    // de gerar a planilha pela ANS (nomes não batem), robos/sulamerica.cjs aplica sobre ela só as mudanças da ANS.
    sulamerica: { registros: ['006246', '416428'], modulo: './sulamerica.cjs' },
    // Amil Assistência Médica Internacional. As duas linhas do portal saem do mesmo registro; cada uma
    // fica só com os hospitais dos seus planos (soLinhas). Laboratórios e clínicas não constam na ANS.
    amil: {
        registros: ['326305'], soLinhas: true,
        linhas: [['Platinum Mais', /\bPLATINUM MAIS\b/], ['Platinum', /\bPLATINUM\b/], ['Ouro', /\bOURO\b/],
            ['Prata', /\bPRATA\b/], ['Bronze', /\bBRONZE\b/]]
    },
    'amil-selecionada': {
        base: 'amil', soLinhas: true,
        linhas: [['Amil S380', /\bS380\b/], ['Amil S450', /\bS450\b/], ['Amil S750', /\bS750\b/]]
    }
};
const semAcento = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

async function baixar(url, destino) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Download HTTP ${r.status}: ${url}`);
    await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(destino + '.parcial'));
    fs.renameSync(destino + '.parcial', destino);
}

async function baixarSeNovo(forcar) {
    fs.mkdirSync(CACHE, { recursive: true });
    const cab = await fetch(URL_ZIP, { method: 'HEAD' });
    if (!cab.ok) throw new Error(`ANS respondeu HTTP ${cab.status}`);
    const versao = cab.headers.get('last-modified');
    const anterior = fs.existsSync(VERSAO) ? JSON.parse(fs.readFileSync(VERSAO, 'utf8')) : {};
    if (!forcar && anterior.processada === versao) return { versao, nova: false };
    if (anterior.baixada !== versao || !fs.existsSync(ZIP)) {
        console.log(`Baixando versão de ${versao}...`);
        await baixar(URL_ZIP, ZIP);
        fs.writeFileSync(VERSAO, JSON.stringify({ ...anterior, baixada: versao }));
    }
    if (!fs.existsSync(PLANOS) || Date.now() - fs.statSync(PLANOS).mtimeMs > 24 * 3600e3) {
        console.log('Baixando os nomes dos planos...');
        await baixar(URL_PLANOS, PLANOS);
    }
    if (!fs.existsSync(CNES) || Date.now() - fs.statSync(CNES).mtimeMs > 7 * 24 * 3600e3) {
        console.log('Baixando a base do CNES (nomes fantasia)...');
        await baixar(URL_CNES, CNES);
    }
    return { versao, nova: true };
}

// A ANS traz só a razão social; o portal mostra o nome fantasia do CNES e guarda a razão social para a busca.
// Preenche h.fantasia (nome exibido) e h.razao (só quando difere). Devolve, por operadora, quantos ficaram sem fantasia.
function aplicarNomesFantasia(dados, json) {
    const saida = path.join(CACHE, 'cnes_nomes.json');
    const py = spawnSync(PYTHON, ['-I', path.join(__dirname, 'cnes_nomes.py'), CNES, json, saida], { stdio: 'inherit' });
    if (py.status !== 0) throw new Error(`Cruzamento com o CNES terminou com código ${py.status}`);
    const { cnes, cnpj } = JSON.parse(fs.readFileSync(saida, 'utf8'));
    const semFantasia = {};
    for (const [op, lista] of Object.entries(dados)) {
        semFantasia[op] = 0;
        for (const h of lista) {
            const f = (h.cnes && cnes[h.cnes.trim().padStart(7, '0')]) || (!h.cnes && cnpj[`${h.cnpj}-${h.ibge}`]);
            if (!f) semFantasia[op]++;
            h.fantasia = f || h.nome;
            h.razao = RedeData.normalizar(h.fantasia) === RedeData.normalizar(h.nome) ? '' : h.nome;
        }
    }
    return semFantasia;
}

async function main() {
    const { versao, nova } = await baixarSeNovo(process.argv.includes('--forcar'));
    if (!nova) { console.log(`ANS sem versão nova (última: ${versao}); nada a fazer.`); return; }
    const ATIVAS = Object.entries(OPERADORAS).filter(([, c]) => c.ativa !== false);
    const alvos = Object.fromEntries(ATIVAS.filter(([, c]) => !c.base).map(([op, c]) => [op, c.registros]));
    const json = path.join(CACHE, 'ans_hospitais.json');
    // O filtro (~5 min) só é refeito se a versão da ANS ou as operadoras mudaram.
    const marca = `${versao} | ${JSON.stringify(alvos)} | formato ${FORMATO_FILTRO}`;
    const estado = JSON.parse(fs.readFileSync(VERSAO, 'utf8'));
    if (estado.filtrada !== marca || !fs.existsSync(json)) {
        console.log('Filtrando a base da ANS (pode levar uns 5 a 15 minutos)...');
        const py = spawnSync(PYTHON, ['-I', path.join(__dirname, 'ans_filtrar.py'), ZIP, json, JSON.stringify(alvos)],
            { stdio: 'inherit' });
        if (py.status !== 0) throw new Error(`Filtro Python terminou com código ${py.status}`);
        fs.writeFileSync(VERSAO, JSON.stringify({ ...estado, filtrada: marca }));
    }
    const dados = JSON.parse(fs.readFileSync(json, 'utf8'));
    const nomes = nomesDosPlanos(PLANOS);
    const semFantasia = aplicarNomesFantasia(dados, json);

    for (const [op, cfg] of ATIVAS) {
        if (cfg.modulo) { await require(cfg.modulo).gerar({ dados: dados[op], nomes, versao }); continue; }
        const lista = dados[cfg.base || op], registros = cfg.registros || OPERADORAS[cfg.base].registros;
        const linhaDoPlano = new Map(), porLinha = {};
        for (const [cod, nome] of nomes) {
            const n = semAcento(nome);
            const linha = (cfg.linhas.find(([, rx]) => rx.test(n)) || [cfg.outros])[0];
            linhaDoPlano.set(cod, linha);
        }
        // Mesmo nome na mesma cidade (unidades com CNES diferentes) vira um registro só, como no portal.
        const linhas = new Map();
        let semNome = 0;
        for (const h of lista) {
            const chave = RedeData.chave({ nome: h.fantasia, cidade: h.cidade, estado: h.uf });
            const atual = linhas.get(chave) || linhas.set(chave, { ...h, razoes: new Set(), linhas: new Set() }).get(chave);
            atual.urgencia ||= h.urgencia;
            if (h.razao) atual.razoes.add(h.razao);
            for (const cod of h.planos) {
                if (!linhaDoPlano.has(cod)) { semNome++; continue; }
                const linha = linhaDoPlano.get(cod);
                if (linha) atual.linhas.add(linha);
            }
        }
        const ordem = [...cfg.linhas.map(([n]) => n), cfg.outros];
        const saida = [...linhas.values()].filter(h => !cfg.soLinhas || h.linhas.size).map(h => ({
            Nome: h.fantasia, Estado: h.uf, Cidade: titulo(h.cidade),
            ...hospitalAns(h), Operadoras: op,
            Planos: ordem.filter(n => h.linhas.has(n)).join(', '),
            'Razão Social': [...h.razoes].join(' / ').slice(0, 300)
        }));
        const porUf = {};
        saida.forEach(l => { porUf[l.Estado] = (porUf[l.Estado] || 0) + 1; });
        saida.forEach(l => l.Planos.split(', ').filter(Boolean).forEach(n => { porLinha[n] = (porLinha[n] || 0) + 1; }));
        salvarColeta({ operadora: op, prefixo: `${op}_ans`, linhas: saida, fonte: 'os dados abertos da ANS',
            relatorio: [`Fonte: ANS, Produtos e Prestadores Hospitalares (versão ${versao})`,
                `Registros ANS: ${registros.join(', ')} | estabelecimentos ativos: ${lista.length}` +
                    (cfg.soLinhas ? ` | nos planos desta linha: ${saida.length}` : ''),
                `Nome fantasia (CNES): ${lista.length - semFantasia[cfg.base || op]} de ${lista.length}; sem ele, fica a razão social da ANS`,
                `Com urgência/emergência: ${saida.filter(l => l.Modalidades.includes('Urgência')).length}`,
                `Por UF: ${Object.entries(porUf).sort((a, b) => b[1] - a[1]).map(e => e.join(' ')).join(', ')}`,
                `Hospitais por linha de plano: ${ordem.filter(n => porLinha[n]).map(n => `${n} ${porLinha[n]}`).join(', ')}`,
                ...(semNome ? [`AVISO: ${semNome} vínculos com plano sem nome na base de características`] : [])] });
    }
    const anterior = JSON.parse(fs.readFileSync(VERSAO, 'utf8'));
    fs.writeFileSync(VERSAO, JSON.stringify({ ...anterior, processada: versao }));
}

main().catch(e => { console.error('ERRO:', e.message); process.exit(1); });
