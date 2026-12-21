const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../rede-data.js');
const registro = (nome = 'Hospital São João') => ({ nome, cidade: 'São Paulo', estado: 'SP',
    tipo: 'hospital', operadoras: ['amil'], modalidades: '', planos: '' });
const snapshot = rows => ({ docs: rows.map((row, i) => ({ id: String(i), data: () => row })) });

test('normalização, índice preserva todas as duplicatas e escape bloqueia HTML', () => {
    assert.equal(D.chave(registro()), D.chave({ ...registro(' hospital sao joao '), cidade: ' SAO PAULO ' }));
    assert.equal(D.indice([registro(), registro(), registro('Outro')]).get(D.chave(registro())).length, 2);
    assert.equal(D.escaparHTML('<img src=x onerror="x">'), '&lt;img src=x onerror=&quot;x&quot;&gt;');
    assert.notEqual(D.chave({ nome: 'a', cidade: 'b c', estado: 'SP' }), D.chave({ nome: 'a b', cidade: 'c', estado: 'SP' }));
});

test('planilha padroniza aliases, informa linha real e rejeita desconhecidos', () => {
    const row = { Nome: 'Clínica', Cidade: 'São Paulo', Estado: ' sp ', Tipo: 'Clínica',
        Operadoras: 'Sul América, SulAmérica, Amil Selecionada, Liv Saúde' };
    const result = D.processarLinhas([row, { ...row, Nome: 'Clinica', __linha: 5 },
        { ...row, __linha: 8, Operadoras: 'Unimed' }, { ...row, __linha: 10, Estado: 'ZZ' }]);
    assert.equal(result.registros.length, 1);
    assert.deepEqual(result.registros[0].operadoras, ['sulamerica', 'amil-selecionada', 'liv-saude']);
    assert.equal(result.registros[0].tipo, 'clinica');
    assert.deepEqual(result.erros.map(e => e.linha), [8, 10]);
    assert.equal(result.duplicatasInternas[0].linha, 5);
});

test('consulta compartilhada, base vazia em cache e atualização explícita', async () => {
    let chamadas = 0, liberar;
    const repo = D.criarRepositorio({ get: options => {
        assert.equal(options.source, 'server'); chamadas++;
        return new Promise(resolve => { liberar = resolve; });
    } });
    const a = repo.carregar(), b = repo.carregar(true);
    assert.equal(chamadas, 1); liberar(snapshot([]));
    await Promise.all([a, b]); await repo.carregar(); assert.equal(chamadas, 1);
    const c = repo.carregar(true); liberar(snapshot([registro()])); await c;
    assert.equal(chamadas, 2);
    repo.adicionar([{ ...registro('Novo'), id: 'novo' }]);
    assert.equal((await repo.carregar()).length, 2);
    repo.remover(['novo']); assert.equal((await repo.carregar()).length, 1);
    assert.equal(chamadas, 2);
});

test('falha de leitura não é cache vazio e permite tentar novamente', async () => {
    let chamadas = 0;
    const repo = D.criarRepositorio({ get: async () => {
        if (++chamadas === 1) throw Error('quota'); return snapshot([]);
    } });
    await assert.rejects(repo.carregar(), /quota/);
    await repo.carregar(); assert.equal(chamadas, 2);
});

test('mudança de sessão descarta consulta anterior', async () => {
    let liberar;
    const repo = D.criarRepositorio({ get: () => new Promise(r => { liberar = r; }) });
    const consulta = repo.carregar(); repo.limpar(); liberar(snapshot([registro()]));
    await assert.rejects(consulta, /Sessão alterada/);
});

test('500 linhas contra 2000 documentos fazem uma consulta de verificação', async () => {
    let chamadas = 0;
    const repo = D.criarRepositorio({ get: async () => { chamadas++; return snapshot(
        Array.from({ length: 2000 }, (_, i) => registro('Hospital ' + i))); } });
    const indice = D.indice(await repo.carregar(true));
    const duplicatas = Array.from({ length: 500 }, (_, i) => indice.get(D.chave(registro('Hospital ' + i))));
    assert.equal(duplicatas.filter(Boolean).length, 500); assert.equal(chamadas, 1);
});

