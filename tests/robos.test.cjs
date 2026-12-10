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
        amil: [...['2026-11-30', '2026-12-14'].flatMap(d => arquivos(d).map(s => 'amil_27UFs' + s)), 'notas.txt'],
        hapvida: [...arquivos('2026-12-14').map(s => 'hapvida_ans' + s), ...arquivos('2026-12-14').map(s => 'hapvida_completa' + s)]
    });
    assert.deepEqual(apagar.sort(), arquivos('2026-11-30').map(s => 'amil/amil_27UFs' + s).sort());
    assert.deepEqual(coletas.map(c => [c.prefixo, c.data, c.modo]), [
        ['amil_27UFs', '2026-12-14', 'atualizar'], ['hapvida_ans', '2026-12-14', 'base'], ['hapvida_completa', '2026-12-14', 'atualizar']]);
    assert.equal(coletas[0].json, 'amil/amil_27UFs_2026-12-14.json');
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
