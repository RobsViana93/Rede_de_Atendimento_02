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