test('falha após confirmação no servidor retoma IDs do lote incerto sem duplicar', async () => {
    let serial = 0, commits = 0, falhar = true;
    const salvos = new Map(), tamanhos = [], confirmados = [];
    const collection = { doc: () => ({ id: 'doc-' + ++serial }) };
    const db = { batch: () => {
        const itens = [];
        return { set: (ref, dados) => itens.push([ref.id, dados]), commit: async () => {
            commits++; tamanhos.push(itens.length); itens.forEach(([id, dados]) => salvos.set(id, dados));
            if (commits === 2 && falhar) { falhar = false; throw Error('Resposta perdida'); }
        } };
    } };
    const envio = D.criarImportacao(collection, Array.from({ length: 850 }, (_, i) => registro('Hospital ' + i)));
    await assert.rejects(D.enviarImportacao(db, envio, rows => confirmados.push(...rows)), /Resposta perdida/);
    assert.equal(envio.confirmados, 400); assert.equal(salvos.size, 800);
    await D.enviarImportacao(db, envio, rows => confirmados.push(...rows));
    assert.equal(salvos.size, 850); assert.equal(confirmados.length, 850);
    assert.equal(serial, 850); assert.deepEqual(tamanhos, [400, 400, 400, 50]);
});

test('lotes também respeitam tamanho estimado para textos extensos em UTF-8', async () => {
    let serial = 0;
    const envio = D.criarImportacao({ doc: () => ({ id: String(++serial) }) },
        Array.from({ length: 400 }, () => ({ ...registro(), modalidades: '漢'.repeat(10000), planos: '字'.repeat(10000) })));
    let lotes = 0;
    await D.enviarImportacao({ batch: () => {
        let bytes = 0;
        return { set: (_, row) => { bytes += new TextEncoder().encode(JSON.stringify(row)).length + 1024; },
            commit: async () => { assert.ok(bytes <= 4 * 1024 * 1024); lotes++; } };
    } }, envio);
    assert.ok(lotes > 1); assert.equal(envio.confirmados, 400);
});

test('sessão encerrada impede o próximo lote', async () => {
    let serial = 0, ativo = true, lotes = 0;
    const envio = D.criarImportacao({ doc: () => ({ id: String(++serial) }) }, Array.from({ length: 401 }, () => registro()));
    await assert.rejects(D.enviarImportacao({ batch: () => ({ set() {}, commit: async () => { lotes++; } }) },
        envio, () => { ativo = false; }, () => {}, () => { if (!ativo) throw Error('Sessão encerrada'); }), /Sessão encerrada/);
    assert.equal(lotes, 1); assert.equal(envio.confirmados, 400);
});

test('atualização da operadora: novos, alterados, removidos e escopo protegido', async () => {
    const amil = (nome, extra = {}) => ({ ...registro(nome), ...extra });
    const existentes = [
        { ...amil('Igual'), id: 'a' },
        { ...amil('Muda', { planos: 'Prata' }), id: 'b' },
        { ...amil('Saiu'), id: 'c' },
        { ...amil('Outra UF', { estado: 'RJ' }), id: 'd' },
        { ...amil('Saiu', { operadoras: ['amil-selecionada'] }), id: 'e' },
        { ...amil('Compartilhado', { operadoras: ['amil', 'bradesco'] }), id: 'f' }
    ];
    const planilha = [amil('Igual'), amil('Muda', { planos: 'Ouro' }), amil('Novo')];
    const plano = D.calcularAtualizacao(existentes, planilha, 'amil');
    assert.deepEqual(plano.ufs, ['SP']);
    assert.deepEqual(plano.novos.map(r => r.nome), ['Novo']);
    assert.deepEqual(plano.alterados.map(a => a.id), ['b']);
    assert.deepEqual(plano.removidos.map(r => r.id), ['c']);
    assert.equal(plano.iguais, 1); assert.equal(plano.foraDoEscopo, 1); assert.equal(plano.totalAtual, 3);

    let serial = 0;
    const ops = [], adicionados = [], removidos = [];
    const envio = D.criarAtualizacao({ doc: id => ({ id: id || 'novo-' + ++serial }) }, plano);
    await D.enviarImportacao({ batch: () => ({
        set: (ref, dados) => ops.push(['set', ref.id, dados.planos]),
        delete: ref => ops.push(['delete', ref.id]),
        commit: async () => {}
    }) }, envio, (rows, ids) => { adicionados.push(...rows.map(r => r.id)); removidos.push(...ids); });
    assert.deepEqual(ops, [['set', 'novo-1', ''], ['set', 'b', 'Ouro'], ['delete', 'c']]);
    assert.deepEqual(adicionados, ['novo-1', 'b']); assert.deepEqual(removidos, ['c']);
});

