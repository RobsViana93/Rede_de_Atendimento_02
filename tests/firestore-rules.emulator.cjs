// Requires Firebase's local emulator. Never falls back to production.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const project = 'demo-rede-tests';
const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host || !/^127\.0\.0\.1:\d+$/.test(host)) {
    throw new Error('Execute via emulators:exec com FIRESTORE_EMULATOR_HOST local.');
}
const base = `http://${host}/v1/projects/${project}/databases/(default)/documents`;
const valido = () => ({ nome: 'Hospital Teste', estado: 'SP', cidade: 'São Paulo',
    tipo: 'hospital', operadoras: ['amil'], modalidades: '', planos: '' });
function token(provider = 'password', uid = 'usuario-teste') {
    const now = Math.floor(Date.now() / 1000);
    const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
    return encode({ alg: 'none', typ: 'JWT' }) + '.' + encode({
        iss: `https://securetoken.google.com/${project}`, aud: project,
        sub: uid, user_id: uid, iat: now, exp: now + 3600, auth_time: now,
        firebase: { sign_in_provider: provider, identities: {} }
    }) + '.';
}
function valor(v) {
    if (typeof v === 'string') return { stringValue: v };
    if (typeof v === 'number') return { integerValue: String(v) };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(valor) } };
    if (v === null) return { nullValue: null };
    return { mapValue: { fields: campos(v) } };
}
function campos(obj) { return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, valor(v)])); }
async function pedido(method, path, dados, auth) {
    return fetch(`${base}/${path}`, {
        method, headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
        body: dados === undefined ? undefined : JSON.stringify({ fields: campos(dados) }),
        signal: AbortSignal.timeout(15000)
    });
}
// Grava com um campo de hora do servidor (serverTimestamp), exigido pelas regras de histórico e reportes.
async function comHora(path, dados, campoHora, auth) {
    const nome = `projects/${project}/databases/(default)/documents/${path}`;
    return fetch(`${base.replace(/\/documents$/, '')}/documents:commit`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
        body: JSON.stringify({ writes: [{ update: { name: nome, fields: campos(dados) },
            updateTransforms: [{ fieldPath: campoHora, setToServerValue: 'REQUEST_TIME' }] }] }),
        signal: AbortSignal.timeout(15000)
    });
}
async function resultado(response, status) {
    const text = await response.text();
    assert.equal(response.status, status, text);
}
before(async () => {
    const reset = await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`,
        { method: 'DELETE', signal: AbortSignal.timeout(15000) });
    assert.equal(reset.status, 200);
    await resultado(await pedido('PATCH', 'hospitais/publico', valido(), 'owner'), 200);
    await resultado(await pedido('PATCH', 'admins/usuario-teste', { nome: 'Equipe' }, 'owner'), 200);
});
test('conta email/senha fora de admins não escreve; admins só lê o próprio documento', async () => {
    const outro = token('password', 'sem-papel');
    await resultado(await pedido('PATCH', 'hospitais/sem-papel', valido(), outro), 403);
    await resultado(await pedido('PATCH', 'publicacao/pendente', { desde: 'x' }, outro), 403);
    await resultado(await pedido('GET', 'admins/usuario-teste', undefined, token()), 200);
    await resultado(await pedido('GET', 'admins/usuario-teste', undefined, outro), 403);
    await resultado(await pedido('GET', 'admins/usuario-teste'), 403);
    await resultado(await pedido('PATCH', 'admins/sem-papel', { nome: 'x' }, outro), 403);
    await resultado(await pedido('PATCH', 'admins/novo', { nome: 'x' }, token()), 403);
});
test('histórico: só admin cria com a própria conta e hora do servidor; ninguém altera', async () => {
    const reg = { uid: 'usuario-teste', email: 'a@b.c', acao: 'atualizacao-rede', operadora: 'amil', ufs: 'RJ,SP',
        incluidos: 3, alterados: 2, removidos: 1 };
    await resultado(await comHora('historico/h1', reg, 'quando', token()), 200);
    await resultado(await pedido('GET', 'historico', undefined, token()), 200);
    await resultado(await pedido('GET', 'historico/h1'), 403);
    await resultado(await pedido('GET', 'historico/h1', undefined, token('password', 'sem-papel')), 403);
    await resultado(await comHora('historico/h2', reg, 'quando', token('password', 'sem-papel')), 403);
    await resultado(await comHora('historico/h3', { ...reg, uid: 'outra-pessoa' }, 'quando', token()), 403);
    await resultado(await comHora('historico/h4', { ...reg, acao: 'apagar-tudo' }, 'quando', token()), 403);
    await resultado(await comHora('historico/h5', { ...reg, incluidos: -1 }, 'quando', token()), 403);
    await resultado(await pedido('PATCH', 'historico/h6', { ...reg, quando: '2026-01-01' }, token()), 403);
    await resultado(await comHora('historico/h1', { ...reg, incluidos: 0 }, 'quando', token()), 403);
    await resultado(await pedido('DELETE', 'historico/h1', undefined, token()), 403);
});
test('reportes: qualquer visitante cria aberto; só admin lê e marca resolvido', async () => {
    const rep = { hospitalId: 'publico', nome: 'Hospital Teste', mensagem: 'Não atende mais o plano', status: 'aberto' };
    await resultado(await comHora('reportes/r1', rep, 'criadoEm'), 200);
    await resultado(await comHora('reportes/r2', { ...rep, contato: 'x@y.z' }, 'criadoEm'), 200);
    for (const [i, invalido] of [{ status: 'resolvido' }, { mensagem: 'oi' }, { mensagem: 'a'.repeat(1001) },
        { contato: 'a'.repeat(201) }, { extra: 'x' }, { hospitalId: '' }].entries()) {
        await resultado(await comHora('reportes/inv-' + i, { ...rep, ...invalido }, 'criadoEm'), 403);
    }
    await resultado(await pedido('PATCH', 'reportes/sem-hora', { ...rep, criadoEm: '2026-01-01' }), 403);
    await resultado(await pedido('GET', 'reportes/r1'), 403);
    await resultado(await pedido('GET', 'reportes', undefined, token()), 200);
    await resultado(await pedido('PATCH', 'reportes/r1?updateMask.fieldPaths=status', { status: 'resolvido' }), 403);
    await resultado(await pedido('PATCH', 'reportes/r1?updateMask.fieldPaths=mensagem', { mensagem: 'trocada pelo admin' }, token()), 403);
    await resultado(await pedido('PATCH', 'reportes/r1?updateMask.fieldPaths=status', { status: 'resolvido' }, token()), 200);
    await resultado(await pedido('DELETE', 'reportes/r2'), 403);
    await resultado(await pedido('DELETE', 'reportes/r2', undefined, token()), 200);
});
test('leitura pública de documento e listagem da coleção', async () => {
    await resultado(await pedido('GET', 'hospitais/publico'), 200);
    await resultado(await pedido('GET', 'hospitais'), 200);
});
test('escrita sem autenticação e com provedor anônimo é negada', async () => {
    await resultado(await pedido('PATCH', 'hospitais/sem-login', valido()), 403);
    await resultado(await pedido('PATCH', 'hospitais/anonimo', valido(), token('anonymous')), 403);
});
test('conta email/senha pode criar, atualizar e excluir', async () => {
    await resultado(await pedido('PATCH', 'hospitais/administrador', valido(), token()), 200);
    await resultado(await pedido('PATCH', 'hospitais/administrador', { ...valido(), nome: 'Atualizado' }, token()), 200);
    await resultado(await pedido('DELETE', 'hospitais/administrador', undefined, token()), 200);
});
test('Google, custom token e outros provedores não escrevem', async () => {
    for (const provider of ['google.com', 'custom', 'phone']) {
        await resultado(await pedido('PATCH', 'hospitais/provedor-' + provider, valido(), token(provider)), 403);
    }
});
test('campos obrigatórios ausentes são negados', async () => {
    for (const campo of ['nome', 'estado', 'cidade', 'tipo', 'operadoras']) {
        const dados = valido(); delete dados[campo];
        await resultado(await pedido('PATCH', 'hospitais/falta-' + campo, dados, token()), 403);
    }
});
test('UF, tipo, operadora e tipos de campos inválidos são negados', async () => {
    const casos = [ { estado: 'ZZ' }, { estado: 'sp' }, { tipo: 'farmacia' },
        { operadoras: ['unimed'] }, { operadoras: [] }, { operadoras: 'amil' },
        { nome: 123 }, { nome: '' }, { cidade: 123 }, { cidade: '' },
        { modalidades: 123 }, { planos: null }, { razaoSocial: 123 }, { extra: 'campo não previsto' } ];
    for (const [i, invalido] of casos.entries()) {
        await resultado(await pedido('PATCH', 'hospitais/invalido-' + i, { ...valido(), ...invalido }, token()), 403);
    }
});
test('limites de texto rejeitam excesso e aceitam valores de fronteira', async () => {
    for (const [campo, limite] of [['nome', 300], ['cidade', 300], ['modalidades', 10000], ['planos', 10000], ['razaoSocial', 300]]) {
        await resultado(await pedido('PATCH', 'hospitais/limite-' + campo, { ...valido(), [campo]: 'a'.repeat(limite) }, token()), 200);
        await resultado(await pedido('PATCH', 'hospitais/excesso-' + campo, { ...valido(), [campo]: 'a'.repeat(limite + 1) }, token()), 403);
    }
});
test('campos opcionais ausentes são aceitos', async () => {
    const dados = valido(); delete dados.modalidades; delete dados.planos;
    await resultado(await pedido('PATCH', 'hospitais/opcionais', dados, token()), 200);
});
test('documento legado inválido é legível e pode ser excluído, mas não regravado inválido', async () => {
    const legado = { nome: 'Legado', estado: 'sp' };
    await resultado(await pedido('PATCH', 'hospitais/legado', legado, 'owner'), 200);
    await resultado(await pedido('GET', 'hospitais/legado'), 200);
    await resultado(await pedido('PATCH', 'hospitais/legado', legado, token()), 403);
    await resultado(await pedido('DELETE', 'hospitais/legado'), 403);
    await resultado(await pedido('DELETE', 'hospitais/legado', undefined, token()), 200);
});
test('outras coleções negam leitura e escrita mesmo com email/senha', async () => {
    await resultado(await pedido('PATCH', 'privado/documento', { segredo: 'teste' }, 'owner'), 200);
    await resultado(await pedido('GET', 'privado/documento'), 403);
    await resultado(await pedido('GET', 'privado/documento', undefined, token()), 403);
    await resultado(await pedido('PATCH', 'privado/outro', valido(), token()), 403);
});
test('publicação: leitura pública e gravação só pelo admin com formato válido', async () => {
    const meta = { versao: 'v1', partes: 1, total: 1, atualizadoEm: '2026-11-29T12:00:00.000Z' };
    const parte = { versao: 'v1', indice: 0, dados: '{"formato":1,"d":[],"r":[]}' };
    await resultado(await pedido('PATCH', 'publicacao/meta', meta, token()), 200);
    await resultado(await pedido('PATCH', 'publicacao/meta', { ...meta, operadoras: { amil: meta.atualizadoEm } }, token()), 200);
    await resultado(await pedido('PATCH', 'publicacao/meta', { ...meta, operadoras: 'amil' }, token()), 403);
    await resultado(await pedido('PATCH', 'publicacao/parte-0', parte, token()), 200);
    await resultado(await pedido('GET', 'publicacao/meta'), 200);
    await resultado(await pedido('GET', 'publicacao/parte-0'), 200);
    await resultado(await pedido('PATCH', 'publicacao/meta', meta), 403);
    await resultado(await pedido('PATCH', 'publicacao/parte-1', parte, token('anonymous')), 403);
    for (const [id, dados] of [['meta', { ...meta, extra: 'x' }], ['meta', { ...meta, partes: 0 }], ['meta', { ...meta, total: 'um' }],
        ['parte-0', { ...parte, dados: 123 }], ['parte-0', { versao: 'v1', dados: 'x' }], ['outro', meta], ['parte-x', parte]]) {
        await resultado(await pedido('PATCH', 'publicacao/' + id, dados, token()), 403);
    }
    await resultado(await pedido('PATCH', 'publicacao/pendente', { desde: '2026-11-30T12:00:00.000Z' }, token()), 200);
    await resultado(await pedido('PATCH', 'publicacao/pendente', { desde: '2026-11-30T12:00:00.000Z' }), 403);
    await resultado(await pedido('PATCH', 'publicacao/pendente', { desde: 123 }, token()), 403);
    await resultado(await pedido('PATCH', 'publicacao/pendente', { desde: 'x', extra: 1 }, token()), 403);
    await resultado(await pedido('DELETE', 'publicacao/pendente', undefined, token()), 200);
    await resultado(await pedido('DELETE', 'publicacao/parte-0'), 403);
    await resultado(await pedido('DELETE', 'publicacao/parte-0', undefined, token()), 200);
});

test('métricas: visitante soma contadores fixos com teto; só admin lê', async () => {
    await resultado(await pedido('PATCH', 'metricas/2026-12-11', { visitas: 1, buscas: 2, 'op_amil-selecionada': 1, uf_SP: 1 }), 200);
    await resultado(await pedido('PATCH', 'metricas/2026-12-11', { visitas: 3, buscas: 2, 'op_amil-selecionada': 1, uf_SP: 1 }), 200);
    for (const [i, dados] of [{ visitas: 100, buscas: 2, 'op_amil-selecionada': 1, uf_SP: 1 }, { visitas: 2, buscas: 2, 'op_amil-selecionada': 1, uf_SP: 1 },
        { visitas: 3, buscas: 2, 'op_amil-selecionada': 1, uf_SP: 1, inventado: 1 }, { visitas: 3, buscas: 'x', 'op_amil-selecionada': 1, uf_SP: 1 }].entries()) {
        await resultado(await pedido('PATCH', 'metricas/2026-12-11', dados), 403);
    }
    await resultado(await pedido('PATCH', 'metricas/2026-12-12', { visitas: 51 }), 403);
    await resultado(await pedido('PATCH', 'metricas/2026-12-12', { uf_ZZ: 1 }), 403);
    await resultado(await pedido('PATCH', 'metricas/qualquer', { visitas: 1 }), 403);
    await resultado(await pedido('GET', 'metricas/2026-12-11'), 403);
    await resultado(await pedido('GET', 'metricas/2026-12-11', undefined, token()), 200);
    await resultado(await pedido('DELETE', 'metricas/2026-12-11'), 403);
});
test('termos buscados: só letras, id coerente, soma de até 5; só admin lê', async () => {
    const t = { mes: '2026-12', termo: 'sao raimundo', total: 2, semResultado: 1 };
    await resultado(await pedido('PATCH', 'metricas_termos/2026-12__sao raimundo', t), 200);
    await resultado(await pedido('PATCH', 'metricas_termos/2026-12__sao raimundo', { ...t, total: 4, semResultado: 1 }), 200);
    await resultado(await pedido('PATCH', 'metricas_termos/2026-12__sao raimundo', { ...t, total: 20, semResultado: 1 }), 403);
    await resultado(await pedido('PATCH', 'metricas_termos/2026-12__sao raimundo', { ...t, termo: 'outro termo', total: 5 }), 403);
    await resultado(await pedido('PATCH', 'metricas_termos/2026-12__cpf 123', { ...t, termo: 'cpf 123' }), 403);
    await resultado(await pedido('PATCH', 'metricas_termos/2026-12__outro', t), 403);
    await resultado(await pedido('PATCH', 'metricas_termos/2026-12__novo termo', { ...t, termo: 'novo termo', total: 1, semResultado: 2 }), 403);
    await resultado(await pedido('GET', 'metricas_termos/2026-12__sao raimundo'), 403);
    await resultado(await pedido('GET', 'metricas_termos/2026-12__sao raimundo', undefined, token()), 200);
});

test('métricas: até 12 chaves por gravação cabem no limite de expressões; 13 são recusadas', async () => {
    const chaves = require('../rede-data.js').CHAVES_METRICAS;
    const com = (n, v) => Object.fromEntries(chaves.slice(-n).map(k => [k, v]));
    await resultado(await pedido('PATCH', 'metricas/2026-12-13', com(12, 50)), 200);
    await resultado(await pedido('PATCH', 'metricas/2026-12-13', com(12, 100)), 200);
    await resultado(await pedido('PATCH', 'metricas/2026-12-14', com(13, 1)), 403);
});
