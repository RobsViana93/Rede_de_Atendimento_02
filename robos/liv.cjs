#!/usr/bin/env node
// Coleta a rede própria da Liv Saúde no guia médico (livtech.livsaude.com.br) e gera a
// planilha no formato de importação do portal. Uso: node robos/liv.cjs
// A rede nacional Mediservice, a rede odontológica e profissionais individuais ficam de fora.
'use strict';
const { titulo, salvarColeta, nomeDePessoa } = require('./comum.cjs');
const RedeData = require('../rede-data.js');

const URL_LISTA = 'https://livtech.livsaude.com.br/comum/listaRedeCredenciada.php?idSessao=&tipo=listar&lat=&lng=&pg=';
const REDES = {
    21912: 'Rede Própria', 24717373: 'Rede Própria RJ', 71118: 'Rede Executivo', 54125: 'Rede Ambulatorial',
    54122: 'Rede 150 Standard', 21890: 'Rede 200', 21891: 'Rede 300', 58778520: 'Rede 300 RJ', 1205792: 'Rede 350',
    21892: 'Rede 400', 115920712: 'Rede 400 RJ', 21893: 'Rede 500', 26367275: 'Rede 500 RJ Funcionários',
    54123: 'Rede 550 Premium', 188422: 'Rede 550 Standard Especial', 21894: 'Rede 600', 24717336: 'Rede 600 RJ',
    23125637: 'Rede 600 RN PF', 24886373: 'Rede 800 RJ', 45607135: 'Rede Eventual'
};
// Tipo no guia → tipo no portal. Tipos ausentes (profissionais, odontologia etc.) são ignorados.
const TIPOS = {
    'Hospital geral': 'hospital', 'Hospital Especializado': 'hospital', 'Hospital Ortopedico': 'hospital',
    'Hospital Psiquiatrico': 'hospital', 'Hospital e Maternidade': 'hospital', 'Hospital dia': 'hospital',
    'Laboratório': 'laboratorio', 'Centro de diagnóstico': 'laboratorio',
    'Clínica': 'clinica', 'Clínica especializada': 'clinica', 'Clínica de imagens': 'clinica',
    'Serviço de diagnose e terapia': 'clinica', 'Pronto atendimento': 'clinica', 'Empresa médica': 'clinica'
};
const PAUSA_MS = 200;
const REDES_SIMULTANEAS = 2;