test('atualização preserva grafia, tipo clínica/laboratório e ignora ordem dos itens', () => {
    const atual = { nome: 'Hospital São Lucas', cidade: 'São Gonçalo', estado: 'RJ', tipo: 'laboratorio',
        operadoras: ['amil-selecionada'], modalidades: 'Pronto Socorro, Hospital Eletivo', planos: 'Amil S380, Amil S450', id: 'x' };
    const novo = { nome: 'HOSPITAL SAO LUCAS', cidade: 'Sao Goncalo', estado: 'RJ', tipo: 'clinica',
        operadoras: ['amil-selecionada'], modalidades: 'Hospital Eletivo, Pronto Socorro', planos: 'Amil S450, Amil S380' };
    assert.equal(D.calcularAtualizacao([atual], [novo], 'amil-selecionada').iguais, 1);
    const plano = D.calcularAtualizacao([atual], [{ ...novo, planos: 'Amil S750' }], 'amil-selecionada');
    assert.equal(plano.alterados.length, 1);
    const { nome, cidade, tipo, planos } = plano.alterados[0].dados;
    assert.deepEqual({ nome, cidade, tipo, planos }, { nome: 'Hospital São Lucas', cidade: 'São Gonçalo', tipo: 'laboratorio', planos: 'Amil S750' });
    assert.equal(D.calcularAtualizacao([atual], [{ ...novo, tipo: 'hospital' }], 'amil-selecionada').alterados[0].dados.tipo, 'hospital');
});

test('publicação compacta: ida e volta, várias partes e versão consistente', async () => {
    const regs = Array.from({ length: 6000 }, (_, i) => ({ id: 'id' + i, nome: 'Hospital São José ' + i + ' ' + 'ç'.repeat(150),
        estado: i % 2 ? 'RJ' : 'SP', cidade: 'Niterói', tipo: 'hospital', operadoras: ['amil', 'bradesco'],
        modalidades: 'Pronto Socorro', planos: 'Plano ' + (i % 7) }));
    const partes = D.montarPublicacao(regs);
    assert.ok(partes.length > 1);
    partes.forEach(p => assert.ok(new TextEncoder().encode(p).length <= 900000));
    assert.deepEqual(D.lerPublicacao(partes), regs);

    const docs = new Map();
    const colecao = { doc: id => ({ id, get: async () => ({ exists: docs.has(id), data: () => docs.get(id) }) }) };
    const db = { batch: () => { const ops = []; return { set: (ref, v) => ops.push([ref.id, v]), delete: ref => ops.push([ref.id]),
        commit: async () => ops.forEach(([id, v]) => v === undefined ? docs.delete(id) : docs.set(id, v)) }; } };
    const meta = await D.publicar(db, colecao, regs);
    assert.equal(meta.partes, partes.length); assert.equal(meta.total, 6000);
    let completas = 0;
    const completa = { get: async () => { completas++; return { docs: [] }; } };
    const repo = D.criarRepositorioPublicado(colecao, completa);
    assert.equal((await repo.carregar()).length, 6000); assert.equal(completas, 0);
    docs.set('parte-0', { ...docs.get('parte-0'), versao: 'outra' });
    assert.equal((await D.criarRepositorioPublicado(colecao, completa).carregar()).length, 0);
    assert.equal(completas, 1);
    docs.delete('meta');
    await D.criarRepositorioPublicado(colecao, completa).carregar();
    assert.equal(completas, 2);
});

