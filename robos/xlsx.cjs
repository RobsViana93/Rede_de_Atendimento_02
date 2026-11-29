// Gera um .xlsx mínimo (uma aba, texto inline) sem dependências.
'use strict';
const zlib = require('zlib');

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const coluna = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };

function zip(arquivos) {
    const locais = [], centrais = [];
    let offset = 0;
    for (const [nome, conteudo] of Object.entries(arquivos)) {
        const dados = Buffer.from(conteudo, 'utf8'), comprimido = zlib.deflateRawSync(dados);
        const nomeBuf = Buffer.from(nome, 'utf8'), crc = zlib.crc32(dados);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
        local.writeUInt16LE(8, 8); local.writeUInt32LE(crc, 14); local.writeUInt32LE(comprimido.length, 18);
        local.writeUInt32LE(dados.length, 22); local.writeUInt16LE(nomeBuf.length, 26);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
        central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(8, 10); central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(comprimido.length, 20); central.writeUInt32LE(dados.length, 24);
        central.writeUInt16LE(nomeBuf.length, 28); central.writeUInt32LE(offset, 42);
        locais.push(local, nomeBuf, comprimido); centrais.push(central, nomeBuf);
        offset += 30 + nomeBuf.length + comprimido.length;
    }
    const tamCentral = centrais.reduce((t, b) => t + b.length, 0), fim = Buffer.alloc(22);
    const n = Object.keys(arquivos).length;
    fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(n, 8); fim.writeUInt16LE(n, 10);
    fim.writeUInt32LE(tamCentral, 12); fim.writeUInt32LE(offset, 16);
    return Buffer.concat([...locais, ...centrais, fim]);
}

function gerarXlsx(aba, cabecalhos, linhas) {
    const celula = (v, c, r) => `<c r="${coluna(c)}${r}" t="inlineStr"><is><t xml:space="preserve">${esc(v ?? '')}</t></is></c>`;
    const rows = [cabecalhos, ...linhas.map(l => cabecalhos.map(h => l[h]))]
        .map((vals, r) => `<row r="${r + 1}">${vals.map((v, c) => celula(v, c, r + 1)).join('')}</row>`).join('');
    const ns = 'http://schemas.openxmlformats.org';
    return zip({
        '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
        '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
        'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="${esc(aba)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
        'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
        'xl/worksheets/sheet1.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`
    });
}

module.exports = { gerarXlsx };
