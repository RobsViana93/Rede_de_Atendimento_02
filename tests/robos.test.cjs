const test = require('node:test');
const assert = require('node:assert/strict');
const { rotulos } = require('../robos/sulamerica.cjs');

test('SulAmérica: nomes de planos da ANS viram os rótulos usados no portal', () => {
    assert.deepEqual(rotulos('EXATO EMPRESARIAL/PME TRAD.10 HO QP'), ['Exato Apt']);
    assert.deepEqual(rotulos('Exato Adesão AHO QC COP'), ['Exato Enf']);
    assert.deepEqual(rotulos('CLASSICO VITAL ADESAO QC'), ['Classico Vital Enf']);
    assert.deepEqual(rotulos('CLASSICO EMPRESARIAL/PME TRAD.10 HO QP'), ['Classico Vital Enf', 'Classico 100 Enf']);
    assert.deepEqual(rotulos('ESPECIAL MAIS PME/EMPRESARIAL TRAD.23 AHO QP C RM'), ['Especial Mais Apt']);
    assert.deepEqual(rotulos('ESP MAIS VITAL ADESAO QP'), ['Esp. Mais Vital Apt']);
    assert.deepEqual(rotulos('ESPECIAL 100 EMPRESARIAL/PME TRAD.23 HO QP RM R1'), ['Especial 100 Apt']);
    assert.deepEqual(rotulos('EXECUTIVO/MAXIMO ADMINISTRADO TRAD AHO QP'), ['Executivo Apt']);
    assert.deepEqual(rotulos('PRESTIGE PME TRAD.23 AHO QP C'), ['Prestige Apt']);
    assert.deepEqual(rotulos('DIRETO NACIONAL PME/EMPRESARIAL TRAD.23 AHO QCCOP C RM'), ['Direto Nacional Enf']);
    assert.deepEqual(rotulos('PLENO I PARANA'), []);
});

test('Hapvida: cidade/UF do endereço livre, tipo da unidade e mesmo hospital da ANS', () => {
    const { localizar, tipoDaUnidade, mesmoHospital, palavras } = require('../robos/hapvida-unidades.cjs');
    const m = (uf, ...nomes) => nomes.map(nome => ({ nome, uf, n: palavras(nome) }));
    const porUf = { SP: m('SP', 'São Paulo', 'Mogi das Cruzes', 'São Bernardo do Campo', 'Osasco', 'Jundiaí'),
        MG: m('MG', 'Belo Horizonte', 'Poços de Caldas'), CE: m('CE', 'Fortaleza'), RJ: m('RJ', 'Rio de Janeiro') };
    assert.deepEqual(localizar('Rua Santana, 300 - Jardim Santista - Mogi das Cruzes/SP', [], porUf), { cidade: 'Mogi das Cruzes', uf: 'SP' });
    assert.deepEqual(localizar('Rua Benedito Montenegro, 52 - Centro - São Bernardo do Campo(SP)', [], porUf), { cidade: 'São Bernardo do Campo', uf: 'SP' });
    assert.deepEqual(localizar('Rua Paracatu, 724 - Santo Agostinho, Belo Horizonte – MG', [], porUf), { cidade: 'Belo Horizonte', uf: 'MG' });
    assert.deepEqual(localizar('Rua São Paulo, 10 - Centro, Belo Horizonte - MG', [], porUf), { cidade: 'Belo Horizonte', uf: 'MG' });
    assert.deepEqual(localizar('Rua Loefgren, 1570 - Santa Cruz, São Paulo', [], porUf), { cidade: 'São Paulo', uf: 'SP' });
    assert.deepEqual(localizar('Av. Santos Dumont, 1000 - Aldeota', [{ uf: 'CE', nome: 'Fortaleza' }], porUf), { cidade: 'Fortaleza', uf: 'CE' });
    assert.equal(localizar('Praça Pádua Dias, 30 - Tatuapé - CEP: 03067-050', [], porUf), null);
    assert.equal(tipoDaUnidade(['Imagem e Diagnóstico'], 'NotreLabs Osasco'), 'laboratorio');
    assert.equal(tipoDaUnidade(['Hospitais'], 'Hospital Lifecenter Ambulatório'), 'clinica');
    assert.equal(tipoDaUnidade(['Hospitais'], 'Diagnóstico do Hospital Vera Cruz'), 'laboratorio');
    assert.equal(tipoDaUnidade(['Hospitais', 'Atendimento 24h'], 'Hospital Rio Negro'), 'hospital');
    assert.equal(tipoDaUnidade([], 'Qualivida Americana'), 'clinica');
    const h = (Nome, Cidade, razao = '') => ({ Nome, Cidade, 'Razão Social': razao });
    assert.ok(mesmoHospital('Hospital Ônix Batel', h('HOSPITAL ONIX', 'Curitiba')));
    assert.ok(mesmoHospital('Hospital Netto Campelo', h('HOSPITAL NETTO CAMPELLO DE SERTAOZINHO', 'Sertaozinho')));
    assert.ok(mesmoHospital('Hospital São Bernardo', h('HOSPITAL SAO BERNARDO', 'Sao Bernardo do Campo')));
    assert.ok(mesmoHospital('Clínica Joaquim Távora', h('HAPCLINICA JOAQUIM TAVORA', 'Fortaleza'), true));
    assert.ok(!mesmoHospital('Clínica Alagoinhas', h('HCA', 'Alagoinhas', 'HOSPITAL DE ALAGOINHAS LTDA'), true));
    assert.ok(!mesmoHospital('Hapvida Diagnóstico Sumaré', h('CAPS II ORQUIDEA SUMARE', 'Sumare'), true));
    assert.ok(!mesmoHospital('Clínica Campinense', h('COCAN COOPERATIVA CAMPINENSE DOS ANESTESISTAS', 'Campina Grande'), true));
});