test('publicação: cópia guardada no aparelho poupa leituras e cobre falhas do banco', async () => {
    const regs = [{ id: 'a', nome: 'Hospital A', estado: 'SP', cidade: 'Santos', tipo: 'hospital', operadoras: ['amil'], modalidades: '', planos: '' }];
    const docs = new Map();
    let leituras = 0, fora = false;
    const colecao = { doc: id => ({ id, get: async () => {
        if (fora) throw Object.assign(new Error('offline'), { code: 'unavailable' });
        leituras++; return { exists: docs.has(id), data: () => docs.get(id) };
    } }) };
    const db = { batch: () => { const ops = []; return { set: (ref, v) => ops.push([ref.id, v]), delete: ref => ops.push([ref.id]),
        commit: async () => ops.forEach(([id, v]) => v === undefined ? docs.delete(id) : docs.set(id, v)) }; } };
    await D.publicar(db, colecao, regs, 'amil');
    const completa = { get: async () => { throw Object.assign(new Error('offline'), { code: 'unavailable' }); } };
    let guardado = null;
    const cache = { ler: async () => guardado, gravar: async v => { guardado = v; } };

    const primeira = await D.criarRepositorioPublicado(colecao, completa, { cache }).carregar();
    await new Promise(r => setTimeout(r, 0));
    assert.equal(primeira.length, 1); assert.ok(guardado && guardado.texto);
    leituras = 0;
    const segunda = await D.criarRepositorioPublicado(colecao, completa, { cache }).carregar();
    assert.equal(leituras, 1); // só o meta: a versão guardada é a atual
    assert.equal(segunda.doCache, undefined); assert.ok(segunda.operadorasAtualizadas.amil);

    fora = true;
    const offline = await D.criarRepositorioPublicado(colecao, completa, { cache }).carregar();
    assert.equal(offline.doCache, true); assert.equal(offline[0].nome, 'Hospital A');
    assert.equal(offline.publicadoEm, guardado.publicadoEm);
    assert.equal(D.tipoFalhaCarga(offline.falha), 'indisponivel');
    await assert.rejects(D.criarRepositorioPublicado(colecao, completa).carregar());

    fora = false;
    const lento = { doc: () => ({ get: () => new Promise(() => {}) }) };
    const r = await D.criarRepositorioPublicado(lento, completa, { cache, tempoLimite: 20 }).carregar();
    assert.equal(r.doCache, true); assert.equal(D.tipoFalhaCarga(r.falha), 'tempo');
});

test('tipo de falha ao carregar a base', () => {
    assert.equal(D.tipoFalhaCarga(new Error('x'), false), 'offline');
    assert.equal(D.tipoFalhaCarga({ code: 'permission-denied' }), 'acesso');
    assert.equal(D.tipoFalhaCarga({ code: 'resource-exhausted' }), 'limite');
    assert.equal(D.tipoFalhaCarga({ code: 'deadline-exceeded' }), 'tempo');
    assert.equal(D.tipoFalhaCarga(null), 'indisponivel');
});

test('razão social: lida da planilha, publicada, comparada na atualização e opcional', () => {
    const { registros } = D.processarLinhas([
        { Nome: 'HOSPITAL MONTE KLINIKUM', Estado: 'CE', Cidade: 'Fortaleza', Operadoras: 'bradesco',
            'Razão Social': ' SEISA SERVICOS INTEGRADOS DE SAUDE LTDA ' },
        { Nome: 'Sem Razão', Estado: 'CE', Cidade: 'Fortaleza', Operadoras: 'bradesco' }]);
    assert.equal(registros[0].razaoSocial, 'SEISA SERVICOS INTEGRADOS DE SAUDE LTDA');
    assert.equal('razaoSocial' in registros[1], false);
    assert.deepEqual(D.validar({ ...registros[0], razaoSocial: 'x'.repeat(301) }), ['Razão Social: limite de 300 caracteres']);
    const comId = registros.map((r, i) => ({ ...r, id: 'id' + i }));
    assert.deepEqual(D.lerPublicacao(D.montarPublicacao(comId)), comId);
    const existente = { ...registros[0], id: 'a', razaoSocial: 'NOME ANTIGO LTDA' };
    const plano = D.calcularAtualizacao([existente], [registros[0]], 'bradesco');
    assert.equal(plano.alterados.length, 1);
    assert.equal(plano.alterados[0].dados.razaoSocial, 'SEISA SERVICOS INTEGRADOS DE SAUDE LTDA');
});