const texto = s => String(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const esperar = ms => new Promise(r => setTimeout(r, ms));

// "porPrestador" traz todos os endereços de cada prestador, mas pula prestadores na paginação;
// "porCidade" não pula prestadores, mas mostra endereços incompletos. O robô soma as duas.
const ORDENACOES = ['porPrestador', 'porCidade'];

async function pagina(rede, pg, ordenacao) {
    const corpo = new URLSearchParams({
        especialidade: '', nome_prestador: '', tipo_prestador: '', tipoRede: String(rede), estado: '', graduacao: '',
        area: '', regiao: '', ordenacao, s_corpoClinico: 'S', cidade_selecionada: '', area_selecionada: '',
        bairro_selecionado: '', cnpj: '', plano_selecionado: '-1', estado_selecionada: ''
    });
    for (let tentativa = 1; ; tentativa++) {
        try {
            const r = await fetch(URL_LISTA + pg, { method: 'POST', body: corpo.toString(),
                headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' } });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return await r.text();
        } catch (e) {
            if (tentativa >= 3) throw new Error(`rede ${rede}, página ${pg}: ${e.message}`);
            await esperar(3000 * tentativa);
        }
    }
}

function lerPrestadores(html) {
    return html.replace(/<script[\s\S]*?<\/script>/g, '').split('id="card"').slice(1).map(card => {
        const id = (card.match(/buscaPlanos\('(\d+)'\)/) || [])[1];
        const tituloCard = texto((card.match(/<b[^>]*>([\s\S]*?)<\/b>/) || [])[1] || '');
        const corte = tituloCard.lastIndexOf(' - ');
        const enderecos = [...card.matchAll(/<address[^>]*>([\s\S]*?)<\/address>/g)]
            .map(m => texto(m[1]).match(/\d{5}-?\d{3} - (.+?) - ([A-Z]{2})\b/)).filter(Boolean)
            .map(m => ({ cidade: m[1].trim(), uf: m[2] }));
        const especialidades = [...card.split('<address')[0].matchAll(/<span style="color: #28AC9D; font-weight: bold;">([\s\S]*?)<\/span>/g)]
            .map(m => texto(m[1])).filter(Boolean);
        return {
            id, nome: corte > 0 ? tituloCard.slice(0, corte) : tituloCard, tipoGuia: corte > 0 ? tituloCard.slice(corte + 3) : '',
            urgencia: /cruzvermelha/.test(card.split('Razão Social')[0]), especialidades, enderecos
        };
    }).filter(p => p.id);
}

const especialidade = s => titulo(s).replace(/\bE\b/g, 'e').replace(/\b(Uti|Cti|Rx|Ti)\b/g, w => w.toUpperCase());

async function main() {
    const prestadores = new Map(), resumoRedes = new Map(), ignorados = new Map(), pessoas = new Map();
    const coletarRede = async (rede, nomeRede) => {
      const ids = new Set(), paginas = [];
      for (const ordenacao of ORDENACOES) {
        const primeira = await pagina(rede, 0, ordenacao);
        const total = +((primeira.match(/Página \d+ de (\d+)/) || [])[1] || (primeira.includes('id="card"') ? 1 : 0));
        paginas.push(total);
        for (let pg = 0; pg < total; pg++) {
            let html = pg === 0 ? primeira : (await esperar(PAUSA_MS), await pagina(rede, pg, ordenacao));
            // Resposta válida tem prestadores ou o rodapé de paginação (a última página pode vir sem prestadores).
            const valida = h => h.includes('id="card"') || /Página \d+ de \d+/.test(h);
            for (let t = 1; t <= 3 && !valida(html); t++) { await esperar(3000 * t); html = await pagina(rede, pg, ordenacao); }
            if (!valida(html)) throw new Error(`${nomeRede}: página ${pg + 1} de ${total} (${ordenacao}) veio sem resposta válida`);
            for (const p of lerPrestadores(html)) {
                if (!TIPOS[p.tipoGuia]) { ignorados.set(p.id, p.tipoGuia || '(sem tipo)'); continue; }
                // LGPD: profissional pessoa física cadastrado com tipo de estabelecimento.
                if (nomeDePessoa(p.nome)) { pessoas.set(p.id, p.nome); continue; }
                ids.add(p.id);
                const atual = prestadores.get(p.id);
                if (!atual) { prestadores.set(p.id, { ...p, especialidades: new Set(p.especialidades), redes: new Set([nomeRede]) }); continue; }
                atual.redes.add(nomeRede);
                atual.urgencia ||= p.urgencia;
                p.especialidades.forEach(s => atual.especialidades.add(s));
                atual.enderecos.push(...p.enderecos);
            }
        }
      }
        resumoRedes.set(nomeRede, `  ${nomeRede}: ${paginas.join(' + ')} página(s), ${ids.size} prestadores`);
        console.log(`${nomeRede}: ${paginas.join(' + ')} páginas`);
    };
    const fila = Object.entries(REDES);
    await Promise.all(Array.from({ length: REDES_SIMULTANEAS }, async () => {
        while (fila.length) { const [rede, nome] = fila.shift(); await coletarRede(rede, nome); }
    }));
    const relatorio = Object.values(REDES).map(n => resumoRedes.get(n));
    if (!prestadores.size) throw new Error('Nenhum prestador retornado; o guia médico pode ter mudado.');

    // Um registro por prestador e cidade; unidades na mesma cidade com o mesmo nome viram um só registro.
    const linhas = new Map();
    for (const p of prestadores.values()) {
        const cidades = new Map(p.enderecos.map(e => [RedeData.chave({ nome: '', cidade: e.cidade, estado: e.uf }), e]));
        for (const e of cidades.values()) {
            const chave = RedeData.chave({ nome: p.nome, cidade: e.cidade, estado: e.uf });
            const tipo = TIPOS[p.tipoGuia];
            const atual = linhas.get(chave);
            if (atual) {
                if (tipo === 'hospital') atual.tipo = 'hospital';
                p.especialidades.forEach(s => atual.especialidades.add(s));
                p.redes.forEach(r => atual.redes.add(r));
                atual.urgencia ||= p.urgencia;
                continue;
            }
            linhas.set(chave, { nome: p.nome, cidade: titulo(e.cidade), uf: e.uf, tipo, urgencia: p.urgencia,
                especialidades: new Set(p.especialidades), redes: new Set(p.redes) });
        }
    }
    const ordemRedes = Object.values(REDES);
    const saida = [...linhas.values()].map(l => ({
        Nome: l.nome, Estado: l.uf, Cidade: l.cidade, Tipo: l.tipo, Operadoras: 'liv-saude',
        Modalidades: [...(l.urgencia ? ['Urgência e Emergência'] : []), ...[...l.especialidades].sort().map(especialidade)].join(', '),
        Planos: ordemRedes.filter(r => l.redes.has(r)).join(', ')
    }));
    const porUf = {};
    saida.forEach(l => { porUf[l.Estado] = (porUf[l.Estado] || 0) + 1; });
    relatorio.unshift(`Por UF: ${Object.entries(porUf).sort((a, b) => b[1] - a[1]).map(e => e.join(' ')).join(', ')}`,
        `Prestadores distintos no guia: ${prestadores.size}`, 'Redes coletadas:');
    const contagem = {};
    ignorados.forEach(t => { contagem[t] = (contagem[t] || 0) + 1; });
    relatorio.push(`Ignorados (tipos fora do portal, prestadores distintos): ${Object.entries(contagem).map(e => e.join(' ')).join(', ') || 'nenhum'}`);
    relatorio.push(`Nomes de pessoa (profissional pessoa física) deixados de fora: ${pessoas.size}`, ...[...new Set(pessoas.values())].sort().map(n => '  ' + n));
    salvarColeta({ operadora: 'liv-saude', prefixo: 'liv-saude', linhas: saida, relatorio, fonte: 'o guia médico da Liv' });
}

if (require.main === module) main().catch(e => { console.error('ERRO:', e.message); process.exit(1); });
module.exports = { lerPrestadores };
