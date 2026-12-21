// =================================================
// script.js — Página pública de pesquisa
// Versão 2.0: busca sem acentos, debounce, filtros
// avançados (tipo/UF), paginação e contagem de resultados
// =================================================

document.addEventListener('DOMContentLoaded', () => {

    // --- CONFIGURAÇÃO ---
    const LOTE = 50; // resultados exibidos por página

    // --- VARIÁVEIS GLOBAIS ---
    const hospitaisCollection = db.collection('hospitais');
    // Lê a cópia compacta publicada pelo admin (poucas leituras); sem ela, lê a coleção completa.
    const repositorio = RedeData.criarRepositorioPublicado(db.collection('publicacao'), hospitaisCollection,
        { cache: criarCacheBase(), tempoLimite: 25000 });
    const refreshDataBtn = document.getElementById('refreshDataBtn');
    const dataUpdatedAt = document.getElementById('dataUpdatedAt');
    let carregando = false;
    let dadosHospitais = [];
    let resultadosFiltrados = [];
    let limiteExibicao = LOTE;

    // --- ELEMENTOS DO DOM ---
    const searchInput = document.getElementById('searchInput');
    const resultsContainer = document.getElementById('resultsContainer');
    const loading = document.getElementById('loading');
    const noResults = document.getElementById('noResults');
    const resultSummary = document.getElementById('resultSummary');
    const checkboxes = document.querySelectorAll('.op-cartao input');
    const planoFilter = document.getElementById('planoFilter');
    const planoAjuda = document.getElementById('planoAjuda');
    const filtrosAplicados = document.getElementById('filtrosAplicados');
    const anuncioResultados = document.getElementById('anuncioResultados');
    const clearBtn = document.getElementById('clearBtn');
    const searchBtn = document.getElementById('searchBtn');
    const limparTexto = document.getElementById('limparTexto');
    const clearCount = document.getElementById('clearCount');
    const tipoFilter = document.getElementById('tipoFilter');
    const estadoFilter = document.getElementById('estadoFilter');
    const allOperatorsBtn = document.getElementById('allOperators');
    const noneOperatorsBtn = document.getElementById('noneOperators');

    // --- FUNÇÕES AUXILIARES ---
    const NOMES_OPERADORAS = {
        'amil': 'Amil',
        'amil-selecionada': 'Amil Selecionada',
        'amil-black': 'Amil Black',
        'bradesco': 'Bradesco',
        'sulamerica': 'Sul América',
        'hapvida': 'Hapvida',
        'liv-saude': 'Liv Saúde'
    };

    const NOMES_TIPOS = {
        'hospital': 'Hospital',
        'laboratorio': 'Laboratório',
        'clinica': 'Clínica'
    };

    const LOGOS = { 'amil': 'amil', 'amil-selecionada': 'amil', 'amil-black': 'amil', 'bradesco': 'bradesco', 'sulamerica': 'sulamerica',
        'hapvida': 'hapvida', 'liv-saude': 'liv-saude' };
    const TIPOS_VISUAIS = { hospital: 'fa-hospital', clinica: 'fa-stethoscope', laboratorio: 'fa-flask', outro: 'fa-house-medical' };

    const getOperadoraNome = (op) => NOMES_OPERADORAS[op] || op;
    const getTipoNome = (tipo) => NOMES_TIPOS[tipo] || (tipo || '').toString();

    // Busca do estabelecimento no Google Maps (nome + cidade + UF): endereço e telefone sem depender da base.
    function urlMapa(h) {
        const local = [h.nome, [h.cidade, h.estado].filter(Boolean).join(' - ')].filter(Boolean).join(', ');
        return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(local);
    }

    // Normaliza texto para comparação: minúsculas, sem acentos
    function normalizar(str) {
        if (!str) return '';
        return str.toString()
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');
    }

    // Escapa HTML para evitar injeção em dados cadastrados
    function escaparHTML(str) {
        if (str === null || str === undefined) return '';
        return str.toString()
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    const mostrarLoading = () => {
        loading.classList.remove('hidden');
        noResults.classList.add('hidden');
    };

    const esconderLoading = () => {
        loading.classList.add('hidden');
    };

    // Debounce para não filtrar a cada tecla
    function debounce(fn, delay = 250) {
        let timer;
        return (...args) => {
            clearTimeout(timer);
            timer = setTimeout(() => fn(...args), delay);
        };
    }

    // --- ATUALIZA ESTADO VISUAL DOS CHECKBOXES ---
    function atualizarCheckboxVisuals() {
        document.querySelectorAll('.op-cartao').forEach(item => {
            const input = item.querySelector('input[type="checkbox"]');
            item.classList.toggle('selected', input.checked);
        });
        atualizarPlanos();
    }

    // --- PLANO: só com uma operadora marcada (os planos são de cada operadora) ---
    let catalogoBusca = null, catalogoDe = null;
    function atualizarPlanos() {
        if (!planoFilter) return;
        const marcadas = Array.from(checkboxes).filter(cb => cb.checked).map(cb => cb.id);
        const anterior = planoPendente || planoFilter.value;
        if (dadosHospitais.length) planoPendente = ''; // o plano do link só é conferido com a base carregada
        if (catalogoDe !== dadosHospitais) { catalogoBusca = RedeData.catalogoPlanos(dadosHospitais); catalogoDe = dadosHospitais; }
        const planos = marcadas.length === 1 ? (catalogoBusca[marcadas[0]] || []) : [];
        planoFilter.innerHTML = '<option value="">Todos os planos</option>' +
            planos.map(p => `<option value="${escaparHTML(p.plano)}">${escaparHTML(p.plano)}</option>`).join('');
        planoFilter.disabled = !planos.length;
        planoFilter.value = planos.some(p => p.plano === anterior) ? anterior : '';
        if (planoAjuda) planoAjuda.textContent = marcadas.length !== 1
            ? 'Deixe só uma operadora marcada para escolher o plano.'
            : planos.length ? 'Mostra só os locais que atendem o plano escolhido.'
            : 'Esta operadora não informa os planos na base.';
    }

    function colunaPlano() {
        const marcadas = Array.from(checkboxes).filter(cb => cb.checked).map(cb => cb.id);
        return planoFilter && planoFilter.value && marcadas.length === 1 ? { operadora: marcadas[0], plano: planoFilter.value } : null;
    }

    // --- LINK DA BUSCA: os filtros ficam no endereço (?q=&tipo=&uf=&op=&plano=) para copiar e compartilhar ---
    const temURL = typeof URLSearchParams !== 'undefined' && typeof location !== 'undefined' && typeof history !== 'undefined';
    let planoPendente = '';
    function filtrosParaURL() {
        const p = new URLSearchParams();
        const texto = searchInput.value.trim();
        if (texto) p.set('q', texto);
        if (tipoFilter && tipoFilter.value) p.set('tipo', tipoFilter.value);
        if (estadoFilter && estadoFilter.value) p.set('uf', estadoFilter.value);
        const marcadas = Array.from(checkboxes).filter(cb => cb.checked).map(cb => cb.id);
        if (marcadas.length < checkboxes.length) p.set('op', marcadas.join(',') || 'nenhuma');
        if (planoFilter && planoFilter.value) p.set('plano', planoFilter.value);
        return p.toString();
    }
    function atualizarURL() {
        if (!temURL) return;
        const busca = filtrosParaURL();
        const url = location.pathname + (busca ? '?' + busca : '') + location.hash;
        if (url !== location.pathname + location.search + location.hash) history.replaceState(null, '', url);
    }
    function aplicarURL() {
        if (!temURL || !location.search) return;
        const p = new URLSearchParams(location.search);
        if (p.has('q')) searchInput.value = p.get('q').slice(0, 100);
        const opcao = (select, valor) => select && valor && Array.from(select.options).some(o => o.value === valor);
        if (opcao(tipoFilter, p.get('tipo'))) tipoFilter.value = p.get('tipo');
        if (opcao(estadoFilter, p.get('uf'))) estadoFilter.value = p.get('uf');
        if (p.has('op')) {
            const ops = p.get('op').split(',');
            checkboxes.forEach(cb => { cb.checked = ops.includes(cb.id); });
        }
        planoPendente = (p.get('plano') || '').slice(0, 100);
    }

    // --- COPIAR (informações de um estabelecimento ou o link da busca) ---
    async function copiarTexto(texto) {
        try {
            await navigator.clipboard.writeText(texto);
            return true;
        } catch (e) {
            const campo = document.createElement('textarea');
            campo.value = texto;
            campo.setAttribute('readonly', '');
            campo.style.position = 'fixed';
            campo.style.opacity = '0';
            document.body.appendChild(campo);
            campo.select();
            let ok = false;
            try { ok = document.execCommand('copy'); } catch (erro) { ok = false; }
            campo.remove();
            return ok;
        }
    }
    function textoEstabelecimento(h) {
        const coluna = colunaPlano();
        const cobre = coluna && RedeData.cobertura(h, coluna);
        return [
            h.nome,
            [getTipoNome(h.tipo), [h.cidade, h.estado].filter(Boolean).join('/')].filter(Boolean).join(' · '),
            'Atende: ' + (h.operadoras || []).map(getOperadoraNome).join(', '),
            cobre ? 'Plano ' + coluna.plano + (cobre.obs ? ' (' + cobre.obs + ')' : '') : '',
            h.modalidades ? 'Modalidades: ' + h.modalidades : '',
            h.planos ? 'Planos: ' + h.planos : '',
            'Mapa: ' + urlMapa(h),
            'Informação fornecida pelas operadoras; confirme com a operadora antes do agendamento.'
        ].filter(Boolean).join('\n');
    }
    function avisarCopia(botao, ok, textoOriginal) {
        const rotulo = botao.querySelector('span') || botao;
        rotulo.textContent = ok ? 'Copiado!' : 'Não foi possível copiar';
        if (anuncioResultados) anuncioResultados.textContent = ok ? 'Copiado para a área de transferência.' : 'Não foi possível copiar.';
        setTimeout(() => { rotulo.textContent = textoOriginal; }, 2000);
    }
    resultsContainer.addEventListener('click', async evento => {
        const botao = evento.target.closest && evento.target.closest('[data-copiar]');
        if (!botao) return;
        const h = resultadosFiltrados.find(r => String(r.id) === botao.getAttribute('data-copiar'));
        if (h) avisarCopia(botao, await copiarTexto(textoEstabelecimento(h)), 'Copiar');
    });
    resultSummary.addEventListener('click', async evento => {
        const botao = evento.target.closest && evento.target.closest('#copiarLinkBusca');
        if (!botao) return;
        atualizarURL();
        avisarCopia(botao, await copiarTexto(location.href), 'Copiar link da busca');
    });

    // --- ETIQUETAS DOS FILTROS APLICADOS (cada uma remove o seu filtro) ---
    function filtrosAtivos() {
        const lista = [];
        const texto = searchInput.value.trim();
        if (texto) lista.push(['texto', '“' + texto + '”']);
        if (tipoFilter && tipoFilter.value) lista.push(['tipo', getTipoNome(tipoFilter.value)]);
        if (estadoFilter && estadoFilter.value) lista.push(['estado', estadoFilter.options[estadoFilter.selectedIndex].text]);
        const marcadas = Array.from(checkboxes).filter(cb => cb.checked).map(cb => cb.id);
        if (marcadas.length && marcadas.length < checkboxes.length)
            lista.push(['operadoras', marcadas.length <= 2 ? marcadas.map(getOperadoraNome).join(' e ') : marcadas.length + ' operadoras']);
        if (planoFilter && planoFilter.value) lista.push(['plano', 'Plano ' + planoFilter.value]);
        return lista;
    }
    function mostrarFiltrosAplicados() {
        if (!filtrosAplicados) return;
        const lista = filtrosAtivos();
        filtrosAplicados.classList.toggle('hidden', !lista.length);
        filtrosAplicados.innerHTML = lista.length ? '<span class="filtros-aplicados-titulo">Filtros:</span>' + lista.map(([chave, texto]) =>
            `<button type="button" class="filtro-chip" data-remover="${chave}" aria-label="Remover filtro: ${escaparHTML(texto)}">` +
            `${escaparHTML(texto)} <i class="fas fa-xmark" aria-hidden="true"></i></button>`).join('') : '';
    }
    function removerFiltro(chave) {
        if (chave === 'texto') searchInput.value = '';
        if (chave === 'tipo' && tipoFilter) tipoFilter.value = '';
        if (chave === 'estado' && estadoFilter) estadoFilter.value = '';
        if (chave === 'plano' && planoFilter) planoFilter.value = '';
        if (chave === 'operadoras') { checkboxes.forEach(cb => cb.checked = true); atualizarCheckboxVisuals(); }
        realizarBusca();
    }
    if (filtrosAplicados) filtrosAplicados.addEventListener('click', evento => {
        const chip = evento.target.closest && evento.target.closest('[data-remover]');
        if (!chip) return;
        removerFiltro(chip.dataset.remover);
        const proximo = filtrosAplicados.querySelector('[data-remover]');
        (proximo || searchInput).focus();
    });

    // --- LÓGICA DE BUSCA E RENDERIZAÇÃO ---
    // "×" no campo só com texto; "Limpar filtros" só com algum filtro ativo, com a quantidade.
    function atualizarLimpar() {
        const texto = !!searchInput.value.trim();
        if (limparTexto) limparTexto.classList.toggle('hidden', !texto);
        if (!clearBtn) return;
        const ativos = [texto, tipoFilter && tipoFilter.value, estadoFilter && estadoFilter.value,
            Array.from(checkboxes).some(cb => !cb.checked), planoFilter && planoFilter.value].filter(Boolean).length;
        clearBtn.classList.toggle('hidden', !ativos);
        if (clearCount) clearCount.textContent = ativos ? String(ativos) : '';
        clearBtn.setAttribute('aria-label', 'Limpar filtros (' + ativos + (ativos === 1 ? ' ativo)' : ' ativos)'));
    }

    function realizarBusca() {
        atualizarLimpar();
        mostrarFiltrosAplicados();
        const termo = normalizar(searchInput.value.trim());
        const filtros = Array.from(checkboxes).filter(cb => cb.checked).map(cb => cb.id);
        const tipoSelecionado = tipoFilter ? tipoFilter.value : '';
        const estadoSelecionado = estadoFilter ? estadoFilter.value.toUpperCase() : '';
        const coluna = colunaPlano();

        if (filtros.length === 0) {
            resultadosFiltrados = [];
            limiteExibicao = LOTE;
            resultSummary.classList.add('hidden');
            noResults.classList.add('hidden');
            resultsContainer.innerHTML = `
                <div class="initial-message">
                    <i class="fas fa-hand-pointer"></i>
                    <h3>Selecione ao menos uma operadora</h3>
                    <p>Escolha uma ou mais operadoras acima para visualizar a rede credenciada disponível.</p>
                </div>`;
            return;
        }

        resultadosFiltrados = dadosHospitais.filter(h => {
            if (!h.nome || !h.operadoras) return false;

            const matchTermo = !termo ||
                normalizar(h.nome).includes(termo) ||
                normalizar(h.razaoSocial).includes(termo) ||
                normalizar(h.cidade).includes(termo) ||
                normalizar(h.estado).includes(termo);

            const matchOperadoras = Array.isArray(h.operadoras) &&
                h.operadoras.some(op => {
                    const opNorm = normalizar(op);
                    return filtros.some(f => f === op || normalizar (f) === opNorm);
                });

            const matchTipo = !tipoSelecionado || normalizar(h.tipo) === normalizar(tipoSelecionado);

            const matchEstado = !estadoSelecionado ||
                normalizar(h.estado).slice(0, 2) === normalizar(estadoSelecionado);

            const matchPlano = !coluna || !!RedeData.cobertura(h, coluna);

            return matchTermo && matchOperadoras && matchTipo && matchEstado && matchPlano;
        });

        // Ordenação alfabética para melhor experiência
        resultadosFiltrados.sort((a, b) =>
            normalizar(a.nome).localeCompare(normalizar(b.nome)));

        limiteExibicao = LOTE;
        mostrarResultados();
        registrarBusca();
        atualizarURL();
        if (anuncioResultados) anuncioResultados.textContent = resultadosFiltrados.length
            ? resultadosFiltrados.length + (resultadosFiltrados.length === 1 ? ' resultado encontrado.' : ' resultados encontrados.')
            : 'Nenhum resultado encontrado.';
    }

    function mostrarResultados() {
        esconderLoading();

        if (resultadosFiltrados.length === 0) {
            noResults.classList.remove('hidden');
            resultSummary.classList.add('hidden');
            resultsContainer.innerHTML = '';
            return;
        }

        noResults.classList.add('hidden');

        const visiveis = resultadosFiltrados.slice(0, limiteExibicao);

        // Resumo de resultados
        const termo = searchInput.value.trim();
        const total = resultadosFiltrados.length;
        let resumo = `<i class="fas fa-circle-check"></i> <strong>${total}</strong> resultado${total === 1 ? '' : 's'} encontrado${total === 1 ? '' : 's'}`;
        if (termo) resumo += ` para "<strong>${escaparHTML(termo)}</strong>"`;
        resultSummary.innerHTML = '<span>' + resumo + '</span>' +
            '<span class="resumo-acoes"><button type="button" id="copiarLinkBusca" class="quick-action-btn"><i class="fas fa-link" aria-hidden="true"></i> <span>Copiar link da busca</span></button>' +
            '<button type="button" id="exportarBusca" class="quick-action-btn"><i class="fas fa-file-excel"></i> Baixar Excel</button></span>';
        resultSummary.classList.remove('hidden');

        const coluna = colunaPlano();
        const resultadosHTML = visiveis.map((h, i) => {
            const tipo = TIPOS_VISUAIS[normalizar(h.tipo)] ? normalizar(h.tipo) : 'outro';
            const local = (escaparHTML(h.cidade) || 'Cidade não informada') + (h.estado ? '/' + escaparHTML(h.estado) : '');
            const cobre = coluna && RedeData.cobertura(h, coluna);
            const planoHTML = cobre ? `<p class="cartao-res-plano"><i class="fas fa-circle-check" aria-hidden="true"></i>
                Atende o plano <strong>${escaparHTML(coluna.plano)}</strong>${cobre.obs ? ` <span>(${escaparHTML(cobre.obs)})</span>` : ''}</p>` : '';
            const operadoras = (h.operadoras || []).map(op => `<li class="op-mini">${LOGOS[op]
                ? `<img src="img/operadoras/${LOGOS[op]}.svg" alt="" width="40" height="14">` : ''}<span>${escaparHTML(getOperadoraNome(op))}</span></li>`).join('');
            const detalhes = h.modalidades || h.planos ? `
                    <details class="cartao-res-detalhes">
                        <summary><i class="fas fa-chevron-right" aria-hidden="true"></i> Modalidades e planos</summary>
                        ${h.modalidades ? `<p><strong>Modalidades:</strong> ${escaparHTML(h.modalidades)}</p>` : ''}
                        ${h.planos ? `<p><strong>Planos:</strong> ${escaparHTML(h.planos)}</p>` : ''}
                    </details>` : '';
            return `
                <article class="cartao-res" aria-labelledby="res-${i}">
                    <div class="cartao-res-topo">
                        <span class="tipo-icone tipo-${tipo}" aria-hidden="true"><i class="fas ${TIPOS_VISUAIS[tipo]}"></i></span>
                        <div class="cartao-res-cab">
                            <h3 class="cartao-res-nome" id="res-${i}">${escaparHTML(h.nome)}</h3>
                            ${h.razaoSocial ? `<p class="cartao-res-razao">${escaparHTML(h.razaoSocial)}</p>` : ''}
                            <p class="cartao-res-meta">
                                <span class="tag-tipo tipo-${tipo}">${escaparHTML(getTipoNome(h.tipo)) || 'Estabelecimento'}</span>
                                <span><i class="fas fa-location-dot" aria-hidden="true"></i> ${local}</span>
                            </p>
                        </div>
                    </div>
                    <div class="cartao-res-corpo">
                        ${planoHTML}
                        <div>
                            <p class="cartao-res-rotulo">Atende</p>
                            <ul class="op-minis">${operadoras}</ul>
                        </div>
                        ${detalhes}
                    </div>
                    <div class="cartao-res-acoes">
                        <a class="mapa-link" href="${escaparHTML(urlMapa(h))}" target="_blank" rel="noopener noreferrer">
                            <i class="fas fa-map-location-dot" aria-hidden="true"></i> Ver no mapa
                        </a>
                        <button type="button" class="copiar-btn" data-copiar="${escaparHTML(h.id)}">
                            <i class="fas fa-copy" aria-hidden="true"></i> <span>Copiar</span>
                        </button>
                        <button type="button" class="reportar-btn" data-reportar="${escaparHTML(h.id)}">
                            <i class="fas fa-flag" aria-hidden="true"></i> Reportar erro
                        </button>
                    </div>
                </article>
            `;
        }).join('');

        // Botão "carregar mais" quando houver mais resultados
        const loadMore = limiteExibicao < resultadosFiltrados.length
            ? `<button id="loadMoreBtn" class="load-more-btn">
                   <i class="fas fa-angle-double-down"></i>
                   Mostrar mais (${resultadosFiltrados.length - limiteExibicao} restantes)
               </button>`
            : '';

        resultsContainer.innerHTML = resultadosHTML + loadMore;

        const btn = document.getElementById('loadMoreBtn');
        if (btn) {
            btn.addEventListener('click', () => {
                limiteExibicao += LOTE;
                mostrarResultados();
            });
        }
    }

    // --- INICIALIZAÇÃO E CARREGAMENTO DE DADOS ---
    function inicializar() {
        mostrarLoading();
        resultsContainer.innerHTML = `
            <div class="initial-message">
                <i class="fas fa-search"></i>
                <h3>Bem-vindo à Rede de Atendimento</h3>
                <p>Digite o nome de um hospital, clínica ou cidade e filtre pelas operadoras desejadas.</p>
            </div>`;
    }

    // --- CARREGAMENTO DOS DADOS DO FIREBASE ---
    // Cópia da última publicação válida no aparelho (IndexedDB): usada quando o banco não responde.
    function criarCacheBase() {
        if (typeof indexedDB === 'undefined') return null;
        const abrir = () => new Promise((ok, falhar) => {
            const pedido = indexedDB.open('rede-atendimento', 1);
            pedido.onupgradeneeded = () => pedido.result.createObjectStore('base');
            pedido.onsuccess = () => ok(pedido.result);
            pedido.onerror = () => falhar(pedido.error);
        });
        const usar = (modo, acao) => abrir().then(banco => new Promise((ok, falhar) => {
            const tx = banco.transaction('base', modo);
            const pedido = acao(tx.objectStore('base'));
            tx.oncomplete = () => { banco.close(); ok(pedido.result || null); };
            tx.onerror = tx.onabort = () => { banco.close(); falhar(tx.error); };
        }));
        return {
            ler: () => usar('readonly', loja => loja.get('publicacao')),
            gravar: valor => usar('readwrite', loja => loja.put(valor, 'publicacao'))
        };
    }
    const MENSAGENS_FALHA = {
        offline: 'Você está sem conexão com a internet.',
        acesso: 'O acesso à base de dados foi negado.',
        tempo: 'A base de dados demorou demais para responder.',
        limite: 'A base de dados atingiu o limite de consultas por hoje.',
        indisponivel: 'O serviço da base de dados está indisponível no momento.'
    };
    const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;
    const formatarData = iso => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    let falhasSeguidas = 0, novaTentativa = null;
    function agendarNovaTentativa() {
        if (novaTentativa || falhasSeguidas !== 1) return; // uma tentativa automática; depois, só pelo botão
        novaTentativa = setTimeout(() => { novaTentativa = null; carregarDados(true); }, 8000);
    }
    window.addEventListener('online', () => { if (falhasSeguidas || (dadosHospitais && dadosHospitais.doCache)) carregarDados(true); });

    async function carregarDados(forcar = false) {
        if (carregando) return;
        carregando = true;
        refreshDataBtn.disabled = true;
        mostrarLoading();
        try {
        dadosHospitais = await repositorio.carregar(forcar);
        contar('visitas');
        esconderLoading();
        if (dadosHospitais.doCache) {
            const tipo = RedeData.tipoFalhaCarga(dadosHospitais.falha, online());
            console.error('Base exibida pela cópia guardada:', dadosHospitais.falha);
            contar('falhasCarga');
            falhasSeguidas++;
            dataUpdatedAt.textContent = MENSAGENS_FALHA[tipo] + ' Não foi possível buscar a atualização mais recente. ' +
                'Exibindo a base de ' + formatarData(dadosHospitais.publicadoEm) + ', guardada neste aparelho.';
            agendarNovaTentativa();
        } else {
            falhasSeguidas = 0;
            dataUpdatedAt.textContent = dadosHospitais.publicadoEm
                ? 'Dados atualizados em ' + formatarData(dadosHospitais.publicadoEm)
                : 'Dados atualizados às ' + new Date().toLocaleTimeString('pt-BR');
        }
        mostrarOperadorasAtualizadas(dadosHospitais.operadorasAtualizadas || {});
        atualizarPlanos();
        atualizarHero();
        if (comparador && !comparador.classList.contains('hidden')) prepararComparador();

        if (dadosHospitais.length > 0) {
            realizarBusca();
        } else {
            resultadosFiltrados = [];
            resultSummary.classList.add('hidden');
            noResults.classList.add('hidden');
            esconderLoading();
            resultsContainer.innerHTML = `
                <div class="initial-message">
                    <i class="fas fa-database"></i>
                    <h3>Nenhum dado encontrado</h3>
                    <p>Ainda não há estabelecimentos cadastrados no sistema.</p>
                </div>`;
        }
        } catch (error) {
        console.error('Erro ao conectar com Firebase:', error);
        esconderLoading();
        const tipo = RedeData.tipoFalhaCarga(error, online());
        contar('falhasCarga');
        falhasSeguidas++;
        if (dadosHospitais.length) {
            // Preserve the last successful result if a manual refresh fails.
            dataUpdatedAt.textContent = 'Falha na atualização. ' + MENSAGENS_FALHA[tipo] + ' Os dados exibidos continuam os de antes.';
            realizarBusca();
            return;
        }
        const automatica = falhasSeguidas === 1;
        dataUpdatedAt.textContent = automatica ? 'Falha ao carregar. Tentando de novo em alguns segundos...' : 'Falha ao carregar.';
        resultsContainer.innerHTML = `
            <div class="initial-message error-message-box" role="alert">
                <i class="fas fa-exclamation-triangle"></i>
                <h3>Não foi possível carregar a rede credenciada</h3>
                <p>${escaparHTML(MENSAGENS_FALHA[tipo])} ${tipo === 'offline'
                    ? 'A página tenta de novo sozinha quando a conexão voltar.'
                    : automatica ? 'Vamos tentar de novo automaticamente.'
                    : 'Tente novamente em alguns minutos. Se o problema continuar, o serviço pode estar em manutenção.'}</p>
                <button type="button" class="quick-action-btn" data-tentar-novamente><i class="fas fa-rotate-right"></i> Tentar novamente</button>
            </div>`;
        resultsContainer.querySelector('[data-tentar-novamente]').addEventListener('click', () => {
            clearTimeout(novaTentativa); novaTentativa = null; carregarDados(true);
        });
        if (tipo !== 'offline') agendarNovaTentativa();
        } finally {
            carregando = false;
            refreshDataBtn.disabled = false;
        }
    }
    refreshDataBtn.addEventListener('click', () => carregarDados(true));

    // --- FAIXA DO TOPO: quantos estabelecimentos há na base (a mesma regra de agrupamento do comparador) ---
    const heroTotal = document.getElementById('heroTotal');
    let heroDe = null;
    function atualizarHero() {
        if (!heroTotal || heroDe === dadosHospitais) return;
        heroDe = dadosHospitais;
        const total = dadosHospitais.length ? RedeData.agruparEstabelecimentos(dadosHospitais).length : 0;
        heroTotal.classList.toggle('hidden', !total);
        heroTotal.querySelector('span').innerHTML = total.toLocaleString('pt-BR') +
            ' <span class="so-largo">estabelecimentos</span><span class="so-estreito">locais</span>';
    }

    // --- DATA DA ÚLTIMA ATUALIZAÇÃO DE CADA REDE ---
    const operadorasAtualizadas = document.getElementById('operadorasAtualizadas');
    function mostrarOperadorasAtualizadas(mapa) {
        if (!operadorasAtualizadas) return;
        const itens = Object.entries(mapa).sort(([a], [b]) => getOperadoraNome(a).localeCompare(getOperadoraNome(b)))
            .map(([op, data]) => escaparHTML(getOperadoraNome(op)) + ' ' +
                new Date(data).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }));
        operadorasAtualizadas.innerHTML = itens.length ? '<i class="fas fa-history"></i> Redes atualizadas em: ' + itens.join(' · ') : '';
        operadorasAtualizadas.classList.toggle('hidden', !itens.length);
    }

    // --- REPORTAR ERRO EM UM ESTABELECIMENTO ---
    const reporteDialog = document.getElementById('reporteDialog');
    const reporteForm = document.getElementById('reporteForm');
    const reporteStatus = document.getElementById('reporteStatus');
    const reportados = new Set(); // um reporte por estabelecimento a cada abertura da página
    let reporteAtual = null;
    resultsContainer.addEventListener('click', evento => {
        const id = evento.target?.closest?.('[data-reportar]')?.getAttribute('data-reportar');
        const registro = id && dadosHospitais.find(h => h.id === id);
        if (!registro || !reporteDialog || !reporteDialog.showModal) return;
        reporteAtual = registro;
        document.getElementById('reporteNome').textContent = registro.nome + ' — ' + (registro.cidade || '') + '/' + (registro.estado || '');
        reporteForm.reset();
        reporteStatus.textContent = reportados.has(id) ? 'Você já reportou este estabelecimento. Obrigado!' : '';
        document.getElementById('reporteEnviar').disabled = reportados.has(id);
        reporteDialog.showModal();
    });
    if (reporteDialog) document.getElementById('reporteCancelar').addEventListener('click', () => reporteDialog.close());
    if (reporteForm) reporteForm.addEventListener('submit', async evento => {
        evento.preventDefault();
        const mensagem = document.getElementById('reporteMensagem').value.trim();
        const contato = document.getElementById('reporteContato').value.trim();
        if (!reporteAtual || mensagem.length < 5) { reporteStatus.textContent = 'Descreva o erro em pelo menos 5 caracteres.'; return; }
        const enviar = document.getElementById('reporteEnviar');
        enviar.disabled = true;
        reporteStatus.textContent = 'Enviando...';
        try {
            await db.collection('reportes').add({
                hospitalId: String(reporteAtual.id).slice(0, 40), nome: String(reporteAtual.nome || '').slice(0, 300),
                mensagem: mensagem.slice(0, 1000), ...(contato ? { contato: contato.slice(0, 200) } : {}),
                criadoEm: firebase.firestore.FieldValue.serverTimestamp(), status: 'aberto'
            });
            reportados.add(reporteAtual.id);
            contar('reportes', null);
            reporteStatus.textContent = 'Obrigado! A equipe vai revisar.';
            setTimeout(() => reporteDialog.close(), 1500);
        } catch (e) {
            console.error('Falha ao enviar reporte:', e);
            reporteStatus.textContent = 'Não foi possível enviar. Tente novamente.';
            enviar.disabled = false;
        }
    });

    // --- EVENT LISTENERS ---
    const buscarDebounced = debounce(realizarBusca, 250);

    if (searchInput) {
        searchInput.addEventListener('input', () => { atualizarLimpar(); buscarDebounced(); });
    }

    if (limparTexto) {
        limparTexto.addEventListener('click', () => {
            searchInput.value = '';
            realizarBusca();
            searchInput.focus();
        });
    }

    if (searchBtn) {
        searchBtn.addEventListener('click', realizarBusca);
    }

    if (checkboxes.length > 0) {
        checkboxes.forEach(cb => {
            cb.addEventListener('change', () => {
                atualizarCheckboxVisuals();
                realizarBusca();
            });
        });
    }

    if (allOperatorsBtn) {
        allOperatorsBtn.addEventListener('click', () => {
            checkboxes.forEach(cb => cb.checked = true);
            atualizarCheckboxVisuals();
            realizarBusca();
        });
    }

    if (noneOperatorsBtn) {
        noneOperatorsBtn.addEventListener('click', () => {
            checkboxes.forEach(cb => cb.checked = false);
            atualizarCheckboxVisuals();
            realizarBusca();
        });
    }

    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            searchInput.value = '';
            checkboxes.forEach(cb => cb.checked = true);
            if (tipoFilter) tipoFilter.value = '';
            if (estadoFilter) estadoFilter.value = '';
            if (planoFilter) planoFilter.value = '';
            atualizarCheckboxVisuals();
            realizarBusca();
            searchInput.focus();
        });
    }

    if (tipoFilter) tipoFilter.addEventListener('change', realizarBusca);
    if (planoFilter) planoFilter.addEventListener('change', realizarBusca);
    if (estadoFilter) estadoFilter.addEventListener('change', realizarBusca);

    // --- EXPORTAÇÃO PARA EXCEL (SheetJS carregado só no primeiro uso) ---
    let xlsxCarregando = null;
    function carregarXlsx() {
        if (window.XLSX) return Promise.resolve(window.XLSX);
        return xlsxCarregando || (xlsxCarregando = new Promise((ok, falha) => {
            const s = document.createElement('script');
            s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
            s.onload = () => ok(window.XLSX);
            s.onerror = () => { xlsxCarregando = null; falha(new Error('Não foi possível carregar o gerador de Excel.')); };
            document.head.appendChild(s);
        }));
    }
    const nomeArquivo = partes => partes.filter(Boolean).join('_').normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/[^\w-]+/g, '-').replace(/-+/g, '-').toLowerCase() + '_' + new Date().toISOString().slice(0, 10) + '.xlsx';
    async function baixarExcel(linhas, colunas, aba, arquivo, botao) {
        if (botao) botao.disabled = true;
        try {
            const XLSX = await carregarXlsx();
            const ws = XLSX.utils.json_to_sheet(linhas, { header: colunas });
            ws['!cols'] = colunas.map(c => ({ wch: Math.min(60, Math.max(10, c.length + 2)) }));
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, aba);
            XLSX.writeFile(wb, arquivo);
        } catch (e) {
            alert(e.message);
        } finally { if (botao) botao.disabled = false; }
    }
    resultSummary.addEventListener('click', evento => {
        const botao = evento.target?.closest?.('#exportarBusca');
        if (!botao || !resultadosFiltrados.length) return;
        const linhas = resultadosFiltrados.map(h => ({
            'Nome': h.nome, 'Razão Social': h.razaoSocial || '', 'Tipo': getTipoNome(h.tipo), 'Cidade': h.cidade, 'UF': h.estado,
            'Operadoras': (h.operadoras || []).map(getOperadoraNome).join(', '), 'Modalidades': h.modalidades || '', 'Planos': h.planos || '',
            'Mapa': urlMapa(h)
        }));
        baixarExcel(linhas, ['Nome', 'Razão Social', 'Tipo', 'Cidade', 'UF', 'Operadoras', 'Modalidades', 'Planos', 'Mapa'],
            'Rede', nomeArquivo(['rede', searchInput.value.trim(), estadoFilter && estadoFilter.value]), botao);
        contar('excelBusca', null);
    });

    // --- COMPARAR PLANOS ---
    const abaBusca = document.getElementById('abaBusca');
    const abaComparar = document.getElementById('abaComparar');
    const painelBusca = document.getElementById('painelBusca');
    const comparador = document.getElementById('comparador');
    const cmpEstado = document.getElementById('cmpEstado');
    const cmpCidade = document.getElementById('cmpCidade');
    const cmpTipo = document.getElementById('cmpTipo');
    const cmpColunas = document.getElementById('cmpColunas');
    const cmpResultado = document.getElementById('cmpResultado');
    const cmpSomenteTodas = document.getElementById('cmpSomenteTodas');
    const cmpExcel = document.getElementById('cmpExcel');
    const cmpImprimir = document.getElementById('cmpImprimir');
    const MAX_COLUNAS = 4, MAX_LINHAS_TELA = 300;
    let catalogo = {}, colunasCmp = [], ultimaComparacao = null;

    function mostrarModo(comparar) {
        if (!comparador || !painelBusca) return;
        painelBusca.classList.toggle('hidden', comparar);
        comparador.classList.toggle('hidden', !comparar);
        abaBusca.classList.toggle('ativa', !comparar); abaBusca.setAttribute('aria-selected', String(!comparar));
        abaComparar.classList.toggle('ativa', comparar); abaComparar.setAttribute('aria-selected', String(comparar));
        if (comparar) prepararComparador();
    }
    if (abaBusca && abaComparar) {
        abaBusca.addEventListener('click', () => mostrarModo(false));
        abaComparar.addEventListener('click', () => mostrarModo(true));
    }

    // Opções derivadas dos dados carregados (refeitas a cada Atualizar dados).
    let dadosDoCatalogo = null;
    function prepararComparador() {
        if (!comparador || dadosDoCatalogo === dadosHospitais) return;
        dadosDoCatalogo = dadosHospitais;
        catalogo = RedeData.catalogoPlanos(dadosHospitais);
        const ufAtual = cmpEstado.value;
        const ufs = [...new Set(dadosHospitais.map(h => h.estado).filter(Boolean))].sort();
        cmpEstado.innerHTML = '<option value="">Escolha o estado</option>' +
            ufs.map(uf => `<option value="${escaparHTML(uf)}">${escaparHTML(uf)}</option>`).join('');
        cmpEstado.value = ufs.includes(ufAtual) ? ufAtual : '';
        preencherCidades();
        if (!colunasCmp.length) colunasCmp = [{ operadora: '', plano: '' }, { operadora: '', plano: '' }];
        desenharColunas();
        compararAgora();
    }
    function preencherCidades() {
        const uf = cmpEstado.value, atual = cmpCidade.value;
        const cidades = [...new Set(dadosHospitais.filter(h => h.estado === uf).map(h => h.cidade).filter(Boolean))]
            .sort((a, b) => normalizar(a).localeCompare(normalizar(b)));
        cmpCidade.innerHTML = '<option value="">Todas as cidades</option>' +
            cidades.map(c => `<option value="${escaparHTML(c)}">${escaparHTML(c)}</option>`).join('');
        cmpCidade.disabled = !uf;
        if (cidades.includes(atual)) cmpCidade.value = atual;
    }
    function desenharColunas() {
        const ops = RedeData.OPERADORAS.filter(op => catalogo[op]);
        cmpColunas.innerHTML = colunasCmp.map((c, i) => `
            <div class="cmp-coluna" data-indice="${i}">
                <span class="cmp-numero">Plano ${i + 1}</span>
                <label class="sr-only" for="cmpOp${i}">Operadora do plano ${i + 1}</label>
                <select id="cmpOp${i}" data-campo="operadora">
                    <option value="">Operadora</option>
                    ${ops.map(op => `<option value="${escaparHTML(op)}"${op === c.operadora ? ' selected' : ''}>${escaparHTML(getOperadoraNome(op))}</option>`).join('')}
                </select>
                <label class="sr-only" for="cmpPlano${i}">Plano ${i + 1}</label>
                <select id="cmpPlano${i}" data-campo="plano"${c.operadora ? '' : ' disabled'}>
                    <option value="">Plano</option>
                    ${(catalogo[c.operadora] || []).map(p => `<option value="${escaparHTML(p.plano)}"${p.plano === c.plano ? ' selected' : ''}>${escaparHTML(p.plano)}</option>`).join('')}
                </select>
                ${colunasCmp.length > 1 ? `<button type="button" class="cmp-remover" data-remover="${i}" aria-label="Remover plano ${i + 1}"><i class="fas fa-times"></i></button>` : ''}
            </div>`).join('');
        document.getElementById('cmpAdicionar').disabled = colunasCmp.length >= MAX_COLUNAS;
    }
    function compararAgora() {
        const colunas = colunasCmp.filter(c => c.operadora && c.plano);
        ultimaComparacao = null;
        cmpExcel.disabled = cmpImprimir.disabled = true;
        if (!cmpEstado.value || !colunas.length) {
            cmpResultado.innerHTML = '<div class="initial-message"><i class="fas fa-table-columns"></i><h3>Monte a comparação</h3>' +
                '<p>Escolha o estado e pelo menos um plano. A cidade e o tipo são opcionais.</p></div>';
            return;
        }
        const filtro = { estado: cmpEstado.value, cidade: cmpCidade.value, tipo: cmpTipo.value, somenteTodas: cmpSomenteTodas.checked };
        const { linhas, totais } = RedeData.comparar(dadosHospitais, colunas, filtro);
        ultimaComparacao = { colunas, filtro, linhas };
        contar('comparacoes', 'cmp:' + JSON.stringify([filtro, colunas]));
        colunas.forEach(c => contar('op_' + c.operadora));
        contar('uf_' + filtro.estado);
        const local = (filtro.cidade ? filtro.cidade + '/' : '') + filtro.estado + (filtro.tipo ? ' — ' + getTipoNome(filtro.tipo) : '');
        if (!linhas.length) {
            cmpResultado.innerHTML = `<p class="cmp-resumo">Nenhum estabelecimento em ${escaparHTML(local)} para esses planos.</p>`;
            return;
        }
        cmpExcel.disabled = cmpImprimir.disabled = false;
        const titulo = c => `${escaparHTML(getOperadoraNome(c.operadora))}<br><strong>${escaparHTML(c.plano)}</strong>`;
        const outroNome = o => `${escaparHTML(o.nome)} (${escaparHTML(o.operadoras.map(getOperadoraNome).join(', '))})`;
        const celula = c => c ? `<td class="cmp-sim"${c.obs ? ` title="${escaparHTML(c.obs)}"` : ''}><i class="fas fa-check" aria-label="cobre"></i>${c.obs ? `<small>${escaparHTML(c.obs)}</small>` : ''}</td>`
            : '<td class="cmp-nao" aria-label="não cobre">—</td>';
        const visiveis = linhas.slice(0, MAX_LINHAS_TELA);
        const aproximados = linhas.some(l => l.outrosNomes.length);
        const atualizadas = dadosHospitais.operadorasAtualizadas || {};
        const datas = [...new Set(colunas.map(c => c.operadora))].filter(op => atualizadas[op])
            .map(op => `${escaparHTML(getOperadoraNome(op))} em ${escaparHTML(new Date(atualizadas[op]).toLocaleDateString('pt-BR'))}`);
        const nomeLinha = l => `<span class="cmp-nome">${escaparHTML(l.registro.nome)}` +
            ` <a class="mapa-link mapa-icone" href="${escaparHTML(urlMapa(l.registro))}" target="_blank" rel="noopener noreferrer"` +
            ` title="Ver no mapa" aria-label="Ver ${escaparHTML(l.registro.nome)} no mapa"><i class="fas fa-map-location-dot"></i></a></span>` +
            `<span class="cmp-local">${escaparHTML(getTipoNome(l.registro.tipo))}${filtro.cidade ? '' : ' · ' + escaparHTML(l.registro.cidade)}</span>` +
            (l.outrosNomes.length ? `<span class="cmp-outros"><i class="fas fa-link" aria-hidden="true"></i> Também listado como: ${l.outrosNomes.map(outroNome).join('; ')}</span>` : '');
        // No celular, cada estabelecimento vira um cartão com os planos em lista (a tabela fica para o computador e a impressão).
        const cartoesCmp = '<ul class="cmp-cartoes">' + visiveis.map(l => `<li class="cmp-cartao">${nomeLinha(l)}<ul class="cmp-cartao-planos">` +
            l.celulas.map((c, i) => `<li class="${c ? 'cmp-sim' : 'cmp-nao'}"><i class="fas ${c ? 'fa-circle-check' : 'fa-circle-xmark'}" aria-hidden="true"></i> ` +
                `<span>${escaparHTML(getOperadoraNome(colunas[i].operadora))} — <strong>${escaparHTML(colunas[i].plano)}</strong>` +
                `${c ? (c.obs ? ` <small>(${escaparHTML(c.obs)})</small>` : '') : ' <small>não cobre</small>'}</span></li>`).join('') +
            '</ul></li>').join('') + '</ul>';
        cmpResultado.innerHTML =
            `<p class="cmp-resumo"><strong>${linhas.length}</strong> estabelecimento${linhas.length === 1 ? '' : 's'} em ${escaparHTML(local)}` +
            (filtro.somenteTodas ? ', cobertos por todos os planos' : '') + '.' +
            (datas.length ? ` <span class="cmp-datas">Redes atualizadas: ${datas.join('; ')}.</span>` : '') + '</p>' +
            cartoesCmp +
            '<div class="cmp-tabela-wrap"><table class="cmp-tabela"><thead><tr><th>Estabelecimento</th>' +
            colunas.map((c, i) => `<th>${titulo(c)}<span class="cmp-total">${totais[i]}</span></th>`).join('') +
            '</tr></thead><tbody>' +
            visiveis.map(l => `<tr><td>${nomeLinha(l)}</td>` + l.celulas.map(celula).join('') + '</tr>').join('') +
            '</tbody></table></div>' +
            (linhas.length > visiveis.length ? `<p class="cmp-resumo">Mostrando ${visiveis.length} de ${linhas.length}. O Excel traz todos.</p>` : '') +
            (aproximados ? '<p class="cmp-nota cmp-nota-aproximado"><i class="fas fa-link" aria-hidden="true"></i> Cada operadora escreve o nome do ' +
                'estabelecimento do seu jeito. Juntamos na mesma linha os nomes parecidos na mesma cidade ("Também listado como"): ' +
                'confira se é mesmo o mesmo local antes de apresentar ao cliente.</p>' : '') +
            '<p class="cmp-nota">Os planos seguem o que cada operadora informa. Na Bradesco, os hospitais usam as linhas da ANS ' +
            '(ex.: "Efetivo") e as clínicas e laboratórios, os nomes do buscador (ex.: "Efetivo IV"). Confirme com a operadora antes de fechar a proposta.</p>';
    }
    if (comparador) {
        cmpEstado.addEventListener('change', () => { preencherCidades(); cmpCidade.value = ''; compararAgora(); });
        cmpCidade.addEventListener('change', compararAgora);
        cmpTipo.addEventListener('change', compararAgora);
        cmpSomenteTodas.addEventListener('change', compararAgora);
        cmpColunas.addEventListener('change', evento => {
            const campo = evento.target?.getAttribute?.('data-campo');
            const i = Number(evento.target?.closest?.('[data-indice]')?.getAttribute('data-indice'));
            if (!campo || !colunasCmp[i]) return;
            colunasCmp[i][campo] = evento.target.value;
            if (campo === 'operadora') { colunasCmp[i].plano = ''; desenharColunas(); document.getElementById('cmpPlano' + i)?.focus(); }
            compararAgora();
        });
        cmpColunas.addEventListener('click', evento => {
            const remover = evento.target?.closest?.('[data-remover]');
            if (!remover) return;
            colunasCmp.splice(Number(remover.getAttribute('data-remover')), 1);
            desenharColunas(); compararAgora();
        });
        document.getElementById('cmpAdicionar').addEventListener('click', () => {
            if (colunasCmp.length >= MAX_COLUNAS) return;
            colunasCmp.push({ operadora: '', plano: '' });
            desenharColunas();
            document.getElementById('cmpOp' + (colunasCmp.length - 1))?.focus();
        });
        cmpExcel.addEventListener('click', () => {
            if (!ultimaComparacao) return;
            const { colunas, filtro, linhas } = ultimaComparacao;
            const nomes = colunas.map(c => getOperadoraNome(c.operadora) + ' — ' + c.plano);
            const dados = linhas.map(l => Object.assign({ 'Estabelecimento': l.registro.nome, 'Tipo': getTipoNome(l.registro.tipo),
                'Cidade': l.registro.cidade, 'UF': l.registro.estado },
                ...nomes.map((n, i) => ({ [n]: l.celulas[i] ? 'Sim' + (l.celulas[i].obs ? ' (' + l.celulas[i].obs + ')' : '') : 'Não' })),
                { 'Também listado como': l.outrosNomes.map(o => o.nome + ' (' + o.operadoras.map(getOperadoraNome).join(', ') + ')').join('; '),
                    'Mapa': urlMapa(l.registro) }));
            baixarExcel(dados, ['Estabelecimento', 'Tipo', 'Cidade', 'UF', ...nomes, 'Também listado como', 'Mapa'], 'Comparação',
                nomeArquivo(['comparacao', filtro.cidade, filtro.estado]), cmpExcel);
            contar('excelComparacao', null);
        });
        cmpImprimir.addEventListener('click', () => window.print());
    }

    // --- MÉTRICAS DE USO (anônimas, sem cookies) ---
    // Junta os eventos da visita e grava de uma vez (ao sair da página ou a cada 2 minutos): 1 gravação
    // de contadores do dia e até 10 termos. Cada coisa conta uma vez por visita.
    const metricas = { contadores: {}, termos: new Map(), vistos: new Set() };
    function contar(chave, unico = chave) {
        if (unico && metricas.vistos.has(unico)) return;
        if (unico) metricas.vistos.add(unico);
        metricas.contadores[chave] = (metricas.contadores[chave] || 0) + 1;
    }
    function registrarTermo(texto, total) {
        const termo = RedeData.termoMetrica(texto);
        if (!termo || metricas.vistos.has('termo:' + termo)) return;
        metricas.vistos.add('termo:' + termo);
        contar('buscas', null);
        if (!total) contar('buscasSemResultado', null);
        const atual = metricas.termos.get(termo) || { total: 0, semResultado: 0 };
        atual.total++; if (!total) atual.semResultado++;
        metricas.termos.set(termo, atual);
    }
    // Termo só conta quando a pessoa para de digitar (não "h", "ho", "hos"...).
    const registrarBusca = debounce(() => {
        const texto = searchInput.value.trim();
        if (texto) registrarTermo(texto, resultadosFiltrados.length);
        const filtros = Array.from(checkboxes).filter(cb => cb.checked).map(cb => cb.id);
        if (filtros.length && filtros.length < checkboxes.length) filtros.forEach(op => contar('op_' + op));
        if (estadoFilter && estadoFilter.value) contar('uf_' + estadoFilter.value.toUpperCase());
    }, 1500);
    async function gravarMetricas() {
        const { dia, contadores, termos, resto } = RedeData.montarMetricas(metricas.contadores, metricas.termos);
        const enviados = new Set(termos.map(t => t.termo));
        metricas.contadores = resto; // o que passou do teto por gravação vai na próxima
        metricas.termos = new Map([...metricas.termos].filter(([t]) => !enviados.has(t)));
        if (!Object.keys(contadores).length && !termos.length) return;
        try {
            const inc = firebase.firestore.FieldValue.increment;
            const batch = db.batch();
            batch.set(db.collection('metricas').doc(dia),
                Object.fromEntries(Object.entries(contadores).map(([k, v]) => [k, inc(v)])), { merge: true });
            for (const t of termos) batch.set(db.collection('metricas_termos').doc(t.id),
                { mes: t.mes, termo: t.termo, total: inc(t.total), semResultado: inc(t.semResultado) }, { merge: true });
            await batch.commit();
        } catch (e) { console.warn('Métricas não gravadas:', e && e.message); }
    }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') gravarMetricas(); });
    window.addEventListener('pagehide', gravarMetricas);
    (function gravarPeriodicamente() {
        const t = setTimeout(() => { gravarMetricas(); gravarPeriodicamente(); }, 120000);
        if (t && t.unref) t.unref(); // no Node (testes) não segura o processo; no navegador é só um número
    })();
    document.addEventListener('click', evento => {
        if (evento.target?.closest?.('.mapa-link')) contar('mapa', null);
    });

    // --- INICIALIZAÇÃO ---
    aplicarURL();
    atualizarCheckboxVisuals();
    inicializar();
    carregarDados();
});