test('admin lê a cópia publicada, relê só quando muda e cai para o banco se a cópia está defasada', async () => {
    const reg = i => ({ id: 'id' + i, nome: 'Clínica ' + i, estado: 'CE', cidade: 'Fortaleza', tipo: 'clinica',
        operadoras: ['bradesco'], modalidades: '', planos: '' });
    const docs = new Map();
    let leituras = 0, completas = 0;
    const colecao = { doc: id => ({ id, get: async () => { leituras++; return { exists: docs.has(id), data: () => docs.get(id) }; },
        set: async v => { docs.set(id, v); } }) };
    const db = { batch: () => { const ops = []; return { set: (ref, v) => ops.push([ref.id, v]), delete: ref => ops.push([ref.id]),
        commit: async () => ops.forEach(([id, v]) => v === undefined ? docs.delete(id) : docs.set(id, v)) }; } };
    const banco = [reg(1), reg(2), reg(3)];
    const completa = { get: async () => { completas++; return { docs: banco.map(({ id, ...d }) => ({ id, data: () => d })) }; } };
    await D.publicar(db, colecao, banco.slice(0, 2)); // cópia com 2 de 3 registros

    // Login: lê meta + marca + 1 parte; nenhum documento da coleção.
    const repo = D.criarRepositorioAdmin(completa, colecao);
    leituras = 0;
    assert.equal((await repo.carregar()).length, 2);
    assert.equal(repo.origem(), 'publicacao'); assert.equal(leituras, 3); assert.equal(completas, 0);

    // Antes de importar, sem nova publicação: só meta + marca.
    leituras = 0;
    assert.equal((await repo.sincronizar()).length, 2); assert.equal(leituras, 2);

    // Outro admin publicou: relê as partes.
    await D.publicar(db, colecao, banco);
    leituras = 0;
    assert.equal((await repo.sincronizar()).length, 3); assert.equal(leituras, 3); assert.equal(completas, 0);

    // Gravação sem publicação (importação interrompida): a marca força a leitura do banco.
    await repo.marcarAlteracao();
    assert.ok(docs.has('pendente'));
    assert.equal((await repo.sincronizar()).length, 3);
    assert.equal(repo.origem(), 'banco'); assert.equal(completas, 1);

    // Publicar apaga a marca; o próximo sincronizar volta a usar a cópia.
    const meta = await D.publicar(db, colecao, banco);
    repo.publicado(meta);
    assert.equal(docs.has('pendente'), false);
    leituras = 0;
    await repo.sincronizar();
    assert.equal(leituras, 2); assert.equal(repo.origem(), 'publicacao'); assert.equal(completas, 1);

    // Atualização da rede substitui pelo id, sem duplicar.
    assert.equal(repo.adicionar([{ ...reg(1), planos: 'Premium' }]).length, 3);
    assert.equal(repo.adicionar([reg(4)]).length, 4);

    // Botão Recarregar: sempre o banco. Cópia com partes de versões diferentes também cai para o banco.
    await repo.carregar(true); assert.equal(completas, 2);
    docs.set('parte-0', { ...docs.get('parte-0'), versao: 'outra' });
    await D.criarRepositorioAdmin(completa, colecao).carregar(); assert.equal(completas, 3);
});

test('comparação de planos: junta o mesmo estabelecimento entre operadoras e trata observações e "todos os planos"', () => {
    const R = require('../rede-data.js');
    const reg = (nome, op, planos, extra = {}) => ({ nome, estado: 'RJ', cidade: 'Rio de Janeiro', tipo: 'hospital', operadoras: [op], planos, ...extra });
    const dados = [
        reg('Hospital da Visão', 'amil', 'Ouro (apenas acomodação QP), Prata'),
        reg('HOSPITAL DE VISAO LTDA', 'sulamerica', 'Todos os planos da Sul América'),
        reg('Hospital Só Bradesco', 'bradesco', 'Efetivo'),
        reg('Clínica X', 'amil', 'Ouro', { tipo: 'clinica' }),
        reg('Hospital Niterói', 'amil', 'Ouro', { cidade: 'Niterói' })
    ];
    const catalogo = R.catalogoPlanos(dados);
    assert.deepEqual(catalogo.amil.map(p => p.plano), ['Ouro', 'Prata']);
    assert.equal(catalogo.sulamerica, undefined); // "Todos os planos" não vira opção
    const colunas = [{ operadora: 'amil', plano: 'Ouro' }, { operadora: 'sulamerica', plano: 'Exato Apt' }, { operadora: 'bradesco', plano: 'Efetivo' }];
    const r = R.comparar(dados, colunas, { estado: 'RJ', cidade: 'rio de janeiro', tipo: 'hospital' });
    assert.deepEqual(r.linhas.map(l => [l.registro.nome, l.registros.length, l.cobertas]), [
        ['Hospital da Visão', 2, 2], ['Hospital Só Bradesco', 1, 1]]);
    assert.deepEqual(r.linhas[0].celulas, [{ obs: 'apenas acomodação QP' }, { obs: 'todos os planos' }, null]);
    assert.deepEqual(r.totais, [1, 1, 1]);
    assert.equal(R.comparar(dados, colunas, { estado: 'RJ', somenteTodas: true }).linhas.length, 0);
    assert.equal(R.comparar(dados, colunas.slice(0, 2), { estado: 'RJ', somenteTodas: true }).linhas.length, 1);
});

