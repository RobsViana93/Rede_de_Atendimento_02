const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const RedeData = require('../rede-data.js');
const flush = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };

function ambiente(publico = false, extraContexto = {}) {
    const elementos = new Map(), alertas = [], eventos = {};
    class Elemento {
        constructor(id = '') {
            this.id = id; this.value = ''; this.checked = false; this.disabled = false;
            this.style = {}; this.dataset = {}; this.eventos = {}; this.html = ''; this.textContent = '';
            const classes = new Set();
            this.classList = { add: (...items) => items.forEach(i => classes.add(i)),
                remove: (...items) => items.forEach(i => classes.delete(i)), contains: i => classes.has(i),
                toggle: (i, force) => { const yes = force ?? !classes.has(i); yes ? classes.add(i) : classes.delete(i); return yes; } };
        }
        addEventListener(tipo, fn) { (this.eventos[tipo] ||= []).push(fn); }
        async emitir(tipo, extra = {}) { for (const fn of this.eventos[tipo] || []) await fn({ target: this, preventDefault() {}, ...extra }); }
        set innerHTML(value) { this.html = value; }
        get innerHTML() { return this.html; }
        insertAdjacentHTML(_, html) { this.html += html; }
        querySelector(selector) { return el(this.id + ':' + selector); }
        querySelectorAll() { return []; }
        getAttribute(key) { return key === 'data-tab' ? this.dataset.tab : this[key]; }
        setAttribute(key, value) { this[key] = value; }
        remove() { elementos.delete(this.id); }
        focus() {}
        reset() {}
        click() { return this.emitir('click'); }
    }
    function el(id) { if (!elementos.has(id)) elementos.set(id, new Elemento(id)); return elementos.get(id); }
    const tabs = ['manual', 'upload', 'view'].map(id => { const elem = el('tab-' + id); elem.dataset.tab = id; return elem; });
    const operadores = RedeData.OPERADORAS.map(id => { const elem = el(id); elem.checked = true; return elem; });
    const document = {
        getElementById: el,
        querySelector: selector => selector.startsWith('[data-tab=') ? tabs.find(t => selector.includes(t.dataset.tab)) : el(selector),
        querySelectorAll: selector => selector === '.tab-btn' ? tabs : selector === '.tab-content' ? [] :
            selector === '.op-cartao input' ? operadores : [],
        createElement: () => new Elemento(),
        addEventListener: (type, fn) => { eventos[type] = fn; },
        body: { insertAdjacentHTML: (_, html) => {
            for (const match of html.matchAll(/id="([^"]+)"/g)) el(match[1]);
        }, appendChild: elem => elementos.set(elem.id, elem) }
    };
    let callbackAuth;
    const auth = { currentUser: null, onAuthStateChanged: fn => { callbackAuth = fn; },
        signOut: async () => { auth.currentUser = null; callbackAuth(null); } };
    const dados = new Map(); let leituras = 0, escritas = 0, serial = 0, falharLeitura = false;
    const collection = {
        get: async () => {
            leituras++;
            if (falharLeitura) throw Error('quota');
            return { docs: [...dados].map(([id, row]) => ({ id, data: () => row })) };
        },
        doc: id => ({ id: id || 'novo-' + ++serial, delete: async () => { dados.delete(id); } }),
        add: async row => { const ref = collection.doc(); dados.set(ref.id, row); escritas++; return ref; }
    };
    // Coleção "publicacao": cópia compacta para a página pública, contada à parte.
    const publicacao = new Map();
    let leiturasPublicacao = 0;
    const colecaoPublicacao = { doc: id => ({ id, publicacao: true,
        get: async () => { leiturasPublicacao++; return { exists: publicacao.has(id), data: () => publicacao.get(id) }; },
        set: async row => { publicacao.set(id, row); } }) };
    // Coleções auxiliares: admins (papel) e histórico, contadas à parte da rede.
    const admins = new Set(['admin']), historico = [];
    const colecoes = {
        publicacao: colecaoPublicacao,
        admins: { doc: id => ({ get: async () => ({ exists: admins.has(id) }) }) },
        historico: { add: async row => { historico.push(row); } }
    };
    const db = { collection: nome => colecoes[nome] || collection, batch: () => {
        const rows = []; return { set: (ref, row) => rows.push([ref, row]), delete: ref => rows.push([ref]),
            commit: async () => { rows.forEach(([ref, row]) => {
                if (ref.publicacao) { if (row === undefined) publicacao.delete(ref.id); else publicacao.set(ref.id, row); }
                else if (row === undefined) dados.delete(ref.id);
                else { dados.set(ref.id, row); escritas++; }
            }); } };
    } };
    let form = {}, matriz = [];
    // Arquivos do site no ar: por padrão, iguais aos que estão rodando.
    const noAr = new Map(['admin.js', 'rede-data.js'].map(f => [f, fs.readFileSync(f, 'utf8')]));
    const externo = { buscar: async () => { throw Error('sem rede'); } };
    const context = vm.createContext({ document, RedeData, db,
        firebase: { firestore: Object.assign(() => db, { FieldValue: { serverTimestamp: () => 'agora' } }), auth: () => auth },
        firebaseConfig: {},
        window: { addEventListener() {} }, console: { log() {}, error() {} },
        alert: text => alertas.push(text), confirm: () => true, setTimeout, clearTimeout,
        FormData: class { get(key) { return form[key] || ''; } getAll(key) { return form[key] || []; } },
        FileReader: class { readAsArrayBuffer() { this.onload({ target: { result: new ArrayBuffer(0) } }); } },
        fetch: async url => !noAr.has(url) ? externo.buscar(url) : noAr.get(url) === null
            ? { ok: false, status: 503 } : { ok: true, text: async () => noAr.get(url) },
        ...extraContexto,
        XLSX: { read: () => ({ SheetNames: ['Sheet'], Sheets: { Sheet: { '!ref': 'A1:G900' } } }),
            utils: { sheet_to_json: () => matriz, decode_range: () => ({ s: { r: 0 } }) } }
    });
    vm.runInContext(fs.readFileSync(publico ? 'script.js' : 'admin.js', 'utf8'), context);
    return { el, dados, publicacao, alertas, context, auth, historico, noAr, externo, db,
        async entrar(uid = 'admin') { auth.currentUser = { uid }; callbackAuth(auth.currentUser); await flush(); },
        async iniciarPublico() { eventos.DOMContentLoaded(); await flush(); },
        form: data => { form = data; },
        async planilha(rows) {
            matriz = [['Nome', 'Estado', 'Cidade', 'Tipo', 'Operadoras', 'Modalidades', 'Planos'], ...rows];
            el('fileInput').files = [{ name: 'rede.xlsx' }]; await el('fileInput').emitir('change');
        },
        get leituras() { return leituras; }, get escritas() { return escritas; },
        get leiturasPublicacao() { return leiturasPublicacao; },
        falharLeitura(value) { falharLeitura = value; }
    };
}