test('manifesto: última coleta por prefixo, apaga as antigas e marca a base da Hapvida', () => {
    const { planejar, resumir } = require('../robos/manifesto.cjs');
    const arquivos = d => [`_${d}.json`, `_${d}.xlsx`, `_${d}_relatorio.txt`];
    const { coletas, apagar } = planejar({
        amil: [...['2026-11-30', '2026-12-14'].flatMap(d => arquivos(d).map(s => 'amil_ans' + s)), 'notas.txt',
            ...arquivos('2026-12-10').map(s => 'amil_27UFs' + s), ...arquivos('2026-11-28').map(s => 'amil_RJ' + s)],
        hapvida: [...arquivos('2026-12-14').map(s => 'hapvida_ans' + s), ...arquivos('2026-12-14').map(s => 'hapvida_completa' + s)]
    });
    assert.deepEqual(apagar.sort(), [...arquivos('2026-11-30').map(s => 'amil/amil_ans' + s),
        ...arquivos('2026-12-10').map(s => 'amil/amil_27UFs' + s), ...arquivos('2026-11-28').map(s => 'amil/amil_RJ' + s)].sort());
    assert.deepEqual(coletas.map(c => [c.prefixo, c.data, c.modo]), [
        ['amil_ans', '2026-12-14', 'atualizar'], ['hapvida_ans', '2026-12-14', 'base'], ['hapvida_completa', '2026-12-14', 'atualizar']]);
    assert.equal(coletas[0].json, 'amil/amil_ans_2026-12-14.json');
    const r = resumir('Total: 1520 prestadores — coleta de 2026-12-14\n\nComparação com x.json: 3 entraram, 2 saíram, 1 mudaram\n  + A\nALERTA: muitos sumiram.');
    assert.deepEqual(r, { total: 1520, comparacao: 'Comparação com x.json: 3 entraram, 2 saíram, 1 mudaram', alerta: 'ALERTA: muitos sumiram.' });
});