test('filtro de plano da busca: plano exato, observação de acomodação e "todos os planos"', () => {
    const R = require('../rede-data.js');
    const ouro = { operadora: 'amil', plano: 'ouro' };
    assert.deepEqual(R.cobertura({ operadoras: ['amil'], planos: 'Ouro (apenas acomodação QP), Prata' }, ouro), { obs: 'apenas acomodação QP' });
    assert.deepEqual(R.cobertura({ operadoras: ['amil'], planos: 'Todos os planos da Amil' }, ouro), { obs: 'todos os planos' });
    assert.equal(R.cobertura({ operadoras: ['amil'], planos: 'Prata' }, ouro), null);
    assert.equal(R.cobertura({ operadoras: ['bradesco'], planos: 'Ouro' }, ouro), null);
});

test('comparação: núcleo do nome junta as grafias de cada operadora, sem misturar hospital e clínica', () => {
    const R = require('../rede-data.js');
    const reg = (nome, op, tipo = 'hospital') => ({ nome, estado: 'CE', cidade: 'Fortaleza', tipo, operadoras: [op], planos: 'P' });
    const dados = [
        reg('HOSPITAL SÃO RAIMUNDO (ICC)', 'amil'), reg('HOSPITAL SAO RAIMUNDO', 'bradesco'), reg('HOSPITAL SAO RAIMUNDO', 'hapvida'),
        reg('CASA DE SAUDE E MAT SAO RAIMUNDO', 'bradesco'),
        reg('HOSPITAL GASTROCLINICA', 'amil'), reg('HOSPITAL E MATERNIDADE GASTROCLINICA', 'bradesco'), reg('GASTROCLINICA', 'sulamerica'),
        reg('GASTROCLINICA', 'liv-saude', 'clinica')
    ];
    const colunas = ['amil', 'bradesco', 'sulamerica', 'hapvida', 'liv-saude'].map(operadora => ({ operadora, plano: 'P' }));
    const { linhas } = R.comparar(dados, colunas, { estado: 'CE' });
    const resumo = Object.fromEntries(linhas.map(l => [l.registro.nome + '|' + l.registro.tipo, l.cobertas]));
    assert.deepEqual(resumo, {
        'HOSPITAL SAO RAIMUNDO|hospital': 3, 'HOSPITAL GASTROCLINICA|hospital': 3,
        'CASA DE SAUDE E MAT SAO RAIMUNDO|hospital': 1, 'GASTROCLINICA|clinica': 1 });
    const sr = linhas.find(l => l.registro.nome === 'HOSPITAL SAO RAIMUNDO');
    assert.deepEqual(sr.outrosNomes, [{ nome: 'HOSPITAL SÃO RAIMUNDO (ICC)', operadoras: ['amil'] }]);
});

test('comparação: nomes diferentes da mesma operadora no mesmo núcleo são unidades distintas', () => {
    const R = require('../rede-data.js');
    const reg = (nome, op) => ({ nome, estado: 'CE', cidade: 'Fortaleza', tipo: 'hospital', operadoras: [op], planos: 'P' });
    const dados = [reg('HOSPITAL OTOCLINICA', 'amil'), reg('HOSPITAL OTOCLINICA (SUL)', 'amil'),
        reg('HOSPITAL OTOCLINICA', 'bradesco'), reg('OTOCLINICA SC LTDA', 'sulamerica'),
        reg('HOSPITAL SÃO RAIMUNDO (ICC)', 'amil'), reg('HOSPITAL SAO RAIMUNDO', 'bradesco')];
    const grupos = R.agruparEstabelecimentos(dados).map(g => g.map(r => r.nome + '/' + r.operadoras[0]).sort());
    assert.deepEqual(grupos.sort(), [
        ['HOSPITAL OTOCLINICA (SUL)/amil'],
        ['HOSPITAL OTOCLINICA/amil', 'HOSPITAL OTOCLINICA/bradesco', 'OTOCLINICA SC LTDA/sulamerica'],
        ['HOSPITAL SAO RAIMUNDO/bradesco', 'HOSPITAL SÃO RAIMUNDO (ICC)/amil']]);
});