test('painel importa 850 linhas com uma consulta, mantém filtros locais e eventos únicos', async () => {
    const a = ambiente(); await a.entrar(); assert.equal(a.leituras, 1);
    await a.planilha(Array.from({ length: 850 }, (_, i) => ['Hospital ' + i, 'SP', 'São Paulo', 'hospital', 'Amil']));
    await a.el('confirmUpload').emitir('click');
    assert.equal(a.escritas, 850); assert.equal(a.leituras, 2); assert.equal(a.dados.size, 850);
    // Publicação para a página pública feita com os dados em memória, sem nova leitura da coleção.
    assert.equal(a.publicacao.get('meta').total, 850);
    assert.equal(RedeData.lerPublicacao([a.publicacao.get('parte-0').dados]).length, 850);
    await a.el('viewSearch').emitir('input'); await a.el('tab-view').emitir('click');
    assert.equal(a.leituras, 2);
    await a.auth.signOut(); await a.entrar();
    assert.equal(a.el('confirmUpload').eventos.click.length, 1);
    assert.equal(a.el('manualForm').eventos.submit.length, 1);
});

test('cadastro manual cancela/ignora sem gravar e prossegue somente por escolha explícita', async () => {
    for (const acao of ['cancelarDuplicata', 'ignorarDuplicata', 'prosseguirDuplicata']) {
        const a = ambiente();
        a.dados.set('antigo', { nome: 'Hospital', cidade: 'São Paulo', estado: 'SP', tipo: 'hospital', operadoras: ['amil'] });
        await a.entrar(); a.form({ nome: 'Hospital', cidade: 'São Paulo', estado: 'SP', tipo: 'hospital', operadoras: ['amil'] });
        const envio = a.el('manualForm').emitir('submit'); await flush();
        await a.el(acao).emitir('click'); await envio;
        assert.equal(a.escritas, acao === 'prosseguirDuplicata' ? 1 : 0);
        assert.equal(a.leituras, 2);
    }
});

