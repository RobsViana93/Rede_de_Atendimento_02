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