test('login do admin: "e-mail ou senha incorretos" só para credencial; demais erros dizem o motivo', () => {
    const R = require('../rede-data.js');
    assert.match(R.mensagemErroLogin({ code: 'auth/wrong-password' }), /^E-mail ou senha incorretos/);
    assert.match(R.mensagemErroLogin({ code: 'auth/internal-error', message: '{"error":{"message":"INVALID_LOGIN_CREDENTIALS"}}' }), /^E-mail ou senha incorretos/);
    const bloqueio = R.mensagemErroLogin({ code: 'auth/internal-error',
        message: '{"error":{"code":403,"message":"Permission denied on the service.","status":"PERMISSION_DENIED"}}' }, 'teste.web.app');
    assert.match(bloqueio, /^Login bloqueado para este endereço \(teste\.web\.app\)/);
    assert.match(bloqueio, /código: auth\/internal-error/);
    assert.match(R.mensagemErroLogin({ code: 'auth/unauthorized-domain' }), /^Login bloqueado/);
    assert.match(R.mensagemErroLogin({ code: 'auth/operation-not-allowed' }), /desativado/);
    assert.match(R.mensagemErroLogin({ code: 'auth/algo-novo' }), /^Não foi possível entrar.*código: auth\/algo-novo/);
    assert.match(R.mensagemErroLogin(null), /código: desconhecido/);
});

test('métricas: termo só com letras, data de Brasília, chaves fixas e tetos por gravação', () => {
    const R = require('../rede-data.js');
    assert.equal(R.termoMetrica('  Hospital  São Raimundo '), 'hospital sao raimundo');
    assert.equal(R.termoMetrica('123.456.789-00'), null);
    assert.equal(R.termoMetrica('dr fulano 9'), null);
    assert.equal(R.termoMetrica('ab'), null);
    assert.equal(R.diaMetrica(new Date('2026-12-12T02:30:00Z')), '2026-12-11');
    assert.equal(R.CHAVES_METRICAS.length, 9 + 7 + 27);
    const termos = new Map(Array.from({ length: 12 }, (_, i) => ['termo ' + 'abcdefghijkl'[i], { total: 9, semResultado: 9 }]));
    const m = R.montarMetricas({ visitas: 1, buscas: 80, inventado: 3, op_amil: 2, uf_SP: 0 }, termos, new Date('2026-12-11T15:00:00Z'));
    assert.deepEqual(m.contadores, { visitas: 1, buscas: 50, op_amil: 2 });
    assert.equal(m.dia, '2026-12-11');
    assert.equal(m.termos.length, 10);
    assert.deepEqual(m.termos[0], { id: '2026-12__termo a', mes: '2026-12', termo: 'termo a', total: 5, semResultado: 5 });
});

test('métricas: no máximo 12 chaves por gravação; o resto fica para a próxima', () => {
    const R = require('../rede-data.js');
    const contadores = Object.fromEntries(R.CHAVES_METRICAS.filter(k => k.startsWith('uf_')).map(k => [k, 1]));
    const m = R.montarMetricas(contadores, new Map());
    assert.equal(Object.keys(m.contadores).length, 12);
    assert.equal(Object.keys(m.resto).length, 27 - 12);
    assert.equal(Object.keys(R.montarMetricas(m.resto, new Map()).contadores).length, 12);
});

