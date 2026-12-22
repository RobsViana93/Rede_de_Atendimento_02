/* Shared data rules. Works in the browser and in Node's offline tests. */
(function (root, factory) {
    const api = factory();
    api.codigo = factory.toString(); // código em execução, para versaoAtual()
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.RedeData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    const OPERADORAS = ['amil', 'amil-selecionada', 'amil-black', 'bradesco', 'sulamerica', 'hapvida', 'liv-saude'];
    const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
    function normalizar(value) {
        return String(value == null ? '' : value).toLowerCase().trim().normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '').replace(/[^\w\s]/g, '').replace(/\s+/g, ' ');
    }
    function escaparHTML(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g,
            c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    }
    function chave(registro) {
        return JSON.stringify([registro.nome, registro.cidade, registro.estado].map(normalizar));
    }
    function operadora(value) {
        const compact = normalizar(value).replace(/\s/g, '');
        return OPERADORAS.find(op => normalizar(op).replace(/\s/g, '') === compact) || null;
    }
    function validar(registro) {
        const erros = [];
        for (const campo of ['nome', 'cidade']) {
            if (typeof registro[campo] !== 'string' || !registro[campo].trim() || registro[campo].length > 300)
                erros.push(campo + ': preencha até 300 caracteres');
        }
        if (!UFS.includes(registro.estado)) erros.push('Estado: informe uma UF válida');
        if (!['hospital', 'clinica', 'laboratorio'].includes(registro.tipo)) erros.push('Tipo inválido');
        if (!Array.isArray(registro.operadoras) || !registro.operadoras.length ||
            registro.operadoras.length > OPERADORAS.length || registro.operadoras.some(op => !OPERADORAS.includes(op)))
            erros.push('Operadoras: selecione ao menos uma operadora válida');
        for (const campo of ['modalidades', 'planos']) {
            if (typeof registro[campo] !== 'string' || registro[campo].length > 10000)
                erros.push(campo + ': limite de 10.000 caracteres');
        }
        if (registro.razaoSocial !== undefined && (typeof registro.razaoSocial !== 'string' || registro.razaoSocial.length > 300))
            erros.push('Razão Social: limite de 300 caracteres');
        return erros;
    }
    function processarLinhas(rows) {
        const registros = [], erros = [], duplicatasInternas = [], vistos = new Map();
        rows.forEach((row, index) => {
            const linha = row.__linha || index + 2;
            const tokens = String(row.Operadoras || '').split(',').map(s => s.trim()).filter(Boolean);
            const desconhecidas = tokens.filter(op => !operadora(op));
            const registro = {
                nome: String(row.Nome || '').trim(), estado: String(row.Estado || '').trim().toUpperCase(),
                cidade: String(row.Cidade || '').trim(), tipo: normalizar(row.Tipo || 'hospital'),
                operadoras: [...new Set(tokens.map(operadora).filter(Boolean))],
                modalidades: String(row.Modalidades || '').trim(), planos: String(row.Planos || '').trim()
            };
            // Razão social (opcional): a busca do portal também encontra o prestador por ela.
            const razao = String(row['Razão Social'] || row['Razao Social'] || '').trim();
            if (razao) registro.razaoSocial = razao;
            const problemas = validar(registro);
            if (desconhecidas.length) problemas.push('Operadoras desconhecidas: ' + desconhecidas.join(', '));
            if (problemas.length) { erros.push({ linha, problemas }); return; }
            const key = chave(registro);
            if (vistos.has(key)) duplicatasInternas.push({ linha, duplicataDe: vistos.get(key) });
            else { vistos.set(key, linha); registros.push(registro); }
        });
        return { registros, erros, duplicatasInternas };
    }
    function indice(registros) {
        const map = new Map();
        registros.forEach(registro => {
            const key = chave(registro);
            if (!map.has(key)) map.set(key, []);
            map.get(key).push(registro);
        });
        return map;
    }
    function criarRepositorio(collection) {
        let dados = [], carregado = false, pendente = null, geracao = 0;
        return {
            async carregar(forcar = false) {
                if (pendente) return pendente;
                if (carregado && !forcar) return dados;
                const atual = geracao;
                const consulta = (async () => {
                    const snapshot = await collection.get({ source: 'server' });
                    if (atual !== geracao) throw new Error('Sessão alterada; carregue os dados novamente.');
                    dados = snapshot.docs.map(doc => {
                        const registro = doc.data();
                        // Normalize legacy spellings for display only, without rewriting documents.
                        return { ...registro, id: doc.id,
                            estado: String(registro.estado || '').trim().toUpperCase(),
                            cidade: String(registro.cidade || ''), nome: String(registro.nome || ''),
                            tipo: normalizar(registro.tipo),
                            operadoras: Array.isArray(registro.operadoras) ? registro.operadoras.map(op => operadora(op) || String(op)) : []
                        };
                    });
                    carregado = true;
                    return dados;
                })();
                pendente = consulta;
                try { return await consulta; }
                finally { if (pendente === consulta) pendente = null; }
            },
            adicionar(registros) {
                const map = new Map(dados.map(item => [item.id, item]));
                registros.forEach(item => map.set(item.id, item));
                dados = [...map.values()];
                return dados;
            },
            remover(ids) { const set = new Set(ids); dados = dados.filter(item => !set.has(item.id)); return dados; },
            limpar() { geracao++; dados = []; carregado = false; pendente = null; }
        };
    }
    // ---------- Publicação: cópia compacta da coleção para a página pública ----------
    // A página pública lê poucos documentos grandes (coleção "publicacao") em vez de um por registro.
    // Textos repetidos (UF, cidade, tipo, operadoras, modalidades, planos) ficam num dicionário.
    const LIMITE_PARTE = 900000; // bytes UTF-8 por documento (o Firestore aceita até 1 MiB)
    function montarPublicacao(registros) {
        const dic = [], pos = new Map();
        const ref = t => { t = String(t == null ? '' : t); if (!pos.has(t)) { pos.set(t, dic.length); dic.push(t); } return pos.get(t); };
        const linhas = registros.map(x => [x.id, String(x.nome || ''), ref(x.estado), ref(x.cidade), ref(x.tipo),
            ref((x.operadoras || []).join(',')), ref(x.modalidades), ref(x.planos), ...(x.razaoSocial ? [String(x.razaoSocial)] : [])]);
        const json = JSON.stringify({ formato: 1, d: dic, r: linhas });
        const bytes = s => new TextEncoder().encode(s).length;
        const partes = [];
        for (let i = 0; i < json.length;) {
            let fim = Math.min(json.length, i + LIMITE_PARTE);
            while (bytes(json.slice(i, fim)) > LIMITE_PARTE) fim = i + Math.floor((fim - i) * 0.9);
            if (fim < json.length && /[\uD800-\uDBFF]/.test(json[fim - 1])) fim--; // não corta par substituto
            partes.push(json.slice(i, fim));
            i = fim;
        }
        return partes;
    }
    function lerPublicacao(partes) {
        const { formato, d, r } = JSON.parse(partes.join(''));
        if (formato !== 1) throw new Error('Formato de publicação desconhecido');
        return r.map(([id, nome, estado, cidade, tipo, operadoras, modalidades, planos, razaoSocial]) => ({
            id, nome, estado: d[estado], cidade: d[cidade], tipo: d[tipo],
            operadoras: d[operadoras].split(',').filter(Boolean), modalidades: d[modalidades], planos: d[planos],
            ...(razaoSocial ? { razaoSocial } : {})
        }));
    }
    // operadora: rede atualizada nesta operação; a data dela entra no mapa meta.operadoras (merge mantém as demais).
    async function publicar(db, colecao, registros, operadora = null) {
        const partes = montarPublicacao(registros);
        const versao = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        const meta = { versao, partes: partes.length, total: registros.length, atualizadoEm: new Date().toISOString() };
        if (operadora) meta.operadoras = { [operadora]: meta.atualizadoEm };
        const batch = db.batch(); // atômico: a página nunca vê partes de versões diferentes gravadas pela metade
        partes.forEach((dados, indice) => batch.set(colecao.doc('parte-' + indice), { versao, indice, dados }));
        batch.set(colecao.doc('meta'), meta, { merge: true });
        batch.delete(colecao.doc('pendente')); // a cópia volta a refletir o banco
        await batch.commit();
        return meta;
    }
    // Repositório da página pública: lê a publicação (meta + partes); sem publicação válida, lê a coleção completa.
    // opcoes.cache ({ ler, gravar }) guarda a última publicação válida no aparelho: se a versão não mudou, só o
    // "meta" é lido do banco; se o banco falhar, a página mostra a cópia guardada (lista.doCache = true).
    // opcoes.tempoLimite (ms) desiste da leitura da publicação que não responde.
    function criarRepositorioPublicado(colecaoPublicacao, colecaoCompleta, opcoes = {}) {
        const { cache = null, tempoLimite = 0 } = opcoes;
        const completo = criarRepositorio(colecaoCompleta);
        let dados = null, pendente = null;
        const montar = (texto, meta) => {
            const lista = lerPublicacao([texto]);
            lista.publicadoEm = meta.atualizadoEm || meta.publicadoEm;
            lista.operadorasAtualizadas = meta.operadoras || {};
            return lista;
        };
        const ler = async guardada => {
            for (let tentativa = 0; tentativa < 2; tentativa++) {
                const meta = await colecaoPublicacao.doc('meta').get();
                if (!meta.exists) break;
                const { versao, partes } = meta.data();
                if (guardada && guardada.versao === versao) return montar(guardada.texto, meta.data());
                const docs = await Promise.all(Array.from({ length: partes }, (_, i) => colecaoPublicacao.doc('parte-' + i).get()));
                if (docs.every(doc => doc.exists && doc.data().versao === versao)) {
                    const texto = docs.map(doc => doc.data().dados).join('');
                    const lista = montar(texto, meta.data());
                    if (cache) Promise.resolve().then(() => cache.gravar({ versao, texto,
                        publicadoEm: meta.data().atualizadoEm, operadoras: meta.data().operadoras || {} })).catch(() => {});
                    return lista;
                }
            }
            return completo.carregar(true);
        };
        const buscar = async () => {
            const guardada = cache ? await Promise.resolve().then(() => cache.ler()).catch(() => null) : null;
            try {
                return await comTempo(ler(guardada), tempoLimite).catch(erro => {
                    if (erro && erro.code === 'tempo') throw erro;
                    return completo.carregar(true).catch(() => { throw erro; });
                });
            } catch (erro) {
                if (!guardada) throw erro;
                const lista = montar(guardada.texto, guardada);
                lista.doCache = true;
                lista.falha = erro;
                return lista;
            }
        };
        return {
            async carregar(forcar = false) {
                if (pendente) return pendente;
                if (dados && !forcar) return dados;
                pendente = buscar();
                try { dados = await pendente; return dados; } finally { pendente = null; }
            }
        };
    }
    function comTempo(promessa, ms) {
        if (!ms) return promessa;
        let timer;
        const limite = new Promise((_, falhar) => {
            timer = setTimeout(() => falhar(Object.assign(new Error('Tempo esgotado'), { code: 'tempo' })), ms);
        });
        return Promise.race([promessa, limite]).finally(() => clearTimeout(timer));
    }
    // Tipo de falha ao carregar a base, para a mensagem da página pública.
    function tipoFalhaCarga(erro, online = true) {
        if (!online) return 'offline';
        const codigo = String((erro && erro.code) || '').replace(/^firestore\//, '');
        if (codigo === 'permission-denied' || codigo === 'unauthenticated') return 'acesso';
        if (codigo === 'tempo' || codigo === 'deadline-exceeded') return 'tempo';
        if (codigo === 'resource-exhausted') return 'limite';
        return 'indisponivel';
    }
    // Repositório do admin: lê a cópia compacta (meta + partes) em vez de um documento por registro.
    // Antes de gravar no banco, o admin marca "publicacao/pendente"; publicar() apaga a marca no mesmo lote.
    // Com a marca presente (publicação falhou ou foi interrompida), a cópia pode estar defasada: lê o banco completo.
    //   carregar()      dados já carregados; na primeira vez, a cópia (ou o banco, se defasada)
    //   sincronizar()   antes de comparar/gravar: 2 leituras (meta + marca); relê as partes só se outra versão foi publicada
    //   carregar(true)  força a leitura completa do banco (botão Recarregar)
    function criarRepositorioAdmin(colecaoCompleta, colecaoPublicacao) {
        const completo = criarRepositorio(colecaoCompleta);
        let dados = [], carregado = false, versao = null, origem = null, geracao = 0, pendente = null;
        const estado = async () => {
            const [meta, marca] = await Promise.all([colecaoPublicacao.doc('meta').get({ source: 'server' }),
                colecaoPublicacao.doc('pendente').get({ source: 'server' })]);
            return { meta: meta.exists ? meta.data() : null, defasada: marca.exists };
        };
        const lerPartes = async meta => {
            const docs = await Promise.all(Array.from({ length: meta.partes },
                (_, i) => colecaoPublicacao.doc('parte-' + i).get({ source: 'server' })));
            if (!docs.every(doc => doc.exists && doc.data().versao === meta.versao)) return null;
            const lista = lerPublicacao(docs.map(doc => doc.data().dados));
            return lista.length === meta.total ? lista : null;
        };
        const executar = modo => {
            if (pendente) return pendente;
            const atual = geracao;
            pendente = (async () => {
                let lista = null, novaVersao = null;
                if (modo !== 'banco') {
                    const { meta, defasada } = await estado();
                    if (meta && !defasada) {
                        if (modo === 'sincronizar' && carregado && origem === 'publicacao' && meta.versao === versao) return dados;
                        lista = await lerPartes(meta);
                        novaVersao = meta.versao;
                    }
                }
                if (!lista) { lista = await completo.carregar(true); novaVersao = null; }
                if (atual !== geracao) throw new Error('Sessão alterada; carregue os dados novamente.');
                dados = lista; carregado = true; versao = novaVersao; origem = novaVersao ? 'publicacao' : 'banco';
                return dados;
            })();
            return pendente.finally(() => { if (atual === geracao) pendente = null; });
        };
        return {
            carregar(forcar = false) { return !forcar && carregado && !pendente ? Promise.resolve(dados) : executar(forcar ? 'banco' : 'inicial'); },
            sincronizar() { return executar('sincronizar'); },
            async marcarAlteracao() { await colecaoPublicacao.doc('pendente').set({ desde: new Date().toISOString() }); },
            publicado(meta) { if (meta && carregado) { versao = meta.versao; origem = 'publicacao'; } },
            origem() { return origem; },
            adicionar(itens) { // inclui ou substitui pelo id (alterações da atualização da rede)
                const map = new Map(dados.map(item => [item.id, item]));
                itens.forEach(item => map.set(item.id, item));
                dados = [...map.values()];
                return dados;
            },
            remover(ids) { const set = new Set(ids); dados = dados.filter(item => !set.has(item.id)); return dados; },
            limpar() { geracao++; completo.limpar(); dados = []; carregado = false; versao = null; origem = null; pendente = null; }
        };
    }
    // Compara o código em execução na aba com os arquivos no ar: uma aba aberta antes de uma publicação
    // continua com as regras antigas. `partes` = [{ arquivo, codigo }]. Falha de rede lança erro.
    async function versaoAtual(partes, buscar) {
        const conferidas = await Promise.all(partes.map(async ({ arquivo, codigo }) => {
            const r = await buscar(arquivo);
            if (!r.ok) throw new Error(arquivo + ': HTTP ' + r.status);
            return (await r.text()).includes(codigo);
        }));
        return conferidas.every(Boolean);
    }
    // Atualização da rede de UMA operadora nas UFs da planilha. Registros com mais de uma
    // operadora ficam fora do escopo e nunca são alterados ou excluídos.
    function calcularAtualizacao(existentes, registros, op) {
        const ufs = new Set(registros.map(r => r.estado));
        const itens = s => String(s ?? '').split(',').map(x => x.trim()).filter(Boolean).sort().join('|');
        const clinicaOuLab = t => t === 'clinica' || t === 'laboratorio';
        const noEscopo = [], foraDoEscopo = [], preservados = [];
        // Planilha de uma origem só mexe nos registros dessa origem: só da ANS (bradesco_ans, amil_ans) preserva as clínicas
        // e laboratórios; só de outra fonte (bradesco_clinicas, amil_laboratorios) preserva os hospitais da ANS. Planilha mista
        // (hapvida_completa) substitui a rede inteira da operadora nas UFs.
        const origens = new Set(registros.map(origemRegistro));
        const origem = origens.size === 1 ? [...origens][0] : null;
        const outraOrigem = e => origem !== null && origemRegistro(e) !== origem;
        existentes.filter(e => ufs.has(e.estado) && (e.operadoras || []).includes(op))
            .forEach(e => (e.operadoras.length > 1 ? foraDoEscopo : outraOrigem(e) ? preservados : noEscopo).push(e));
        const atuais = indice(noEscopo), daOutraOrigem = indice(preservados), usados = new Set();
        const novos = [], alterados = [];
        let iguais = 0, jaNaOutraOrigem = 0;
        registros.forEach(registro => {
            const candidato = (atuais.get(chave(registro)) || []).find(e => !usados.has(e.id));
            // Mesmo nome, cidade e UF já cadastrado pela outra origem: não duplica.
            if (!candidato && daOutraOrigem.has(chave(registro))) { jaNaOutraOrigem++; return; }
            if (!candidato) { novos.push(registro); return; }
            usados.add(candidato.id);
            // Nome e cidade casam pela chave normalizada: mantém a grafia (acentos) já cadastrada.
            // Clínica e laboratório não são distinguidos nas fontes: mantém o tipo já cadastrado.
            const dados = { ...registro, nome: candidato.nome, cidade: candidato.cidade,
                tipo: clinicaOuLab(candidato.tipo) && clinicaOuLab(registro.tipo) ? candidato.tipo : registro.tipo };
            const mudou = dados.tipo !== candidato.tipo || (dados.razaoSocial || '') !== (candidato.razaoSocial || '') ||
                ['modalidades', 'planos'].some(c => itens(candidato[c]) !== itens(dados[c]));
            if (mudou) alterados.push({ id: candidato.id, dados, antes: candidato });
            else iguais++;
        });
        const removidos = noEscopo.filter(e => !usados.has(e.id));
        return { ufs: [...ufs].sort(), novos, alterados, removidos, iguais, foraDoEscopo: foraDoEscopo.length,
            preservados: preservados.length, jaNaOutraOrigem, totalAtual: noEscopo.length };
    }
    // Registro vindo da ANS: as modalidades são só as que o robô da ANS gera (robos/comum.cjs, hospitalAns).
    const MODALIDADES_ANS = new Set(['assistencia hospitalar', 'servicos hospitalares', 'servicos de alta complexidade', 'urgencia e emergencia']);
    function deFonteAns(registro) {
        const itens = String(registro.modalidades || '').split(',').map(m => normalizar(m).trim()).filter(Boolean);
        return itens.length > 0 && itens.every(m => MODALIDADES_ANS.has(m));
    }
    // Laboratórios e SADT dos PDFs da Bradesco (robos/bradesco-laboratorios.cjs) levam esta modalidade.
    const MODALIDADE_SADT = 'Exames laboratoriais e de diagnóstico (SADT)';
    // Origem de um registro: 'ans' (hospitais da ANS), 'sadt' (PDFs de laboratórios) ou 'outra' (demais fontes).
    function origemRegistro(registro) {
        if (deFonteAns(registro)) return 'ans';
        return normalizar(registro.modalidades).trim() === normalizar(MODALIDADE_SADT) ? 'sadt' : 'outra';
    }
    function criarAtualizacao(collection, plano, tamanho = 400) {
        if (!Number.isInteger(tamanho) || tamanho < 1 || tamanho > 400) throw new Error('Tamanho de lote inválido');
        const itens = [
            ...plano.novos.map(dados => ({ ref: collection.doc(), dados })),
            ...plano.alterados.map(a => ({ ref: collection.doc(a.id), dados: a.dados })),
            ...plano.removidos.map(e => ({ ref: collection.doc(e.id), excluir: true }))
        ];
        return { itens, confirmados: 0, tamanho, atualizacao: true };
    }
    function criarImportacao(collection, registros, tamanho = 400) {
        if (!Number.isInteger(tamanho) || tamanho < 1 || tamanho > 400) throw new Error('Tamanho de lote inválido');
        return { itens: registros.map(dados => ({ ref: collection.doc(), dados })), confirmados: 0, tamanho };
    }
    async function enviarImportacao(db, importacao, onLote = () => {}, onProgresso = () => {}, antesDoLote = () => {}) {
        while (importacao.confirmados < importacao.itens.length) {
            antesDoLote();
            const lote = [];
            let bytes = 0;
            for (const item of importacao.itens.slice(importacao.confirmados, importacao.confirmados + importacao.tamanho)) {
                // Conservative UTF-8 request estimate, allowing room for Firestore's wire overhead.
                const tamanho = new TextEncoder().encode(JSON.stringify(item.dados)).length + 1024;
                if (lote.length && bytes + tamanho > 4 * 1024 * 1024) break;
                lote.push(item); bytes += tamanho;
            }
            const batch = db.batch();
            lote.forEach(item => item.excluir ? batch.delete(item.ref) : batch.set(item.ref, item.dados));
            await batch.commit();
            antesDoLote();
            importacao.confirmados += lote.length;
            onLote(lote.filter(item => !item.excluir).map(item => ({ ...item.dados, id: item.ref.id })),
                lote.filter(item => item.excluir).map(item => item.ref.id));
            onProgresso(importacao.confirmados, importacao.itens.length);
        }
    }
    // --- MÉTRICAS DE USO (anônimas, sem cookies) ---
    // metricas/AAAA-MM-DD: contadores do dia, só com estas chaves (as regras do Firestore usam a mesma lista).
    // metricas_termos/AAAA-MM__termo: termo buscado no mês (total e sem resultado).
    const EVENTOS_METRICAS = ['visitas', 'buscas', 'buscasSemResultado', 'comparacoes', 'excelBusca', 'excelComparacao', 'mapa', 'reportes', 'falhasCarga'];
    const CHAVES_METRICAS = [...EVENTOS_METRICAS, ...OPERADORAS.map(op => 'op_' + op), ...UFS.map(uf => 'uf_' + uf)];
    // MAX_CHAVES: as regras conferem cada chave alterada e têm limite de 1000 expressões por pedido.
    const LIMITE_POR_GRAVACAO = 50, LIMITE_TERMO = 5, MAX_TERMOS = 10, MAX_CHAVES = 12;
    // Só letras e espaços, sem acentos, 3 a 40 caracteres: números (CPF, telefone) não são guardados.
    function termoMetrica(texto) {
        const t = normalizar(texto).replace(/\s+/g, ' ').trim();
        return /^[a-z ]{3,40}$/.test(t) ? t : null;
    }
    // Data de Brasília: 'AAAA-MM-DD'.
    function diaMetrica(data = new Date()) {
        return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(data);
    }
    // Buffer da visita → o que gravar: até 12 contadores do dia (com teto por gravação) e até 10 termos.
    // "resto" são os contadores que ficam para a próxima gravação.
    function montarMetricas(contadores, termos, data = new Date()) {
        const dia = diaMetrica(data), mes = dia.slice(0, 7);
        const dados = {}, resto = {};
        for (const [k, v] of Object.entries(contadores)) {
            if (!CHAVES_METRICAS.includes(k) || !Number.isInteger(v) || v <= 0) continue;
            if (Object.keys(dados).length >= MAX_CHAVES) resto[k] = v;
            else dados[k] = Math.min(v, LIMITE_POR_GRAVACAO);
        }
        const lista = [...termos].filter(([t, c]) => termoMetrica(t) === t && c.total > 0).slice(0, MAX_TERMOS)
            .map(([termo, c]) => ({ id: mes + '__' + termo, mes, termo, total: Math.min(c.total, LIMITE_TERMO),
                semResultado: Math.min(c.semResultado || 0, c.total, LIMITE_TERMO) }));
        return { dia, contadores: dados, termos: lista, resto };
    }

    // --- LOGIN DO ADMIN ---
    // Mensagem para o erro do Firebase Auth. Só "e-mail ou senha incorretos" quando é mesmo credencial;
    // os demais casos dizem o motivo e o código, para não esconder problemas de configuração.
    function mensagemErroLogin(error, endereco = '') {
        const code = error && error.code ? String(error.code).toLowerCase() : '';
        const msg = error && error.message ? String(error.message).toUpperCase() : '';
        const detalhe = ' (código: ' + (code || 'desconhecido') + ')';
        if (['auth/user-not-found', 'auth/wrong-password', 'auth/invalid-credential', 'auth/invalid-login-credentials'].includes(code) ||
            /INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_CREDENTIAL/.test(msg))
            return 'E-mail ou senha incorretos. Por favor, verifique os dados e tente novamente.';
        if (code === 'auth/invalid-email') return 'O formato do e-mail é inválido.';
        if (code === 'auth/too-many-requests') return 'Acesso temporariamente bloqueado devido a muitas tentativas. Tente novamente mais tarde.';
        if (code === 'auth/user-disabled') return 'Esta conta foi desativada. Contate o administrador do sistema.';
        if (code === 'auth/network-request-failed') return 'Falha de conexão com a internet. Verifique sua rede e tente novamente.';
        // Chave restrita a outros sites (Google Cloud) ou domínio fora da lista do Firebase Authentication.
        if (code === 'auth/unauthorized-domain' || /PERMISSION_DENIED|REFERER|REFERRER|API_KEY_HTTP/.test(msg))
            return 'Login bloqueado para este endereço' + (endereco ? ' (' + endereco + ')' : '') + '. Inclua-o nas restrições de ' +
                'sites da chave no Google Cloud e nos domínios autorizados do Firebase Authentication' + detalhe + '.';
        if (code === 'auth/operation-not-allowed') return 'O login por e-mail e senha está desativado no Firebase Authentication' + detalhe + '.';
        return 'Não foi possível entrar. Tente novamente; se o problema continuar, avise o responsável pelo portal' + detalhe + '.';
    }

    // --- COMPARAÇÃO DE PLANOS ---
    // "Ouro (apenas acomodação QP)" e "Ouro (exceto Ouro II)" contam como Ouro, com a observação; "Todos os planos..." e
    // "A partir do X até o Y" (SulAmérica) cobrem todos os planos da operadora.
    const QUALIFICADOR = /\s*\(((?:apenas|exceto) [^)]*)\)\s*$/i;
    const GENERICO = /^(todos os planos\b|a partir d[oa]\s)/i;
    function planosDe(registro) {
        return String(registro.planos || '').split(',').map(p => p.trim()).filter(Boolean).map(p => {
            const m = p.match(QUALIFICADOR);
            return { nome: m ? p.slice(0, m.index).trim() : p, obs: m ? m[1] : '', generico: GENERICO.test(p) };
        });
    }
    // { operadora: [{ plano, total }] }, mais usados primeiro; os genéricos não viram opção.
    function catalogoPlanos(registros) {
        const contagem = {};
        for (const r of registros) {
            const ops = r.operadoras || [];
            for (const p of planosDe(r)) {
                if (p.generico) continue;
                for (const op of ops) {
                    const mapa = contagem[op] || (contagem[op] = new Map());
                    mapa.set(p.nome, (mapa.get(p.nome) || 0) + 1);
                }
            }
        }
        return Object.fromEntries(Object.entries(contagem).map(([op, mapa]) => [op,
            [...mapa].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([plano, total]) => ({ plano, total }))]));
    }
    // Célula da comparação: null (não cobre) ou { obs } (cobre; obs = observação de acomodação ou "todos os planos").
    function cobertura(registro, coluna) {
        if (!(registro.operadoras || []).includes(coluna.operadora)) return null;
        const alvo = normalizar(coluna.plano);
        let generico = null;
        for (const p of planosDe(registro)) {
            if (p.generico) generico = { obs: 'todos os planos' };
            else if (normalizar(p.nome) === alvo) return { obs: p.obs };
        }
        return generico;
    }
    // Mesmo estabelecimento em operadoras diferentes: compara o "núcleo" do nome na mesma cidade, sem o que
    // está entre parênteses, pontuação, artigos, sufixos societários e as palavras Hospital/Maternidade
    // ("HOSPITAL SÃO RAIMUNDO (ICC)" = "HOSPITAL SAO RAIMUNDO"; "GASTROCLINICA" = "HOSPITAL E MATERNIDADE GASTROCLINICA").
    // Hospital só se junta com hospital; clínica e laboratório, entre si.
    const PALAVRAS_IGNORADAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'ltda', 'sa', 'sc', 's', 'a', 'c', 'me', 'eireli', 'epp', 'cia',
        'hospital', 'hosp', 'maternidade', 'mat']);
    const palavrasDoNome = s => normalizar(s).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
    const nucleoDoNome = (nome, comParenteses) => palavrasDoNome(comParenteses ? nome : String(nome || '').replace(/\([^)]*\)/g, ' '))
        .filter(p => !PALAVRAS_IGNORADAS.has(p)).join(' ') || palavrasDoNome(nome).join(' ');
    function chaveEstabelecimento(registro) {
        return JSON.stringify([nucleoDoNome(registro.nome), normalizar(registro.cidade), registro.estado, registro.tipo === 'hospital']);
    }
    // Agrupa pelo núcleo e desfaz o grupo quando a mesma operadora lista dois nomes diferentes nele: são
    // unidades distintas ("HOSPITAL OTOCLINICA" e "HOSPITAL OTOCLINICA (SUL)" na Amil). Nesse caso cada
    // unidade é separada pelo núcleo com o que está entre parênteses, e as outras operadoras vão para a
    // unidade de mesmo núcleo ("OTOCLINICA SC LTDA" fica com "HOSPITAL OTOCLINICA").
    function agruparEstabelecimentos(registros) {
        const grupos = new Map();
        for (const r of registros) {
            const k = chaveEstabelecimento(r);
            (grupos.get(k) || grupos.set(k, []).get(k)).push(r);
        }
        const resultado = [];
        for (const grupo of grupos.values()) {
            const completo = new Map(grupo.map(r => [r, nucleoDoNome(r.nome, true)]));
            const porOperadora = new Map();
            for (const r of grupo) for (const op of r.operadoras || [])
                (porOperadora.get(op) || porOperadora.set(op, new Set()).get(op)).add(completo.get(r));
            if (![...porOperadora.values()].some(nomes => nomes.size > 1)) { resultado.push(grupo); continue; }
            const unidades = new Map();
            for (const r of grupo) (unidades.get(completo.get(r)) || unidades.set(completo.get(r), []).get(completo.get(r))).push(r);
            resultado.push(...unidades.values());
        }
        return resultado;
    }
    // Estabelecimentos do local cobertos por ao menos uma coluna; com somenteTodas, só os cobertos por todas.
    // Cada linha junta os registros do mesmo estabelecimento (um por operadora, em geral).
    function comparar(registros, colunas, filtro = {}) {
        const cidade = normalizar(filtro.cidade || '');
        const doLocal = registros.filter(r => (!filtro.estado || r.estado === filtro.estado) &&
            (!cidade || normalizar(r.cidade) === cidade) && (!filtro.tipo || r.tipo === filtro.tipo));
        const linhas = [];
        for (const grupo of agruparEstabelecimentos(doLocal)) {
            const celulas = colunas.map(c => grupo.reduce((achou, r) => achou || cobertura(r, c), null));
            const cobertas = celulas.filter(Boolean).length;
            if (!cobertas || (filtro.somenteTodas && cobertas < colunas.length)) continue;
            // Nome exibido: o mais usado entre as operadoras; os demais vão em "também listado como".
            const porNome = new Map();
            for (const r of grupo) {
                const atual = porNome.get(r.nome) || porNome.set(r.nome, { nome: r.nome, operadoras: new Set(), registro: r }).get(r.nome);
                (r.operadoras || []).forEach(op => atual.operadoras.add(op));
            }
            const nomes = [...porNome.values()].sort((a, b) => b.operadoras.size - a.operadoras.size)
                .map(n => ({ nome: n.nome, operadoras: [...n.operadoras], registro: n.registro }));
            linhas.push({ registro: nomes[0].registro, registros: grupo, celulas, cobertas,
                outrosNomes: nomes.slice(1).map(({ nome, operadoras }) => ({ nome, operadoras })) });
        }
        linhas.sort((a, b) => b.cobertas - a.cobertas || normalizar(a.registro.nome).localeCompare(normalizar(b.registro.nome)));
        const totais = colunas.map((_, i) => linhas.filter(l => l.celulas[i]).length);
        return { linhas, totais };
    }

    return { OPERADORAS, UFS, normalizar, escaparHTML, chave, operadora, validar, processarLinhas,
        indice, criarRepositorio, criarImportacao, enviarImportacao, calcularAtualizacao, criarAtualizacao,
        montarPublicacao, lerPublicacao, publicar, criarRepositorioPublicado, criarRepositorioAdmin,
        planosDe, catalogoPlanos, cobertura, chaveEstabelecimento, agruparEstabelecimentos, comparar, mensagemErroLogin,
        CHAVES_METRICAS, termoMetrica, diaMetrica, montarMetricas, tipoFalhaCarga, MODALIDADE_SADT, origemRegistro, versaoAtual };
});