test('lerPortal lê a cópia publicada (poucas leituras) e cai para a coleção se ela estiver defasada', async () => {
    const RedeData = require('../rede-data.js');
    const { lerPortal } = require('../robos/comum.cjs');
    const [parte] = RedeData.montarPublicacao([
        { id: 'a', nome: 'Hospital A', estado: 'RJ', cidade: 'Rio', tipo: 'hospital', operadoras: ['sulamerica'], modalidades: 'PS', planos: 'Exato' },
        { id: 'b', nome: 'Hospital B', estado: 'SP', cidade: 'Santos', tipo: 'hospital', operadoras: ['amil'], modalidades: '', planos: '' }]);
    const docs = { meta: { versao: { stringValue: 'v1' }, partes: { integerValue: '1' } },
        'parte-0': { versao: { stringValue: 'v1' }, dados: { stringValue: parte } } };
    const pedidos = [];
    const original = global.fetch;
    global.fetch = async (url, opcoes) => {
        pedidos.push(url);
        if (opcoes && opcoes.method === 'POST') return { ok: true, json: async () => [] };
        const id = url.split('/publicacao/')[1];
        return docs[id] ? { ok: true, status: 200, json: async () => ({ fields: docs[id] }) } : { ok: false, status: 404 };
    };
    try {
        const lista = await lerPortal('sulamerica');
        assert.deepEqual(lista.map(r => [r.nome, r.estado, r.planos]), [['Hospital A', 'RJ', 'Exato']]);
        assert.equal(pedidos.length, 3);
        assert.match(pedidos[0], /projects\/rede-de-atendimento-saude\//);
        docs.pendente = { desde: { stringValue: 'x' } };
        pedidos.length = 0;
        assert.deepEqual(await lerPortal('sulamerica'), []);
        assert.ok(pedidos.some(u => u.endsWith(':runQuery')));
    } finally { global.fetch = original; }
});

test('Bradesco: UF de cada PDF, link do buscador e cidade separada do bairro', () => {
    const { ufDoArquivo, linksDosPdfs, montarLinhas, separarCidade } = require('../robos/bradesco-laboratorios.cjs');
    const { linkDoBuscador } = require('../robos/bradesco-buscador.cjs');
    assert.deepEqual(['CE.pdf', 'SADT_BA2.pdf', 'PR - SADT.pdf', 'Lista de laboratórios - RJ.pdf', 'REGIONAL GO I - Laboratórios.pdf',
        'REGIONAL NOSP - Laboratórios.pdf', 'RIO+ - Laboratórios.pdf', 'SAO PAULO+ - Laboratórios.pdf', 'manual.pdf'].map(ufDoArquivo),
        ['CE', 'BA', 'PR', 'RJ', 'GO', 'SP', 'RJ', 'SP', null]);
    const html = '<a href="/wcm/connect/abc/CE.pdf?MOD=AJPERES&amp;CACHEID=1">CE</a><a href="/wcm/connect/abc/CE.pdf?MOD=AJPERES&amp;CACHEID=1">de novo</a>' +
        '<a href="/wcm/connect/x/buscador-gr-set_26.xlsb?MOD=AJPERES&amp;CACHEID=9">buscador</a>';
    const pdfs = linksDosPdfs(html);
    assert.equal(pdfs.length, 1);
    assert.equal(pdfs[0].url, 'https://www.bradescoseguros.com.br/wcm/connect/abc/CE.pdf?MOD=AJPERES&CACHEID=1');
    assert.deepEqual(linkDoBuscador(html), { arquivo: 'buscador-gr-set_26.xlsb',
        url: 'https://www.bradescoseguros.com.br/wcm/connect/x/buscador-gr-set_26.xlsb?MOD=AJPERES&CACHEID=9' });
    const ibge = { 'MS|AGUA CLARA': 'Água Clara', 'MS|CAMPO GRANDE': 'Campo Grande' };
    const existe = (uf, c) => ibge[uf + '|' + c.toUpperCase()] || null;
    assert.equal(separarCidade('MS', 'AGUA CLARA JARDIM NOVA AGUA CLARA', existe), 'Água Clara');
    assert.equal(separarCidade('MS', 'DOURADOS', existe), null);
    const { linhas, fora } = montarLinhas([
        { uf: 'MS', registros: [{ cidade: 'CAMPO GRANDE VILA X', nome: 'LAB ALFA', planos: ['FLEX', 'PREMIUM'] },
            { cidade: 'CAMPO GRANDE', nome: 'HOSPITAL BETA', planos: ['PREMIUM'] }] },
        { uf: 'MS', registros: [{ cidade: 'CAMPO GRANDE', nome: 'LAB ALFA', planos: ['REGIONAL NOSP'] }] }
    ], (uf, c) => c, existe);
    assert.deepEqual(linhas.map(l => [l.Nome, l.Cidade, l.Tipo, l.Planos, l.Modalidades]), [
        ['LAB ALFA', 'Campo Grande', 'laboratorio', 'Nacional Flex, Premium, Regional NOSP', 'Exames laboratoriais e de diagnóstico (SADT)']]);
    assert.equal(fora.size, 1);
});

test('Bradesco: laboratórios com nome de pessoa física ficam de fora', () => {
    const { montarLinhas } = require('../robos/bradesco-laboratorios.cjs');
    const nomes = ['DR. JOAO SILVA', 'MARIA DAS GRACAS SANTOS', 'MARIA CLINICA DA MULHER', 'SERGIO FRANCO - TIJUCA', 'CITOLAB'];
    const { linhas, pessoas } = montarLinhas([{ uf: 'RJ', registros: nomes.map(nome => ({ cidade: 'RIO', nome, planos: ['PREMIUM'] })) }],
        (uf, c) => c);
    assert.deepEqual(linhas.map(l => l.Nome).sort(), ['CITOLAB', 'MARIA CLINICA DA MULHER', 'SERGIO FRANCO - TIJUCA']);
    assert.equal(pessoas.size, 2);
    const { nomeDePessoa } = require('../robos/comum.cjs');
    assert.deepEqual(['MARIA DANIELE DE SOUZA PEREIRA', 'DIOGO VARELA MAIA', 'CLINICA LIV', 'HOSPITAL SAO CAMILO'].map(n => nomeDePessoa(n)), [true, true, false, false]);
});

test('SulAmérica: a coleta de hospitais não leva nem remove os laboratórios das lâminas', () => {
    const RedeData = require('../rede-data.js');
    const { redeHospitalar } = require('../robos/sulamerica.cjs');
    const reg = (id, nome, tipo, modalidades) => ({ id, nome, estado: 'RJ', cidade: 'Niterói', tipo, operadoras: ['sulamerica'], modalidades, planos: 'Exato Apt' });
    const existentes = [reg('h1', 'Hospital A', 'hospital', 'Hospital Geral'), reg('h2', 'Hospital Saiu', 'hospital', 'Hospital Geral'),
        reg('l1', 'Lab A', 'laboratorio', RedeData.MODALIDADE_SADT), reg('l2', 'Clínica B', 'clinica', RedeData.MODALIDADE_SADT)];
    assert.deepEqual(redeHospitalar(existentes).map(r => r.id), ['h1', 'h2']);
    // Hospital novo da ANS deixa a planilha com duas origens (outra + ans).
    const planilha = [reg('', 'Hospital A', 'hospital', 'Hospital Geral'), reg('', 'Hospital Novo', 'hospital', 'Assistência Hospitalar')];
    const p = RedeData.calcularAtualizacao(existentes, planilha, 'sulamerica');
    assert.deepEqual([p.novos.map(r => r.nome), p.removidos.map(e => e.id), p.preservados], [['Hospital Novo'], ['h2'], 2]);
});

test('atualizar a rede: laboratórios dos PDFs são uma terceira origem', () => {
    const RedeData = require('../rede-data.js');
    const reg = (id, nome, modalidades) => ({ id, nome, estado: 'MS', cidade: 'Campo Grande', tipo: 'clinica', operadoras: ['bradesco'], modalidades, planos: 'Premium' });
    const existentes = [reg('h', 'Hospital', 'Assistência Hospitalar'), reg('c', 'Clínica', 'Cardiologia'),
        reg('l1', 'Lab Antigo', RedeData.MODALIDADE_SADT), reg('l2', 'Lab Mantido', RedeData.MODALIDADE_SADT)];
    const planilha = ['Lab Mantido', 'Lab Novo', 'Clínica'].map(nome => ({ nome, estado: 'MS', cidade: 'Campo Grande', tipo: 'laboratorio',
        operadoras: ['bradesco'], modalidades: RedeData.MODALIDADE_SADT, planos: 'Premium' }));
    const p = RedeData.calcularAtualizacao(existentes, planilha, 'bradesco');
    assert.deepEqual(p.removidos.map(e => e.id), ['l1']);
    assert.deepEqual(p.novos.map(r => r.nome), ['Lab Novo']);
    assert.equal(p.preservados, 2);
    assert.equal(p.jaNaOutraOrigem, 1);
});

test('kitcorretor: planos por coluna, variantes, hospitais, pessoas e cidades inválidas', () => {
    const { montarLinhas } = require('../robos/kitcorretor.cjs');
    const existe = (uf, c) => ({ SANTOS: 'Santos', 'SAO PAULO': 'São Paulo' })[c] || null;
    const S = '<svg></svg>', N = '<i class="fa fa-times"></i>';
    const l = (nome, cidade, ...celulas) => [nome, 'SP E INTERIOR', 'R', cidade, ...celulas, '1'];
    const amil = montarLinhas('amil', 'SP', {
        planos: { bronze: ['Bronze X', 'Bronze SP', 'Bronze SP Mais'], prata: ['Prata II', 'Prata'], ouro: ['Ouro', 'Ouro II'], platinum: ['Platinum', 'Platinum Mais', 'Platinum R1'] },
        hospitais: { prata: [l('CASA DE SAUDE Z', 'SANTOS', 'H - PS', 'H')] },
        laboratorios: {
            bronze: [l('LAB A', 'SANTOS', '', '', S), l('LAB B', 'SANTOS', '', S, S)],
            prata: [l('LAB A', 'SANTOS', S, S), l('LAB B', 'SANTOS', '', S), l('CASA DE SAUDE Z', 'SANTOS', S, S), l('HOSPITAL Y', 'SANTOS', S, S),
                l('MARIA DA SILVA', 'SANTOS', S, S), l('LAB C', 'REGIÃO METROPOLITANA', S, S)],
            ouro: [l('LAB A', 'SANTOS', S, ''), l('FISIO B', 'SAO PAULO', '', S)],
            platinum: [l('LAB A', 'SANTOS', '', S, '')] }
    }, existe);
    assert.deepEqual(amil.linhas.map(x => [x.Nome, x.Cidade, x.Tipo, x.Modalidades, x.Planos]), [
        ['LAB A', 'Santos', 'laboratorio', 'Clínica/Laboratório', 'Bronze (apenas Bronze SP Mais), Prata, Ouro (exceto Ouro II), Platinum Mais'],
        ['LAB B', 'Santos', 'laboratorio', 'Clínica/Laboratório', 'Bronze, Prata (exceto Prata II)'],
        ['FISIO B', 'São Paulo', 'clinica', 'Clínica/Laboratório', 'Ouro (apenas Ouro II)']]);
    assert.deepEqual([amil.fora.size, amil.pessoas.size, amil.semCidade.size], [2, 1, 1]);

    const planos = { one_black: ['S1500', 'Black I', 'S2500', 'Black II', 'S6500 Black'] };
    const black = montarLinhas('amil-black', 'SP', { planos,
        hospitais: { one_black: [l('HOSPITAL Y', 'SANTOS', 'PS', '', 'H - HCARD*', '', 'H - PS CARD'), l('PA SO S1500', 'SANTOS', 'PA', '', '', '', '')] },
        laboratorios: { one_black: [l('HOSPITAL Y', 'SANTOS', '', S, S, S, S), l('LAB A', 'SANTOS', '', S, N, '', '')] } }, existe);
    assert.deepEqual(black.linhas.map(x => [x.Nome, x.Tipo, x.Modalidades, x.Planos]), [
        ['HOSPITAL Y', 'hospital', 'Hospital Eletivo, Hospital Cardiológico, Pronto Socorro Cardiológico, Clínica/Laboratório', 'Black I, S2500, Black II, S6500 Black'],
        ['LAB A', 'laboratorio', 'Clínica/Laboratório', 'Black I']]);
    assert.throws(() => montarLinhas('amil-black', 'SP', { planos: { one_black: ['Black I'] },
        laboratorios: { one_black: [l('LAB A', 'SANTOS', S, S)] } }, existe), /coluna sem plano/);
});