test('atualizar a rede com planilha só da ANS preserva clínicas e laboratórios de outras fontes', () => {
    const R = require('../rede-data.js');
    const reg = (id, nome, tipo, modalidades) => ({ id, nome, estado: 'CE', cidade: 'Fortaleza', tipo, operadoras: ['bradesco'], modalidades, planos: 'Efetivo' });
    const existentes = [
        reg('h1', 'Hospital A', 'hospital', 'Assistência Hospitalar, Urgência e Emergência'),
        reg('h2', 'Hospital Fechado', 'hospital', 'Assistência Hospitalar'),
        reg('c1', 'Clínica do Buscador', 'clinica', 'Cardiologia, Dermatologia'),
        reg('l1', 'Laboratório do Buscador', 'laboratorio', 'Análises Clínicas')
    ];
    const planilhaAns = [{ nome: 'Hospital A', estado: 'CE', cidade: 'Fortaleza', tipo: 'hospital', operadoras: ['bradesco'],
        modalidades: 'Assistência Hospitalar, Urgência e Emergência', planos: 'Efetivo' }];
    const p = R.calcularAtualizacao(existentes, planilhaAns, 'bradesco');
    assert.deepEqual(p.removidos.map(e => e.id), ['h2']);
    assert.equal(p.preservados, 2);
    assert.equal(p.totalAtual, 2);
    // Planilha que mistura origens (ex.: hapvida_completa) continua substituindo a rede inteira.
    const mista = [...planilhaAns, { ...planilhaAns[0], nome: 'Clínica Nova', tipo: 'clinica', modalidades: 'Pediatria' }];
    const q = R.calcularAtualizacao(existentes, mista, 'bradesco');
    assert.equal(q.preservados, 0);
    assert.deepEqual(q.removidos.map(e => e.id).sort(), ['c1', 'h2', 'l1']);
    // Planilha só de clínicas (buscador) preserva os hospitais da ANS.
    const clinicas = [{ nome: 'Clínica do Buscador', estado: 'CE', cidade: 'Fortaleza', tipo: 'clinica', operadoras: ['bradesco'],
        modalidades: 'Cardiologia', planos: 'Efetivo' }];
    const r = R.calcularAtualizacao(existentes, clinicas, 'bradesco');
    assert.equal(r.preservados, 2);
    assert.deepEqual(r.removidos.map(e => e.id), ['l1']);
    // Clínica com o mesmo nome de um hospital da ANS já cadastrado não é duplicada.
    const s = R.calcularAtualizacao(existentes, [...clinicas, { ...clinicas[0], nome: 'Hospital A' }], 'bradesco');
    assert.equal(s.novos.length, 0);
    assert.equal(s.jaNaOutraOrigem, 1);
});

test('atualizar a rede da Amil: hospitais da ANS e laboratórios do kitcorretor não se apagam', () => {
    const R = require('../rede-data.js');
    const reg = (nome, tipo, modalidades, id) => ({ ...(id && { id }), nome, estado: 'SP', cidade: 'Santos', tipo, operadoras: ['amil'], modalidades, planos: 'Ouro' });
    const ANS = 'Assistência Hospitalar, Urgência e Emergência', LAB = require('../robos/kitcorretor.cjs').MODALIDADE;
    const existentes = [reg('Hospital A', 'hospital', ANS, 'h1'), reg('Hospital Saiu', 'hospital', ANS, 'h2'),
        reg('Lab A', 'laboratorio', LAB, 'l1'), reg('Lab Saiu', 'laboratorio', LAB, 'l2')];
    const ans = R.calcularAtualizacao(existentes, [reg('Hospital A', 'hospital', ANS)], 'amil');
    assert.deepEqual([ans.preservados, ans.iguais, ans.removidos.map(e => e.id)], [2, 1, ['h2']]);
    const labs = R.calcularAtualizacao(existentes, [reg('Lab A', 'laboratorio', LAB), reg('Lab Novo', 'clinica', LAB), reg('Hospital A', 'clinica', LAB)], 'amil');
    assert.deepEqual([labs.preservados, labs.iguais, labs.jaNaOutraOrigem, labs.novos.map(r => r.nome), labs.removidos.map(e => e.id)], [2, 1, 1, ['Lab Novo'], ['l2']]);
});

test('variante de plano entre parênteses conta como o plano, com a observação', () => {
    const r = { operadoras: ['amil'], planos: 'Ouro (exceto Ouro II), Bronze (apenas Bronze RJ Mais), Platinum' };
    assert.deepEqual(D.planosDe(r).map(p => [p.nome, p.obs]), [['Ouro', 'exceto Ouro II'], ['Bronze', 'apenas Bronze RJ Mais'], ['Platinum', '']]);
    assert.deepEqual(D.cobertura(r, { operadora: 'amil', plano: 'Ouro' }), { obs: 'exceto Ouro II' });
});

test('um registro pode ter todas as operadoras, inclusive a Amil Black', () => {
    assert.deepEqual(D.validar({ ...registro('X'), operadoras: [...D.OPERADORAS] }), []);
    assert.equal(D.operadora('Amil Black'), 'amil-black');
});