test('falha da leitura impede importação e planilha inválida bloqueia confirmação', async () => {
    const a = ambiente(); await a.entrar();
    await a.planilha([['Hospital', 'SP', 'São Paulo', 'hospital', 'Amil']]);
    a.falharLeitura(true); await a.el('confirmUpload').emitir('click');
    assert.equal(a.escritas, 0); assert.match(a.el('previewTableContainer').textContent, /interrompida/);
    a.falharLeitura(false); await a.planilha([['Hospital', 'SP', 'São Paulo', 'hospital', 'Unimed']]);
    assert.equal(a.el('confirmUpload').disabled, true);
    await a.el('confirmUpload').emitir('click'); assert.equal(a.escritas, 0);
});

test('duplo clique no upload não repete leituras nem gravações', async () => {
    const a = ambiente(); await a.entrar();
    await a.planilha([['Hospital', 'SP', 'São Paulo', 'hospital', 'Amil']]);
    await Promise.all([a.el('confirmUpload').emitir('click'), a.el('confirmUpload').emitir('click')]);
    assert.equal(a.leituras, 2); assert.equal(a.escritas, 1);
});

test('upload ignora duplicatas da base e insere apenas o registro novo', async () => {
    const a = ambiente();
    a.dados.set('antigo', { nome: 'Hospital', cidade: 'São Paulo', estado: 'SP', tipo: 'hospital', operadoras: ['amil'] });
    await a.entrar();
    await a.planilha([['Hospital', 'SP', 'São Paulo', 'hospital', 'Amil'], ['Novo', 'SP', 'São Paulo', 'hospital', 'Amil']]);
    const envio = a.el('confirmUpload').emitir('click'); await flush();
    await a.el('ignorarDuplicata').emitir('click'); await envio;
    assert.equal(a.escritas, 1); assert.equal(a.dados.size, 2); assert.equal(a.leituras, 2);
});

test('consulta pública lê uma vez, filtra localmente e só atualiza por ação explícita', async () => {
    const a = ambiente(true);
    a.dados.set('1', { nome: 'Hospital', cidade: 'São Paulo', estado: 'SP', tipo: 'hospital', operadoras: ['amil'] });
    await a.iniciarPublico(); assert.equal(a.leituras, 1);
    await a.el('searchBtn').emitir('click'); await a.el('tipoFilter').emitir('change'); assert.equal(a.leituras, 1);
    await a.el('refreshDataBtn').emitir('click'); await flush(); assert.equal(a.leituras, 2);
    a.falharLeitura(true); await a.el('refreshDataBtn').emitir('click'); await flush();
    assert.match(a.el('resultsContainer').innerHTML, /Hospital/);
    assert.match(a.el('dataUpdatedAt').textContent, /Falha/);
});

