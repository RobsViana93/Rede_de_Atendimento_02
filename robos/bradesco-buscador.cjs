#!/usr/bin/env node
// Baixa o "buscador" (.xlsb) de clínicas e consultórios da página da Bradesco e gera a coleta com
// robos/bradesco-clinicas.cjs, só quando o arquivo publicado muda (o link traz o nome, ex.
// buscador-gr-set_26.xlsb, e um CACHEID que muda a cada nova publicação).
// Uso: node robos/bradesco-buscador.cjs [--forcar]   (requer: pip install pyxlsb)
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const SITE = 'https://www.bradescoseguros.com.br';
const PAGINA = SITE + '/clientes/produtos/plano-saude/rede-de-clinicas-e-consultorios';
const CACHE = path.join(__dirname, 'cache');
const VERSAO = path.join(__dirname, 'saida', 'bradesco', 'buscador_versao.json');
const CABECALHOS = { 'User-Agent': 'Mozilla/5.0 (rede-de-atendimento)' };

// Link do .xlsb na página (o HTML traz &amp; nos parâmetros).
function linkDoBuscador(html) {
    const m = html.match(/["']([^"']*\/wcm\/connect\/[^"']*\.xlsb[^"']*)["']/i);
    if (!m) return null;
    const href = m[1].replace(/&amp;/g, '&');
    return { url: href.startsWith('http') ? href : SITE + href, arquivo: decodeURIComponent(href.split('?')[0].split('/').pop()) };
}

async function main() {
    const r = await fetch(PAGINA, { headers: CABECALHOS });
    if (!r.ok) throw new Error(`Página da Bradesco respondeu HTTP ${r.status}`);
    const link = linkDoBuscador(await r.text());
    if (!link) throw new Error('Link do buscador (.xlsb) não encontrado na página: o site mudou?');
    const anterior = fs.existsSync(VERSAO) ? JSON.parse(fs.readFileSync(VERSAO, 'utf8')) : {};
    if (!process.argv.includes('--forcar') && anterior.url === link.url) {
        console.log(`Buscador sem versão nova (${link.arquivo}); nada a fazer.`);
        return;
    }
    fs.mkdirSync(CACHE, { recursive: true });
    const destino = path.join(CACHE, link.arquivo);
    console.log(`Baixando ${link.arquivo}...`);
    const d = await fetch(link.url, { headers: CABECALHOS });
    if (!d.ok) throw new Error(`Download do buscador: HTTP ${d.status}`);
    await pipeline(Readable.fromWeb(d.body), fs.createWriteStream(destino));
    const robo = spawnSync(process.execPath, [path.join(__dirname, 'bradesco-clinicas.cjs'), destino], { stdio: 'inherit' });
    if (robo.status !== 0) throw new Error(`bradesco-clinicas.cjs terminou com código ${robo.status}`);
    fs.mkdirSync(path.dirname(VERSAO), { recursive: true });
    fs.writeFileSync(VERSAO, JSON.stringify({ arquivo: link.arquivo, url: link.url, processadoEm: new Date().toISOString() }, null, 1));
}

if (require.main === module) main().catch(e => { console.error('ERRO:', e.message); process.exit(1); });
module.exports = { linkDoBuscador };