test('com a cópia publicada, login e nova importação não leem a coleção; marca pendente força o banco', async () => {
    const a = ambiente(); await a.entrar();
    await a.planilha(Array.from({ length: 300 }, (_, i) => ['Hospital ' + i, 'SP', 'São Paulo', 'hospital', 'Amil']));
    await a.el('confirmUpload').emitir('click');
    assert.equal(a.leituras, 2); assert.equal(a.publicacao.has('pendente'), false);
    await a.auth.signOut(); await a.entrar();
    assert.equal(a.leituras, 2, 'login lê a cópia publicada');
    // 1 duplicado + 1 novo: a checagem de duplicatas usa a cópia (meta + marca), sem ler a coleção.
    await a.planilha([['Hospital 7', 'SP', 'São Paulo', 'hospital', 'Amil'], ['Hospital Novo', 'SP', 'São Paulo', 'hospital', 'Amil']]);
    const envio = a.el('confirmUpload').emitir('click'); await flush();
    await a.el('ignorarDuplicata').emitir('click'); await envio;
    assert.equal(a.leituras, 2); assert.equal(a.escritas, 301); assert.equal(a.publicacao.get('meta').total, 301);
    // Gravação que não chegou a ser publicada: o próximo admin lê o banco completo.
    a.publicacao.set('pendente', { desde: '2026-11-30T00:00:00.000Z' });
    await a.auth.signOut(); await a.entrar();
    assert.equal(a.leituras, 3);
});

test('conta sem documento em admins é desconectada e não lê a rede', async () => {
    const a = ambiente(); await a.entrar('intruso');
    assert.equal(a.auth.currentUser, null);
    assert.equal(a.leituras, 0);
    assert.match(a.el('errorMessage').textContent, /permissão de administrador/);
});

test('importação registra o histórico com a quantidade incluída', async () => {
    const a = ambiente(); await a.entrar();
    await a.planilha([['Hospital A', 'SP', 'São Paulo', 'hospital', 'Amil']]);
    await a.el('confirmUpload').emitir('click');
    assert.equal(a.historico.length, 1);
    assert.equal(a.historico[0].acao, 'importacao');
    assert.equal(a.historico[0].incluidos, 1);
    assert.equal(a.historico[0].uid, 'admin');
});

test('coleta do robô: carrega na prévia, marca Atualizar a rede e registra a origem no histórico', async () => {
    const a = ambiente();
    const coleta = { operadora: 'amil', prefixo: 'amil_27UFs', data: '2026-12-14', json: 'amil/amil_27UFs_2026-12-14.json',
        relatorio: 'amil/amil_27UFs_2026-12-14_relatorio.txt', modo: 'atualizar', total: 1, comparacao: '', alerta: '' };
    const pedidos = [];
    a.externo.buscar = async url => { pedidos.push(url); return { ok: true, json: async () => url.endsWith('manifest.json')
        ? { geradoEm: '2026-12-14T10:30:00Z', coletas: [coleta, { ...coleta, prefixo: 'hapvida_ans', modo: 'base' }] }
        : [{ Nome: 'Hospital A', Estado: 'SP', Cidade: 'São Paulo', Tipo: 'hospital', Operadoras: 'amil', Modalidades: '', Planos: 'Amil 400' }] }; };
    await a.entrar();
    await a.el('tab-upload').emitir('click'); await flush();
    assert.match(pedidos[0], /dados-robos\/manifest\.json$/);
    assert.doesNotMatch(a.el('robosTabela').innerHTML, /hapvida_ans/);
    const botao = { getAttribute: () => '0', disabled: false }; botao.closest = () => botao;
    await a.el('robosTabela').emitir('click', { target: botao }); await flush();
    assert.equal(a.el('modoAtualizacao').checked, true);
    await a.el('confirmUpload').emitir('click');
    assert.equal(a.dados.size, 1);
    assert.equal(a.historico[0].acao, 'atualizacao-rede');
    assert.equal(a.historico[0].operadora, 'amil');
    assert.equal(a.historico[0].detalhe, 'Coleta do robô amil/amil_27UFs_2026-12-14.json');
    assert.equal(a.publicacao.get('meta').operadoras.amil, a.publicacao.get('meta').atualizadoEm);
});

test('admin: sessão só vale na aba em que houve login, e a senha não fica no campo', async () => {
    const guardado = new Map();
    const sessionStorage = { getItem: k => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)), removeItem: k => guardado.delete(k) };
    const a = ambiente(false, { sessionStorage });
    // Sessão que o navegador restaurou sozinho (sem login nesta aba): é encerrada e o login aparece.
    await a.entrar();
    assert.equal(a.auth.currentUser, null);
    assert.equal(a.el('loginOverlay').style.display, 'flex');
    assert.equal(a.el('adminContent').classList.contains('active'), false);
    // Login com e-mail e senha nesta aba: entra e limpa a senha do campo.
    a.auth.signInWithEmailAndPassword = async () => { await a.entrar(); };
    a.el('email').value = 'admin@exemplo.com';
    a.el('password').value = 'segredo';
    await a.el('loginForm').emitir('submit');
    await new Promise(r => setTimeout(r, 0));
    assert.equal(a.el('adminContent').classList.contains('active'), true);
    assert.equal(a.el('password').value, '');
    // Sair: a marca da aba some e o campo de senha continua vazio.
    a.el('password').value = 'digitado-depois';
    await a.auth.signOut();
    assert.equal(guardado.size, 0);
    assert.equal(a.el('password').value, '');
});

test('painel desatualizado ou sem conferência não revisa coleta nem importa', async () => {
    for (const arquivo of ['admin.js', 'rede-data.js']) for (const [conteudo, aviso] of [['// versão nova', /desatualizado/], [null, /Não foi possível conferir/]]) {
        const a = ambiente(), pedidos = []; await a.entrar();
        a.externo.buscar = async url => { pedidos.push(url); return { ok: true, json: async () => ({ geradoEm: '2026-12-14T10:30:00Z',
            coletas: [{ operadora: 'amil', data: '2026-12-14', json: 'amil/x.json', relatorio: 'amil/x.txt', modo: 'atualizar', total: 1, comparacao: '' }] }) }; };
        await a.el('tab-upload').emitir('click'); await flush();
        await a.planilha([['Hospital A', 'SP', 'São Paulo', 'hospital', 'Amil']]);
        a.noAr.set(arquivo, conteudo);
        const botao = { getAttribute: () => '0', disabled: false }; botao.closest = () => botao;
        await a.el('robosTabela').emitir('click', { target: botao }); await flush();
        assert.equal(pedidos.length, 1, 'só o manifest foi lido'); assert.equal(botao.disabled, false);
        await a.el('confirmUpload').emitir('click');
        assert.equal(a.alertas.length, 2); a.alertas.forEach(texto => assert.match(texto, aviso));
        assert.equal(a.escritas, 0); assert.equal(a.publicacao.has('pendente'), false);
        assert.equal(a.el('confirmUpload').disabled, false); assert.equal(a.el('confirmUpload').textContent, 'Confirmar Upload');
    }
});

test('Retomar Upload continua mesmo com versão nova no ar', async () => {
    const a = ambiente(); await a.entrar();
    await a.planilha([['Hospital A', 'SP', 'São Paulo', 'hospital', 'Amil']]);
    const batch = a.db.batch; a.db.batch = () => ({ ...batch(), commit: async () => { throw Error('queda'); } });
    await a.el('confirmUpload').emitir('click');
    assert.equal(a.el('confirmUpload').textContent, 'Retomar Upload'); assert.equal(a.escritas, 0);
    a.db.batch = batch; a.noAr.set('admin.js', '// versão nova');
    await a.el('confirmUpload').emitir('click');
    assert.equal(a.escritas, 1); assert.equal(a.dados.size, 1);
});
