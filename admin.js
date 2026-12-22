// Função para normalizar strings para comparação
const { normalizar: normalizarString, escaparHTML, chave: chaveRegistro } = RedeData;
function solicitarAcaoDuplicatas(duplicatas) {
    return new Promise(resolve => criarModalDuplicatas(duplicatas, resolve));
}

// Função para criar modal de duplicatas
function criarModalDuplicatas(duplicatas, callback) {
    const modalHTML = `
        <div id="duplicateModal" style="
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.8);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 10001;
        ">
            <div style="
                background: #FFFFFF;
                padding: 32px;
                border-radius: 16px;
                box-shadow: 0 25px 50px -12px rgba(15, 23, 42, 0.25);
                border: 1px solid #E2E8F0;
                max-width: 600px;
                max-height: 85vh;
                overflow-y: auto;
                color: #0F172A;
            ">
                <div style="display: flex; align-items: center; gap: 14px; margin-bottom: 16px;">
                    <div style="width: 44px; height: 44px; border-radius: 50%; background: #FEF3C7; border: 1px solid #FDE68A; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                        <i class="fas fa-exclamation-triangle" style="color: #D97706; font-size: 1.3rem;"></i>
                    </div>
                    <div>
                        <h2 style="margin: 0; font-size: 1.35rem; font-weight: 700; color: #0F172A;">Duplicatas Identificadas</h2>
                        <p style="color: #64748B; font-size: 0.9rem; margin: 2px 0 0 0;">Revise os registros antes de continuar a importação:</p>
                    </div>
                </div>

                <div style="
                    background: #F8FAFC;
                    border-radius: 12px;
                    padding: 16px;
                    margin-bottom: 20px;
                    border: 1px solid #E2E8F0;
                    max-height: 280px;
                    overflow-y: auto;
                ">
                    ${duplicatas.map((dup, index) => `
                        <div style="
                            padding: 12px;
                            border-bottom: 1px solid #E2E8F0;
                            margin-bottom: 8px;
                            background: #FFFFFF;
                            border-radius: 8px;
                            border: 1px solid #E2E8F0;
                        ">
                            <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px;">
                                <i class="fas fa-copy" style="color: #1D4ED8;"></i>
                                <strong style="color: #1D4ED8; font-size: 0.9rem;">Registro ${index + 1}</strong>
                            </div>
                            <div style="color: #0F172A; font-weight: 600; font-size: 0.92rem; margin-bottom: 3px;">
                                <span style="color: #64748B; font-weight: normal;">Novo:</span> ${escaparHTML(dup.novoRegistro.nome)} (${escaparHTML(dup.novoRegistro.cidade || '')}, ${escaparHTML(dup.novoRegistro.estado || '')})
                            </div>
                            <div style="color: #64748B; font-size: 0.88rem;">
                                <span>No banco:</span> ${escaparHTML(dup.registroExistente.nome)} (${escaparHTML(dup.registroExistente.cidade || '')}, ${escaparHTML(dup.registroExistente.estado || '')})
                            </div>
                        </div>
                    `).join('')}
                </div>

                <p style="color: #64748B; margin-bottom: 20px; font-size: 0.88rem; line-height: 1.5;">
                    <strong style="color: #0F172A;">Ignorar duplicadas:</strong> Envia apenas os registros novos e pula os já cadastrados.<br>
                    <strong style="color: #0F172A;">Prosseguir mesmo assim:</strong> Envia tudo e insere registros repetidos.
                </p>
                <div style="display: flex; gap: 10px; justify-content: flex-end; flex-wrap: wrap;">
                    <button id="cancelarDuplicata" class="btn btn-secondary btn-sm">
                        <i class="fas fa-times"></i> Cancelar
                    </button>
                    <button id="ignorarDuplicata" class="btn btn-primary btn-sm">
                        <i class="fas fa-filter"></i> Ignorar Duplicadas e Enviar
                    </button>
                    <button id="prosseguirDuplicata" class="btn btn-secondary btn-sm" style="border-color: #CBD5E1;">
                        <i class="fas fa-check"></i> Prosseguir Mesmo Assim
                    </button>
                </div>
            </div>
        </div>
    `;

    document.body.insertAdjacentHTML('beforeend', modalHTML);

    const modal = document.getElementById('duplicateModal');
    const cancelarBtn = document.getElementById('cancelarDuplicata');
    const ignorarBtn = document.getElementById('ignorarDuplicata');
    const prosseguirBtn = document.getElementById('prosseguirDuplicata');

    cancelarBtn.addEventListener('click', () => {
        modal.remove();
        callback('cancelar');
    });

    if (ignorarBtn) {
        ignorarBtn.addEventListener('click', () => {
            modal.remove();
            callback('ignorar');
        });
    }

    prosseguirBtn.addEventListener('click', () => {
        modal.remove();
        callback('prosseguir');
    });
}

        // ---- Guard: verifica se o firebase-config.js foi publicado com valores reais ----
        (function verificarConfig() {
            var msg = document.getElementById('errorMessage');
            function erroConfig(texto) {
                if (msg) { msg.textContent = texto; msg.style.display = 'block'; }
                var btn = document.getElementById('loginForm') ? document.querySelector('#loginForm button[type="submit"]') : null;
                if (btn) btn.disabled = true;
            }
            if (typeof firebase === 'undefined' || typeof firebaseConfig === 'undefined') {
                erroConfig('Arquivo de configuração do Firebase não encontrado no servidor. Confirme que ele foi criado na pasta do projeto e faça um novo deploy.');
                return;
            }
            var valoresPendentes = ['COLE_AQUI_SUA_API_KEY', 'SEU_MESSAGING_SENDER_ID', 'SEU_APP_ID'];
            var temPendente = Object.keys(firebaseConfig).some(function (k) {
                return valoresPendentes.indexOf(String(firebaseConfig[k])) !== -1;
            });
            if (temPendente) {
                erroConfig('O arquivo de configuração ainda contém valores de exemplo. Edite o firebase-config.js da pasta local, cole os valores reais do Console Firebase (Configurações do projeto → Seus apps) e rode "firebase deploy --only hosting" novamente.');
            }
        })();

        // ---- Guard de seguranca: se a pagina quebrou durante o carregamento,
        // o login ainda deve funcionar e os erros devem aparecer na tela.
        window.addEventListener('error', function (ev) {
            try {
                var msgEl = document.getElementById('errorMessage');
                if (msgEl && !window.__erroExibido) {
                    msgEl.textContent = 'Ocorreu um erro ao carregar a pagina (' + ev.message + '). O login continua disponivel; use F12 para mais detalhes.';
                    msgEl.style.display = 'block';
                    window.__erroExibido = true;
                }
            } catch (e) {}
        });

        // initializeApp já executado em firebase-config.js
        const db = firebase.firestore();
        const auth = firebase.auth();

        // Elementos DOM
        const loginOverlay = document.getElementById('loginOverlay');
        const adminContent = document.getElementById('adminContent');
        const loginForm = document.getElementById('loginForm');
        const logoutBtn = document.getElementById('logoutBtn');
        const errorMessage = document.getElementById('errorMessage');

        let adminInicializado = false;
        let reiniciarSessaoAdmin = () => {};
        let uidSessao = null;

        // Sessão só desta aba: fechar a aba ou o navegador exige login de novo. Recarregar a página mantém a
        // sessão (necessário para "Retomar Upload"). A marca abaixo também derruba sessões antigas que o
        // navegador guardou de forma permanente antes desta mudança.
        const MARCA_LOGIN = 'adminLoginNestaAba';
        const temSessaoDaAba = typeof sessionStorage !== 'undefined';
        const marcarLogin = ligado => { if (!temSessaoDaAba) return; if (ligado) sessionStorage.setItem(MARCA_LOGIN, '1'); else sessionStorage.removeItem(MARCA_LOGIN); };
        const persistenciaPronta = firebase.auth.Auth && firebase.auth.Auth.Persistence
            ? auth.setPersistence(firebase.auth.Auth.Persistence.SESSION).catch(e => console.warn('Persistência da sessão:', e))
            : Promise.resolve();
        function limparCamposLogin() {
            const senha = document.getElementById('password');
            if (senha) { senha.value = ''; senha.type = 'password'; }
            const olho = document.querySelector('#togglePasswordBtn i');
            if (olho) { olho.classList.remove('fa-eye-slash'); olho.classList.add('fa-eye'); }
        }

        // Verificar autenticação
        auth.onAuthStateChanged(async (user) => {
            if (user && temSessaoDaAba && !sessionStorage.getItem(MARCA_LOGIN)) {
                await auth.signOut(); // sessão que não foi aberta com e-mail e senha nesta aba
                return;
            }
            if (user) {
                // Só contas com documento em admins/{uid} (criado no console do Firebase) administram.
                let autorizado = false;
                try { autorizado = (await db.collection('admins').doc(user.uid).get()).exists; }
                catch (e) { console.error('Falha ao verificar permissão:', e); }
                if (auth.currentUser !== user) return;
                if (!autorizado) {
                    errorMessage.textContent = 'Esta conta não tem permissão de administrador. Peça a inclusão do UID ' +
                        user.uid + ' na coleção admins.';
                    errorMessage.style.display = 'block';
                    await auth.signOut();
                    return;
                }
                loginOverlay.style.display = 'none';
                adminContent.classList.add('active');
                logoutBtn.style.display = 'block';

                // Inicializar scripts admin após login bem-sucedido
                if (!adminInicializado) { inicializarAdmin(); adminInicializado = true; }
                if (uidSessao !== user.uid) { uidSessao = user.uid; reiniciarSessaoAdmin(); }
            } else {
                // Usuário não logado - mostrar login
                marcarLogin(false);
                limparCamposLogin();
                uidSessao = null;
                reiniciarSessaoAdmin();
                loginOverlay.style.display = 'flex';
                adminContent.classList.remove('active');
                logoutBtn.style.display = 'none';
            }
        });

        // Alternar visibilidade de senha
        const togglePasswordBtn = document.getElementById('togglePasswordBtn');
        if (togglePasswordBtn) {
            togglePasswordBtn.addEventListener('click', () => {
                const passInput = document.getElementById('password');
                const icon = togglePasswordBtn.querySelector('i');
                if (!passInput) return;
                if (passInput.type === 'password') {
                    passInput.type = 'text';
                    icon.classList.remove('fa-eye');
                    icon.classList.add('fa-eye-slash');
                    togglePasswordBtn.style.color = '#1D4ED8';
                } else {
                    passInput.type = 'password';
                    icon.classList.remove('fa-eye-slash');
                    icon.classList.add('fa-eye');
                    togglePasswordBtn.style.color = '#64748B';
                }
            });
        }

        // Login
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const email = document.getElementById('email').value;
            const password = document.getElementById('password').value;
            const loginBtn = document.getElementById('loginBtn');

            loginBtn.disabled = true;
            loginBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Entrando...';
            errorMessage.style.display = 'none';

            try {
                await persistenciaPronta;
                marcarLogin(true); // antes do login: o aviso de "logado" chega antes do fim do await
                await auth.signInWithEmailAndPassword(email, password);
                limparCamposLogin(); // a senha não fica no campo escondido enquanto o painel está aberto
            } catch (error) {
                marcarLogin(false);
                console.error("Erro de autenticação:", error);
                errorMessage.textContent = RedeData.mensagemErroLogin(error, window.location.hostname);
                errorMessage.style.display = 'block';
                document.getElementById('password').value = '';
            } finally {
                loginBtn.disabled = false;
                loginBtn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Entrar';
            }
        });

        // Logout
        logoutBtn.addEventListener('click', async () => {
            if (confirm('Tem certeza que deseja sair?')) {
                try {
                    await auth.signOut();
                } catch (error) {
                    alert('Erro ao fazer logout');
                }
            }
        });

        // Função para inicializar admin (código completo)
        function inicializarAdmin() {
            // --- VARIÁVEIS GLOBAIS ---
            const hospitaisCollection = db.collection('hospitais');
            let dadosHospitais = [];
            let dadosUpload = [];
            const publicacaoCollection = db.collection('publicacao');
            // Lê a cópia compacta publicada (poucas leituras); o banco completo só se ela estiver defasada ou no botão Recarregar.
            const repositorio = RedeData.criarRepositorioAdmin(hospitaisCollection, publicacaoCollection);
            const publicacaoStatus = document.getElementById('publicacaoStatus');
            const publicarBtn = document.getElementById('publicarBtn');
            let operacaoEmAndamento = false;
            let importacaoPendente = null;
            let errosPlanilha = [];
            let ignoradosUpload = 0;
            let operadoraAtualizacao = null;
            let origemRobo = null; // coleta do robô carregada na prévia (vai para o histórico)
            let versaoSessao = 0;
            function exigirSessao(versao) {
                if (versao !== versaoSessao || !auth.currentUser) throw new Error('Sessão alterada. Entre novamente.');
            }
            // Impede importar com a página desatualizada. "Retomar Upload" não passa por aqui: recarregar perderia a tentativa.
            async function painelAtualizado() {
                let motivo;
                try {
                    const atual = await RedeData.versaoAtual([
                        { arquivo: 'rede-data.js', codigo: RedeData.codigo },
                        { arquivo: 'admin.js', codigo: inicializarAdmin.toString() },
                        { arquivo: 'admin.js', codigo: criarModalDuplicatas.toString() }
                    ], arquivo => fetch(arquivo, { cache: 'no-store', signal: globalThis.AbortSignal?.timeout?.(15000) }));
                    if (atual) return true;
                    motivo = 'Painel desatualizado: há uma versão mais nova no ar.\n\n' + (importacaoPendente
                        ? 'Conclua primeiro a importação pendente com Retomar Upload. Depois recarregue a página (Ctrl + F5).'
                        : 'Recarregue a página (Ctrl + F5) e refaça a importação.');
                } catch (e) {
                    console.error('Falha ao conferir a versão do painel:', e);
                    motivo = 'Não foi possível conferir a versão do painel (' + e.message + ').\n\nVerifique a internet e tente de novo.';
                }
                alert(motivo + '\n\nNada foi gravado agora.');
                return false;
            }
            function definirOcupado(ocupado) {
                operacaoEmAndamento = ocupado;
                logoutBtn.disabled = ocupado;
                confirmUploadBtn.disabled = ocupado || errosPlanilha.length > 0;
                cancelUploadBtn.disabled = ocupado;
                fileInput.disabled = ocupado;
                uploadArea.setAttribute('aria-disabled', String(ocupado));
                manualForm.querySelector('button[type="submit"]').disabled = ocupado;
                reloadViewDataBtn.disabled = ocupado;
                if (publicarBtn) publicarBtn.disabled = ocupado;
                document.querySelectorAll('.tab-btn').forEach(btn => { btn.disabled = ocupado; });
            }
            // --- PUBLICAÇÃO PARA A PÁGINA DE PESQUISA ---
            // A página pública lê só a cópia compacta (poucas leituras); ela é refeita após cada alteração.
            const mostrarPublicacao = meta => {
                if (!publicacaoStatus) return;
                publicacaoStatus.textContent = meta
                    ? `Portal publicado em ${new Date(meta.atualizadoEm).toLocaleString('pt-BR')} com ${meta.total} registros.`
                    : 'Portal sem publicação: a pesquisa está lendo o banco completo. Clique em Publicar no portal.';
            };
            async function lerStatusPublicacao() {
                try {
                    const [meta, marca] = await Promise.all([publicacaoCollection.doc('meta').get(), publicacaoCollection.doc('pendente').get()]);
                    mostrarPublicacao(meta.exists ? meta.data() : null);
                    if (marca.exists && publicacaoStatus) publicacaoStatus.textContent +=
                        ' ATENÇÃO: há alterações no banco ainda não publicadas. Clique em Publicar no portal.';
                }
                catch (e) { if (publicacaoStatus) publicacaoStatus.textContent = 'Não foi possível verificar a publicação do portal.'; }
            }
            // Histórico de quem alterou o quê; falha aqui não desfaz a operação já gravada.
            async function registrarHistorico(registro) {
                try {
                    const user = auth.currentUser;
                    await db.collection('historico').add({ uid: user.uid, email: user.email || '',
                        quando: firebase.firestore.FieldValue.serverTimestamp(), ...registro });
                } catch (e) { console.error('Falha ao registrar histórico:', e); }
            }
            async function publicarPortal(operadora = null) {
                if (publicacaoStatus) publicacaoStatus.textContent = 'Publicando os dados no portal...';
                try {
                    const dados = await repositorio.carregar(); // usa os dados já carregados; não gera leituras novas
                    const meta = await RedeData.publicar(db, publicacaoCollection, dados, operadora);
                    repositorio.publicado(meta);
                    mostrarPublicacao(meta);
                } catch (e) {
                    console.error('Falha ao publicar:', e);
                    if (publicacaoStatus) publicacaoStatus.textContent = 'ATENÇÃO: o portal não foi atualizado (' + e.message + '). Clique em Publicar no portal.';
                }
            }
            if (publicarBtn) publicarBtn.addEventListener('click', async () => {
                if (operacaoEmAndamento) return;
                const sessao = versaoSessao;
                definirOcupado(true);
                try { await publicarPortal(); await registrarHistorico({ acao: 'publicacao' }); }
                finally { if (sessao === versaoSessao) definirOcupado(false); }
            });
            function atualizarDadosLocais(dados) {
                dadosHospitais = dados;
                popularFiltroEstados(); popularFiltroCidades(); aplicarFiltrosETabela(false);
            }
            reiniciarSessaoAdmin = () => {
                versaoSessao++;
                repositorio.limpar(); dadosHospitais = []; dadosUpload = []; errosPlanilha = [];
                importacaoPendente = null;
                itensSelecionados.clear(); paginaAtual = 1;
                uploadPreview.classList.add('hidden'); fileInput.value = '';
                document.getElementById('duplicateModal')?.remove();
                document.getElementById('bulkDeleteModal')?.remove();
                definirOcupado(false); atualizarBadgeSelecionados();
                if (auth.currentUser) { carregarDadosIniciais().catch(() => {}); lerStatusPublicacao(); }
            };

            // --- ELEMENTOS DO DOM ---
            const confirmUploadBtn = document.getElementById('confirmUpload');
            const cancelUploadBtn = document.getElementById('cancelUpload');
            const fileInput = document.getElementById('fileInput');
            const uploadArea = document.getElementById('uploadArea');
            const uploadPreview = document.getElementById('uploadPreview');
            const previewTableContainer = document.getElementById('previewTableContainer');
            const manualForm = document.getElementById('manualForm');
            const dataTable = document.getElementById('dataTable');
            const viewSearch = document.getElementById('viewSearch');
            const viewEstado = document.getElementById('viewEstado');
            const viewCidade = document.getElementById('viewCidade');
            const viewFilter = document.getElementById('viewFilter');
            const clearViewFiltersBtn = document.getElementById('clearViewFiltersBtn');
            const reloadViewDataBtn = document.getElementById('reloadViewDataBtn');
            const viewCountBadge = document.getElementById('viewCountBadge');
            const selectedCountBadge = document.getElementById('selectedCountBadge');
            const btnExcluirSelecionados = document.getElementById('btnExcluirSelecionados');
            const btnSelectedCount = document.getElementById('btnSelectedCount');
            const btnExcluirGrupo = document.getElementById('btnExcluirGrupo');
            const viewPagination = document.getElementById('viewPagination');
            const paginationInfo = document.getElementById('paginationInfo');
            const btnPrevPage = document.getElementById('btnPrevPage');
            const btnNextPage = document.getElementById('btnNextPage');
            const paginationPageNum = document.getElementById('paginationPageNum');

            // --- ESTADO DA TABELA DE VISUALIZAÇÃO ---
            let itensSelecionados = new Set();
            let paginaAtual = 1;
            const ITENS_POR_PAGINA = 50;
            let dadosFiltrados = [];

            // --- FUNÇÃO HANDLEFILE (ADICIONAR ESTA FUNÇÃO) ---
            function handleFile(file) {
                if (operacaoEmAndamento) return;
                if (importacaoPendente && !confirm('Há uma importação pendente. Substituir a planilha? Os lotes já confirmados permanecerão salvos.')) return;
                origemRobo = null;
                if (!file || !file.name.match(/\.(xlsx|xls)$/)) {
                    alert('Por favor, selecione um arquivo Excel (.xlsx ou .xls).');
                return;
                }

                const reader = new FileReader();
                    reader.onload = (e) => {
                try {
                    const workbook = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
                    const sheetName = workbook.SheetNames[0];
                    const sheet = workbook.Sheets[sheetName];
                    const matriz = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', blankrows: true });
                    const cabecalhos = (matriz[0] || []).map(v => String(v).trim());
                    const obrigatorios = ['Nome', 'Estado', 'Cidade', 'Tipo', 'Operadoras'];
                    if (obrigatorios.some(c => !cabecalhos.includes(c))) throw new Error('Colunas obrigatórias: ' + obrigatorios.join(', '));
                    const primeiraLinha = XLSX.utils.decode_range(sheet['!ref'] || 'A1').s.r + 1;
                    const jsonData = matriz.slice(1).map((values, index) => Object.assign(
                        { __linha: primeiraLinha + index + 1 }, Object.fromEntries(cabecalhos.map((c, i) => [c, values[i] ?? '']))
                    )).filter(row => cabecalhos.some(c => String(row[c]).trim()));
                        processarDadosPlanilha(jsonData);
                    } catch (error) {
                        console.error('Erro ao processar arquivo:', error);
                        alert('Erro ao processar o arquivo: ' + error.message);
                    }
                };
                    reader.readAsArrayBuffer(file);
            }

            // --- SISTEMA DE ABAS ---
            const tabButtons = document.querySelectorAll('.tab-btn');
            const tabContents = document.querySelectorAll('.tab-content');

            function switchTab(targetTab) {
                tabButtons.forEach(btn => btn.classList.remove('active'));
                tabContents.forEach(content => content.classList.remove('active'));

                const activeButton = document.querySelector(`[data-tab="${targetTab}"]`);
                const activeContent = document.getElementById(targetTab);

                if (activeButton && activeContent) {
                    activeButton.classList.add('active');
                    activeContent.classList.add('active');

                    if (targetTab === 'view') {
                        carregarTabelaDados();
                    }
                    if (targetTab === 'auditoria') carregarAuditoria();
                    if (targetTab === 'uso') carregarUso();
                    if (targetTab === 'upload') carregarColetasRobos();
                }
            }

            // Event listeners para as abas
            tabButtons.forEach(button => {
                button.addEventListener('click', () => {
                    const targetTab = button.getAttribute('data-tab');
                    switchTab(targetTab);
                });
            });

            // --- COLETAS DOS ROBÔS (branch dados-robos no GitHub; não consome a cota do Firestore) ---
            const URL_ROBOS = 'https://raw.githubusercontent.com/RobsViana93/Rede_de_Atendimento_02/dados-robos/';
            const robosTabela = document.getElementById('robosTabela');
            let coletasRobos = [];
            async function carregarColetasRobos() {
                if (!robosTabela) return;
                robosTabela.textContent = 'Carregando...';
                try {
                    const r = await fetch(URL_ROBOS + 'manifest.json', { cache: 'no-store' });
                    if (!r.ok) throw new Error('HTTP ' + r.status);
                    const manifesto = await r.json();
                    coletasRobos = (manifesto.coletas || []).filter(c => c.modo !== 'base');
                    robosTabela.innerHTML = coletasRobos.length ? '<p>Última execução: ' + escaparHTML(dataHora(manifesto.geradoEm)) + '</p>' +
                        '<table><thead><tr><th>Operadora</th><th>Coleta</th><th>Total</th><th>Comparação</th><th></th></tr></thead><tbody>' +
                        coletasRobos.map((c, i) => `<tr><td>${escaparHTML(getOperadoraNome(c.operadora))}</td>` +
                            `<td>${escaparHTML(c.data.split('-').reverse().join('/'))}</td><td>${Number(c.total) || 0}</td>` +
                            `<td>${escaparHTML(c.comparacao)}${c.alerta ? '<br><strong style="color:#DC2626">' + escaparHTML(c.alerta) + '</strong>' : ''}` +
                            `${c.aviso ? '<br><em>' + escaparHTML(c.aviso) + '</em>' : ''}</td>` +
                            `<td><button type="button" class="btn btn-primary btn-sm" data-coleta="${i}">Revisar</button> ` +
                            `<a class="btn btn-outline btn-sm" href="${escaparHTML(URL_ROBOS + c.relatorio)}" target="_blank" rel="noopener">Relatório</a></td></tr>`
                        ).join('') + '</tbody></table>' : '<p>Nenhuma coleta publicada ainda.</p>';
                } catch (e) {
                    console.error('Falha ao ler as coletas dos robôs:', e);
                    robosTabela.textContent = 'Não foi possível ler as coletas dos robôs (' + e.message + ').';
                }
            }
            async function revisarColeta(coleta, botao) {
                if (operacaoEmAndamento) return;
                if (importacaoPendente && !confirm('Há uma importação pendente. Substituir pela coleta do robô? Os lotes já confirmados permanecerão salvos.')) return;
                if (botao) botao.disabled = true;
                try {
                    if (!await painelAtualizado()) return;
                    const r = await fetch(URL_ROBOS + coleta.json, { cache: 'no-store' });
                    if (!r.ok) throw new Error('HTTP ' + r.status);
                    const linhas = await r.json();
                    processarDadosPlanilha(linhas.map((linha, i) => ({ __linha: i + 2, ...linha })));
                    origemRobo = coleta.json;
                    const modo = document.getElementById('modoAtualizacao');
                    if (modo && operadoraAtualizacao && coleta.modo === 'atualizar') modo.checked = true;
                    if (uploadPreview.scrollIntoView) uploadPreview.scrollIntoView({ behavior: 'smooth' });
                } catch (e) {
                    alert('Não foi possível carregar a coleta: ' + e.message);
                } finally { if (botao) botao.disabled = false; }
            }
            if (robosTabela) robosTabela.addEventListener('click', evento => {
                const botao = evento.target?.closest?.('[data-coleta]');
                const coleta = botao && coletasRobos[Number(botao.getAttribute('data-coleta'))];
                if (coleta) revisarColeta(coleta, botao);
            });
            const recarregarRobosBtn = document.getElementById('recarregarRobosBtn');
            if (recarregarRobosBtn) recarregarRobosBtn.addEventListener('click', carregarColetasRobos);

            // --- USO DO PORTAL (lido só ao abrir a aba: até 30 dias + 2 × 20 termos) ---
            const usoMes = document.getElementById('usoMes');
            if (usoMes) {
                const hoje = RedeData.diaMetrica();
                const meses = [0, 1, 2].map(i => { const d = new Date(hoje.slice(0, 7) + '-15T12:00:00'); d.setMonth(d.getMonth() - i); return d.toISOString().slice(0, 7); });
                usoMes.innerHTML = meses.map(m => `<option value="${m}">${m.slice(5)}/${m.slice(0, 4)}</option>`).join('');
                usoMes.addEventListener('change', () => carregarTermosUso());
                document.getElementById('recarregarUsoBtn')?.addEventListener('click', carregarUso);
            }
            const tabelaSimples = (cabecalho, linhas) => linhas.length
                ? '<table><thead><tr>' + cabecalho.map(c => `<th>${escaparHTML(c)}</th>`).join('') + '</tr></thead><tbody>' +
                    linhas.map(l => '<tr>' + l.map(v => `<td>${escaparHTML(v)}</td>`).join('') + '</tr>').join('') + '</tbody></table>'
                : '<p>Sem dados no período.</p>';
            async function carregarTermosUso() {
                const mes = usoMes.value;
                const alvo = [['usoTermos', 'total'], ['usoSemResultado', 'semResultado']];
                for (const [id, campo] of alvo) {
                    const el = document.getElementById(id);
                    el.textContent = 'Carregando...';
                    try {
                        const snap = await db.collection('metricas_termos').where('mes', '==', mes).orderBy(campo, 'desc').limit(20).get();
                        const linhas = snap.docs.map(d => d.data()).filter(t => t[campo] > 0);
                        el.innerHTML = tabelaSimples(['Termo', campo === 'total' ? 'Buscas' : 'Sem resultado'], linhas.map(t => [t.termo, t[campo]]));
                    } catch (e) {
                        console.error('Falha ao ler termos:', e);
                        el.textContent = 'Não foi possível carregar (' + e.message + ').';
                    }
                }
            }
            async function carregarUso() {
                const resumo = document.getElementById('usoResumo');
                if (!resumo || !usoMes) return;
                resumo.textContent = 'Carregando...';
                const hoje = RedeData.diaMetrica();
                const dia = n => RedeData.diaMetrica(new Date(Date.now() - n * 86400000));
                try {
                    const snap = await db.collection('metricas').where(firebase.firestore.FieldPath.documentId(), '>=', dia(29)).get();
                    const dias = snap.docs.map(d => ({ dia: d.id, ...d.data() })).filter(d => d.dia <= hoje).sort((a, b) => b.dia.localeCompare(a.dia));
                    const somar = (lista, k) => lista.reduce((s, d) => s + (d[k] || 0), 0);
                    const ultimos7 = dias.filter(d => d.dia >= dia(6));
                    const cartoes = [['Visitas', 'visitas'], ['Buscas', 'buscas'], ['Buscas sem resultado', 'buscasSemResultado'],
                        ['Comparações', 'comparacoes'], ['Excel (busca)', 'excelBusca'], ['Excel (comparação)', 'excelComparacao'],
                        ['Ver no mapa', 'mapa'], ['Reportes de erro', 'reportes'], ['Falhas ao carregar a base', 'falhasCarga']];
                    resumo.innerHTML = cartoes.map(([nome, k]) => `<div class="uso-cartao"><span>${escaparHTML(nome)}</span>` +
                        `<strong>${somar(ultimos7, k)}</strong><small>7 dias · ${somar(dias, k)} em 30</small></div>`).join('');
                    document.getElementById('usoDias').innerHTML = tabelaSimples(['Dia', 'Visitas', 'Buscas', 'Sem resultado', 'Comparações', 'Excel', 'Mapa'],
                        dias.map(d => [d.dia.split('-').reverse().join('/'), d.visitas || 0, d.buscas || 0, d.buscasSemResultado || 0,
                            d.comparacoes || 0, (d.excelBusca || 0) + (d.excelComparacao || 0), d.mapa || 0]));
                    const ranking = (prefixo, nome) => RedeData.CHAVES_METRICAS.filter(k => k.startsWith(prefixo))
                        .map(k => [nome(k.slice(prefixo.length)), somar(dias, k)]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
                    document.getElementById('usoOperadoras').innerHTML = tabelaSimples(['Operadora', 'Usos'], ranking('op_', getOperadoraNome));
                    document.getElementById('usoUfs').innerHTML = tabelaSimples(['UF', 'Usos'], ranking('uf_', uf => uf).slice(0, 10));
                } catch (e) {
                    console.error('Falha ao ler métricas:', e);
                    resumo.textContent = 'Não foi possível carregar as métricas (' + e.message + ').';
                }
                await carregarTermosUso();
            }

            // --- HISTÓRICO E REPORTES (lidos só ao abrir a aba: até 30 + 50 leituras) ---
            const NOMES_ACOES = { cadastro: 'Cadastro', importacao: 'Importação', 'atualizacao-rede': 'Atualização da rede',
                exclusao: 'Exclusão', publicacao: 'Publicação manual', reporte: 'Reporte' };
            const dataHora = valor => {
                const data = valor && valor.toDate ? valor.toDate() : (valor ? new Date(valor) : null);
                return data ? data.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
            };
            const reportesTabela = document.getElementById('reportesTabela');
            const historicoTabela = document.getElementById('historicoTabela');
            let reportesAbertos = [];
            async function carregarAuditoria() {
                if (!reportesTabela || !historicoTabela) return;
                reportesTabela.textContent = 'Carregando...'; historicoTabela.textContent = 'Carregando...';
                try {
                    const snap = await db.collection('reportes').where('status', '==', 'aberto').limit(50).get();
                    reportesAbertos = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }))
                        .sort((a, b) => (b.criadoEm?.toMillis?.() || 0) - (a.criadoEm?.toMillis?.() || 0));
                    reportesTabela.innerHTML = reportesAbertos.length ? '<table><thead><tr><th>Quando</th><th>Estabelecimento</th>' +
                        '<th>Mensagem</th><th>Contato</th><th></th></tr></thead><tbody>' + reportesAbertos.map(r =>
                        `<tr><td>${dataHora(r.criadoEm)}</td><td>${escaparHTML(r.nome)}</td><td>${escaparHTML(r.mensagem)}</td>` +
                        `<td>${escaparHTML(r.contato || '')}</td><td><button type="button" class="btn btn-secondary btn-sm" ` +
                        `data-resolver="${escaparHTML(r.id)}">Resolvido</button></td></tr>`).join('') + '</tbody></table>'
                        : '<p>Nenhum erro reportado em aberto.</p>';
                } catch (e) {
                    console.error('Falha ao ler reportes:', e);
                    reportesTabela.textContent = 'Não foi possível carregar os reportes.';
                }
                try {
                    const snap = await db.collection('historico').orderBy('quando', 'desc').limit(30).get();
                    const linhas = snap.docs.map(doc => doc.data());
                    historicoTabela.innerHTML = linhas.length ? '<table><thead><tr><th>Quando</th><th>Quem</th><th>Ação</th>' +
                        '<th>Operadora/UFs</th><th>+ / ~ / −</th><th>Detalhe</th></tr></thead><tbody>' + linhas.map(h =>
                        `<tr><td>${dataHora(h.quando)}</td><td>${escaparHTML(h.email || h.uid)}</td>` +
                        `<td>${escaparHTML(NOMES_ACOES[h.acao] || h.acao)}</td>` +
                        `<td>${escaparHTML(h.operadora ? getOperadoraNome(h.operadora) : '')}${h.ufs ? ' — ' + escaparHTML(h.ufs) : ''}</td>` +
                        `<td>${h.incluidos || 0} / ${h.alterados || 0} / ${h.removidos || 0}</td>` +
                        `<td>${escaparHTML(h.detalhe || '')}</td></tr>`).join('') + '</tbody></table>'
                        : '<p>Nenhuma alteração registrada ainda.</p>';
                } catch (e) {
                    console.error('Falha ao ler histórico:', e);
                    historicoTabela.textContent = 'Não foi possível carregar o histórico.';
                }
            }
            if (reportesTabela) reportesTabela.addEventListener('click', async evento => {
                const id = evento.target?.closest?.('[data-resolver]')?.getAttribute('data-resolver');
                const reporte = reportesAbertos.find(r => r.id === id);
                if (!reporte) return;
                evento.target.disabled = true;
                try {
                    await db.collection('reportes').doc(id).update({ status: 'resolvido' });
                    await registrarHistorico({ acao: 'reporte', detalhe: ('Resolvido: ' + reporte.nome).slice(0, 500) });
                    await carregarAuditoria();
                } catch (e) {
                    evento.target.disabled = false;
                    alert('Não foi possível marcar como resolvido: ' + e.message);
                }
            });
            const recarregarAuditoriaBtn = document.getElementById('recarregarAuditoriaBtn');
            if (recarregarAuditoriaBtn) recarregarAuditoriaBtn.addEventListener('click', carregarAuditoria);

            // --- CARREGAMENTO INICIAL DOS DADOS ---
            async function carregarDadosIniciais(forcar = false) {
                try {
                    atualizarDadosLocais(await repositorio.carregar(forcar));
                } catch (error) {
                    console.error('Erro ao carregar dados:', error);
                    if (auth.currentUser) viewCountBadge.textContent = 'Falha ao carregar. Use Recarregar dados para tentar novamente.';
                    throw error;
                }
            }

            // --- FORMULÁRIO MANUAL ---
            if (manualForm) {
                // Sincroniza classes visuais dos checkboxes de operadora no formulário manual
                const operadoraCheckboxes = manualForm.querySelectorAll('.operadora-checkbox');
                operadoraCheckboxes.forEach(cb => {
                    const input = cb.querySelector('input[type="checkbox"]');
                    if (input) {
                        input.addEventListener('change', () => {
                            cb.classList.toggle('selected', input.checked);
                        });
                    }
                });

                manualForm.addEventListener('reset', () => {
                    setTimeout(() => {
                        operadoraCheckboxes.forEach(cb => cb.classList.remove('selected'));
                    }, 10);
                });

                manualForm.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    if (operacaoEmAndamento) return;
                    const formData = new FormData(manualForm);
                    const registro = {
                        nome: String(formData.get('nome') || '').trim(),
                        estado: String(formData.get('estado') || '').trim().toUpperCase(),
                        cidade: String(formData.get('cidade') || '').trim(),
                        tipo: normalizarString(formData.get('tipo')),
                        operadoras: formData.getAll('operadoras'),
                        modalidades: String(formData.get('modalidades') || '').trim(),
                        planos: String(formData.get('planos') || '').trim()
                    };
                    const erros = RedeData.validar(registro);
                    if (erros.length) { alert(erros.join('\n')); return; }
                    const sessao = versaoSessao;
                    definirOcupado(true);
                    try {
                        const dados = await repositorio.sincronizar();
                        atualizarDadosLocais(dados);
                        const duplicatas = RedeData.indice(dados).get(chaveRegistro(registro)) || [];
                        if (duplicatas.length) {
                            const acao = await solicitarAcaoDuplicatas(duplicatas.map(existente => ({
                                novoRegistro: registro, registroExistente: existente
                            })));
                            if (acao !== 'prosseguir') return;
                        }
                        exigirSessao(sessao);
                        await repositorio.marcarAlteracao();
                        const ref = await hospitaisCollection.add(registro);
                        exigirSessao(sessao);
                        atualizarDadosLocais(repositorio.adicionar([{ ...registro, id: ref.id }]));
                        manualForm.reset();
                        await registrarHistorico({ acao: 'cadastro', incluidos: 1, detalhe: registro.nome.slice(0, 500) });
                        await publicarPortal();
                        alert('Cadastro realizado com sucesso!');
                    } catch (error) {
                        console.error(error); alert('Cadastro interrompido: ' + error.message);
                    } finally { if (sessao === versaoSessao) definirOcupado(false); }
                });
            }


            // --- MODELO DE PLANILHA (.XLSX) ---
            function baixarModeloExcel() {
                if (typeof XLSX === 'undefined') {
                    alert('Biblioteca de planilhas não carregou. Recarregue a página (Ctrl+Shift+R) e tente novamente.');
                    return;
                }
                const cabecalhos = ['Nome', 'Estado', 'Cidade', 'Tipo', 'Operadoras', 'Modalidades', 'Planos'];
                const exemplos = [
                    { Nome: 'Hospital Santa Casa (exemplo - apague esta linha)', Estado: 'SP', Cidade: 'São Paulo', Tipo: 'hospital', Operadoras: 'Amil, Bradesco, SulAmérica', Modalidades: 'Enfermaria, Apartamento', Planos: 'Amil One, Bradesco Top Nacional' },
                    { Nome: 'Clínica Vida (exemplo - apague esta linha)', Estado: 'RJ', Cidade: 'Rio de Janeiro', Tipo: 'clinica', Operadoras: 'amil-selecionada, liv-saude', Modalidades: 'Ambulatorial', Planos: 'Plano exemplo' }
                ];
                const ws = XLSX.utils.json_to_sheet(exemplos, { header: cabecalhos });
                ws['!cols'] = [{ wch: 40 }, { wch: 8 }, { wch: 20 }, { wch: 12 }, { wch: 35 }, { wch: 30 }, { wch: 40 }];
                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb, ws, 'Hospitais');
                XLSX.writeFile(wb, 'modelo_upload_hospitais.xlsx');
            }

            // --- LÓGICA DE UPLOAD DE PLANILHA ---
            function processarDadosPlanilha(jsonData) {
                importacaoPendente = null;
                const resultado = RedeData.processarLinhas(jsonData);
                dadosUpload = resultado.registros;
                errosPlanilha = resultado.erros;
                ignoradosUpload = resultado.duplicatasInternas.length;
                previewTableContainer.innerHTML =
                    '<p>' + dadosUpload.length + ' registros válidos; ' + ignoradosUpload + ' duplicatas internas removidas.</p>' +
                    (errosPlanilha.length ? '<div role="alert"><strong>Corrija as linhas abaixo e selecione a planilha novamente:</strong><ul>' +
                        errosPlanilha.map(erro => '<li>Linha ' + erro.linha + ': ' + escaparHTML(erro.problemas.join('; ')) + '</li>').join('') + '</ul></div>' : '') +
                    '<ul>' + dadosUpload.slice(0, 5).map(item => '<li>' + escaparHTML(item.nome) + ' — ' +
                        escaparHTML(item.cidade) + ', ' + escaparHTML(item.estado) + '</li>').join('') + '</ul>';
                const ops = new Set(dadosUpload.flatMap(r => r.operadoras));
                operadoraAtualizacao = ops.size === 1 && dadosUpload.every(r => r.operadoras.length === 1) ? [...ops][0] : null;
                if (operadoraAtualizacao) {
                    const ufs = [...new Set(dadosUpload.map(r => r.estado))].sort();
                    previewTableContainer.insertAdjacentHTML('beforeend',
                        '<label style="display:flex;gap:8px;align-items:flex-start;margin-top:12px;padding:10px;border:1px solid #CBD5E1;border-radius:8px">' +
                        '<input type="checkbox" id="modoAtualizacao" style="margin-top:3px"> <span><strong>Atualizar a rede ' +
                        escaparHTML(getOperadoraNome(operadoraAtualizacao)) + '</strong> em ' + escaparHTML(ufs.join(', ')) +
                        ': inclui novos, atualiza alterados e <strong>remove</strong> os registros desta operadora que não estão na planilha. ' +
                        'Outras operadoras e outros estados não são alterados.</span></label>');
                }
                uploadPreview.classList.remove('hidden');
                confirmUploadBtn.textContent = 'Confirmar Upload';
                confirmUploadBtn.disabled = errosPlanilha.length > 0 || dadosUpload.length === 0;
                if (!jsonData.length) previewTableContainer.textContent = 'A planilha está vazia.';
            }


            // --- GESTÃO E FILTROS DA TABELA DE VISUALIZAÇÃO ---

            function getOperadoraNome(op) {
                const nomes = {
                    'amil': 'Amil',
                    'amil-selecionada': 'Amil Selecionada',
                    'amil-black': 'Amil Black',
                    'bradesco': 'Bradesco',
                    'sulamerica': 'Sul América',
                    'hapvida': 'Hapvida',
                    'liv-saude': 'Liv Saúde'
                };
                return nomes[op] || op;
            }

            function popularFiltroEstados() {
                if (!viewEstado) return;
                const estadoSelecionadoAnterior = viewEstado.value;
                const estadosSet = new Set();

                dadosHospitais.forEach(item => {
                    if (item.estado && item.estado.trim()) {
                        estadosSet.add(item.estado.trim().toUpperCase());
                    }
                });

                const estadosOrdenados = Array.from(estadosSet).sort();
                let html = '<option value="">Todos os Estados</option>';
                estadosOrdenados.forEach(uf => {
                    html += `<option value="${escaparHTML(uf)}">${escaparHTML(uf)}</option>`;
                });
                viewEstado.innerHTML = html;

                if (estadoSelecionadoAnterior && estadosSet.has(estadoSelecionadoAnterior)) {
                    viewEstado.value = estadoSelecionadoAnterior;
                }
            }

            function popularFiltroCidades() {
                if (!viewCidade) return;
                const cidadeSelecionadaAnterior = viewCidade.value;
                const estadoFiltro = viewEstado ? viewEstado.value.trim().toUpperCase() : '';
                const cidadesSet = new Set();

                dadosHospitais.forEach(item => {
                    const itemEstado = (item.estado || '').trim().toUpperCase();
                    if (!estadoFiltro || itemEstado === estadoFiltro) {
                        if (item.cidade && item.cidade.trim()) {
                            cidadesSet.add(item.cidade.trim());
                        }
                    }
                });

                const cidadesOrdenadas = Array.from(cidadesSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));
                let html = '<option value="">Todas as Cidades</option>';
                cidadesOrdenadas.forEach(cid => {
                    html += `<option value="${escaparHTML(cid)}">${escaparHTML(cid)}</option>`;
                });
                viewCidade.innerHTML = html;

                if (cidadeSelecionadaAnterior && cidadesSet.has(cidadeSelecionadaAnterior)) {
                    viewCidade.value = cidadeSelecionadaAnterior;
                }
            }

            async function carregarTabelaDados(forcarRecarregar = false) {
                if (!dataTable) return;
                try { await carregarDadosIniciais(forcarRecarregar); }
                catch (_) { if (auth.currentUser) dataTable.textContent = 'Não foi possível carregar os dados. Tente recarregar.'; }
            }


            function aplicarFiltrosETabela(resetarPagina = false) {
                if (resetarPagina) {
                    paginaAtual = 1;
                }

                const termo = viewSearch ? normalizarString(viewSearch.value) : '';
                const estado = viewEstado ? viewEstado.value.trim().toUpperCase() : '';
                const cidade = viewCidade ? normalizarString(viewCidade.value) : '';
                const operadora = viewFilter ? viewFilter.value.trim() : '';

                const temFiltroAtivo = !!(termo || estado || cidade || operadora);

                dadosFiltrados = dadosHospitais.filter(item => {
                    if (termo) {
                        const matchNome = normalizarString(item.nome).includes(termo);
                        const matchCidade = normalizarString(item.cidade).includes(termo);
                        const matchEstado = normalizarString(item.estado).includes(termo);
                        const matchTipo = normalizarString(item.tipo).includes(termo);
                        const matchPlanos = normalizarString(item.planos).includes(termo);
                        const matchModalidades = normalizarString(item.modalidades).includes(termo);
                        if (!matchNome && !matchCidade && !matchEstado && !matchTipo && !matchPlanos && !matchModalidades) {
                            return false;
                        }
                    }

                    if (estado) {
                        const itemEstado = (item.estado || '').trim().toUpperCase();
                        if (itemEstado !== estado) return false;
                    }

                    if (cidade) {
                        if (normalizarString(item.cidade) !== cidade) return false;
                    }

                    if (operadora) {
                        if (!item.operadoras || !Array.isArray(item.operadoras) || !item.operadoras.includes(operadora)) {
                            return false;
                        }
                    }

                    return true;
                });

                // Ordenar por nome
                dadosFiltrados.sort((a, b) => normalizarString(a.nome).localeCompare(normalizarString(b.nome)));

                // Atualizar badge de contagem
                if (viewCountBadge) {
                    if (temFiltroAtivo) {
                        viewCountBadge.textContent = `Exibindo ${dadosFiltrados.length} de ${dadosHospitais.length} registros (filtrado)`;
                    } else {
                        viewCountBadge.textContent = `Total de ${dadosHospitais.length} registros cadastrados`;
                    }
                }

                // Configurar botão de exclusão de grupo filtrado
                if (btnExcluirGrupo) {
                    if (temFiltroAtivo && dadosFiltrados.length > 0) {
                        btnExcluirGrupo.disabled = false;
                        btnExcluirGrupo.innerHTML = `<i class="fas fa-trash-alt"></i> Excluir Grupo (${dadosFiltrados.length})`;

                        let rotulos = [];
                        if (estado) rotulos.push(`Estado: ${estado}`);
                        if (cidade && viewCidade) rotulos.push(`Cidade: ${viewCidade.value}`);
                        if (operadora) rotulos.push(`Operadora: ${getOperadoraNome(operadora)}`);
                        if (termo && viewSearch) rotulos.push(`Busca: "${viewSearch.value}"`);

                        btnExcluirGrupo.title = `Excluir todos os ${dadosFiltrados.length} estabelecimentos filtrados (${rotulos.join(', ')})`;
                    } else {
                        btnExcluirGrupo.disabled = true;
                        btnExcluirGrupo.innerHTML = `<i class="fas fa-trash-alt"></i> Excluir Grupo Filtrado`;
                        btnExcluirGrupo.title = "Aplique um filtro de Estado, Cidade, Operadora ou Busca para excluir em grupo";
                    }
                }

                atualizarBadgeSelecionados();
                renderizarTabela();
            }

            function atualizarBadgeSelecionados() {
                const total = itensSelecionados.size;
                if (selectedCountBadge) {
                    if (total > 0) {
                        selectedCountBadge.style.display = 'inline-flex';
                        selectedCountBadge.textContent = `${total} selecionado(s)`;
                    } else {
                        selectedCountBadge.style.display = 'none';
                    }
                }

                if (btnExcluirSelecionados) {
                    if (total > 0) {
                        btnExcluirSelecionados.style.display = 'inline-flex';
                        if (btnSelectedCount) btnSelectedCount.textContent = total;
                    } else {
                        btnExcluirSelecionados.style.display = 'none';
                    }
                }
            }

            function renderizarTabela() {
                if (!dataTable) return;

                if (dadosFiltrados.length === 0) {
                    dataTable.innerHTML = '<div style="padding: 48px; text-align: center; color: #64748B;"><i class="fas fa-search fa-2x" style="color: #94A3B8; margin-bottom: 12px;"></i><br>Nenhum registro encontrado com os filtros selecionados.</div>';
                    if (viewPagination) viewPagination.style.display = 'none';
                    return;
                }

                const totalItens = dadosFiltrados.length;
                const totalPaginas = Math.ceil(totalItens / ITENS_POR_PAGINA);
                if (paginaAtual > totalPaginas) paginaAtual = totalPaginas;
                if (paginaAtual < 1) paginaAtual = 1;

                const inicio = (paginaAtual - 1) * ITENS_POR_PAGINA;
                const fim = Math.min(inicio + ITENS_POR_PAGINA, totalItens);
                const itensPagina = dadosFiltrados.slice(inicio, fim);

                const todosPaginaSelecionados = itensPagina.length > 0 && itensPagina.every(item => itensSelecionados.has(item.id));

                const tableHTML = `
                    <table style="width: 100%; border-collapse: collapse;">
                        <thead>
                            <tr style="background: #F8FAFC; border-bottom: 2px solid #E2E8F0;">
                                <th style="padding: 14px 16px; border-bottom: 2px solid #E2E8F0; width: 45px; text-align: center;">
                                    <input type="checkbox" id="selectAllPageCheckbox" class="admin-checkbox" ${todosPaginaSelecionados ? 'checked' : ''} title="Selecionar todos desta página">
                                </th>
                                <th style="padding: 14px 16px; border-bottom: 2px solid #E2E8F0; color: #475569; font-weight: 700; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em;">Nome</th>
                                <th style="padding: 14px 16px; border-bottom: 2px solid #E2E8F0; color: #475569; font-weight: 700; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em;">Localização</th>
                                <th style="padding: 14px 16px; border-bottom: 2px solid #E2E8F0; color: #475569; font-weight: 700; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em;">Tipo</th>
                                <th style="padding: 14px 16px; border-bottom: 2px solid #E2E8F0; color: #475569; font-weight: 700; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em;">Operadoras</th>
                                <th style="padding: 14px 16px; border-bottom: 2px solid #E2E8F0; color: #475569; font-weight: 700; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; width: 90px; text-align: center;">Ações</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${itensPagina.map(item => {
                                const isSelected = itensSelecionados.has(item.id);

                                return `
                                    <tr style="transition: background 0.15s ease; ${isSelected ? 'background: #EFF6FF;' : 'background: #FFFFFF;'}" onmouseover="if (!this.dataset.selected) this.style.background='#F8FAFC'" onmouseout="if (!this.dataset.selected) this.style.background='${isSelected ? '#EFF6FF' : '#FFFFFF'}'" data-selected="${isSelected ? 'true' : ''}">
                                        <td style="padding: 14px 16px; border-bottom: 1px solid #E2E8F0; text-align: center;">
                                            <input type="checkbox" class="admin-checkbox row-select-checkbox" data-id="${escaparHTML(item.id)}" ${isSelected ? 'checked' : ''}>
                                        </td>
                                        <td style="padding: 14px 16px; border-bottom: 1px solid #E2E8F0; color: #0F172A; font-weight: 600;">
                                            ${escaparHTML(item.nome || 'Sem nome')}
                                            ${item.planos ? `<div style="font-size: 0.82rem; color: #64748B; font-weight: normal; margin-top: 3px;">Planos: ${escaparHTML(item.planos)}</div>` : ''}
                                        </td>
                                        <td style="padding: 14px 16px; border-bottom: 1px solid #E2E8F0; color: #475569; font-size: 0.9rem;">
                                            ${escaparHTML(item.cidade || '—')}, ${escaparHTML(item.estado || '—')}
                                        </td>
                                        <td style="padding: 14px 16px; border-bottom: 1px solid #E2E8F0; color: #475569; font-size: 0.9rem;">
                                            <span style="text-transform: capitalize; background: #F1F5F9; color: #334155; padding: 2px 8px; border-radius: 4px; font-size: 0.8rem; font-weight: 500;">${escaparHTML(item.tipo || '—')}</span>
                                        </td>
                                        <td style="padding: 14px 16px; border-bottom: 1px solid #E2E8F0;">
                                            ${(item.operadoras || []).map(op =>
                                                `<span class="operadora-badge ${escaparHTML(op)}" style="margin-right: 4px; margin-bottom: 2px;">${escaparHTML(getOperadoraNome(op))}</span>`
                                            ).join('')}
                                        </td>
                                        <td style="padding: 14px 16px; border-bottom: 1px solid #E2E8F0; text-align: center;">
                                            <button data-delete-id="${escaparHTML(item.id)}" class="btn-action btn-delete" title="Excluir estabelecimento">
                                                <i class="fas fa-trash"></i>
                                            </button>
                                        </td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                `;

                dataTable.innerHTML = tableHTML;

                dataTable.querySelectorAll('[data-delete-id]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const item = dadosHospitais.find(item => item.id === btn.dataset.deleteId);
                        if (item) window.excluirItem(item.id, item.nome);
                    });
                });

                // Event listener checkbox "Selecionar Todos da Página"
                const selectAllCb = document.getElementById('selectAllPageCheckbox');
                if (selectAllCb) {
                    selectAllCb.addEventListener('change', (e) => {
                        const checked = e.target.checked;
                        itensPagina.forEach(it => {
                            if (checked) {
                                itensSelecionados.add(it.id);
                            } else {
                                itensSelecionados.delete(it.id);
                            }
                        });
                        atualizarBadgeSelecionados();
                        renderizarTabela();
                    });
                }

                // Event listeners checkboxes individuais de cada linha
                document.querySelectorAll('.row-select-checkbox').forEach(cb => {
                    cb.addEventListener('change', (e) => {
                        const id = e.target.getAttribute('data-id');
                        if (e.target.checked) {
                            itensSelecionados.add(id);
                        } else {
                            itensSelecionados.delete(id);
                        }
                        atualizarBadgeSelecionados();
                        const todosMarcados = itensPagina.every(it => itensSelecionados.has(it.id));
                        if (selectAllCb) selectAllCb.checked = todosMarcados;
                    });
                });

                // Paginação
                if (viewPagination) {
                    if (totalItens > ITENS_POR_PAGINA) {
                        viewPagination.style.display = 'flex';
                        if (paginationInfo) paginationInfo.textContent = `Mostrando ${inicio + 1}–${fim} de ${totalItens} registros`;
                        if (paginationPageNum) paginationPageNum.textContent = `Página ${paginaAtual} de ${totalPaginas}`;
                        if (btnPrevPage) btnPrevPage.disabled = paginaAtual <= 1;
                        if (btnNextPage) btnNextPage.disabled = paginaAtual >= totalPaginas;
                    } else {
                        viewPagination.style.display = 'none';
                    }
                }
            }

            // Exclusão individual
            window.excluirItem = async function(id, nome) {
                if (operacaoEmAndamento) return;
                const label = nome ? `"${nome}"` : 'este estabelecimento';
                if (confirm(`Tem certeza que deseja excluir ${label}? Esta ação é permanente.`)) {
                    definirOcupado(true);
                    await repositorio.marcarAlteracao().then(() => hospitaisCollection.doc(id).delete()).then(async () => {
                        dadosHospitais = repositorio.remover([id]);
                        itensSelecionados.delete(id);
                        popularFiltroEstados();
                        popularFiltroCidades();
                        aplicarFiltrosETabela(false);
                        await registrarHistorico({ acao: 'exclusao', removidos: 1, detalhe: String(nome || id).slice(0, 500) });
                        await publicarPortal();
                        alert('Item excluído com sucesso!');
                    }).catch(error => {
                        console.error("Erro ao excluir:", error);
                        alert('Erro ao excluir o item.');
                    }).finally(() => definirOcupado(false));
                }
            };

            // Modal de confirmação segura para exclusão em lote
            function abrirModalConfirmacaoExclusao({ titulo, descricaoFiltros, idsParaExcluir, onConfirmado }) {
                const total = idsParaExcluir.length;
                if (total === 0) return;

                const modalExistente = document.getElementById('bulkDeleteModal');
                if (modalExistente) modalExistente.remove();

                const modal = document.createElement('div');
                modal.id = 'bulkDeleteModal';
                modal.style.cssText = `
                    position: fixed;
                    top: 0;
                    left: 0;
                    width: 100%;
                    height: 100%;
                    background: rgba(0, 0, 0, 0.85);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    z-index: 10002;
                    padding: 20px;
                `;

                // Amostra dos registros afetados
                const amostra = dadosHospitais.filter(h => idsParaExcluir.includes(h.id)).slice(0, 4);

                modal.innerHTML = `
                    <div style="
                        background: #FFFFFF;
                        border: 1px solid #E2E8F0;
                        border-radius: 16px;
                        padding: 32px;
                        max-width: 560px;
                        width: 100%;
                        color: #0F172A;
                        box-shadow: 0 25px 50px -12px rgba(15, 23, 42, 0.25);
                    ">
                        <div style="display: flex; align-items: center; gap: 14px; margin-bottom: 20px;">
                            <div style="background: #FEF2F2; width: 48px; height: 48px; border-radius: 50%; display: flex; align-items: center; justify-content: center; border: 1px solid #FECACA; flex-shrink: 0;">
                                <i class="fas fa-exclamation-triangle" style="color: #DC2626; font-size: 1.4rem;"></i>
                            </div>
                            <div>
                                <h3 style="margin: 0; font-size: 1.3rem; font-weight: 700; color: #0F172A;">${escaparHTML(titulo)}</h3>
                                <div style="color: #DC2626; font-weight: 600; font-size: 0.88rem; margin-top: 2px;">
                                    Atenção: Esta ação é definitiva e não poderá ser desfeita!
                                </div>
                            </div>
                        </div>

                        <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 16px; margin-bottom: 20px;">
                            <div style="font-size: 0.95rem; margin-bottom: 6px;">
                                <strong>Total a excluir:</strong> <span style="color: #DC2626; font-weight: 700; font-size: 1.1rem;">${total} registro(s)</span>
                            </div>
                            <div style="font-size: 0.9rem; color: #475569; margin-bottom: 10px;">
                                <strong>Critérios:</strong> <span style="color: #1D4ED8; font-weight: 600;">${escaparHTML(descricaoFiltros)}</span>
                            </div>
                            <div style="font-size: 0.85rem; color: #64748B;">
                                <strong>Exemplos de estabelecimentos afetados:</strong>
                                <ul style="margin: 6px 0 0 18px; padding: 0;">
                                    ${amostra.map(a => `<li style="margin-bottom: 3px;"><strong style="color: #0F172A;">${escaparHTML(a.nome)}</strong> (${escaparHTML(a.cidade || '—')}, ${escaparHTML(a.estado || '—')})</li>`).join('')}
                                    ${total > 4 ? `<li>... e mais ${total - 4} estabelecimento(s)</li>` : ''}
                                </ul>
                            </div>
                        </div>

                        <div style="margin-bottom: 22px;">
                            <label style="display: block; font-size: 0.88rem; font-weight: 600; margin-bottom: 8px; color: #0F172A;">
                                Para confirmar a exclusão, digite a palavra <strong style="color: #DC2626; letter-spacing: 0.5px;">EXCLUIR</strong> abaixo:
                            </label>
                            <input type="text" id="confirmDeleteWordInput" placeholder="Digite EXCLUIR" autocomplete="off" style="
                                width: 100%;
                                padding: 12px 14px;
                                border: 1.5px solid #E2E8F0;
                                border-radius: 8px;
                                background: #FFFFFF;
                                color: #0F172A;
                                font-size: 0.95rem;
                                outline: none;
                                box-sizing: border-box;
                            ">
                        </div>

                        <div id="deleteProgressBox" style="display: none; margin-bottom: 18px; text-align: center; color: #DC2626; font-weight: 600;">
                            <i class="fas fa-spinner fa-spin"></i> <span id="deleteProgressText">Excluindo registros...</span>
                        </div>

                        <div style="display: flex; justify-content: flex-end; gap: 10px;">
                            <button type="button" id="btnCancelBulkDelete" class="btn btn-secondary btn-sm">Cancelar</button>
                            <button type="button" id="btnConfirmBulkDelete" class="btn btn-danger btn-sm" disabled>
                                <i class="fas fa-trash-alt"></i> Confirmar Exclusão
                            </button>
                        </div>
                    </div>
                `;

                document.body.appendChild(modal);

                const inputWord = document.getElementById('confirmDeleteWordInput');
                const btnConfirm = document.getElementById('btnConfirmBulkDelete');
                const btnCancel = document.getElementById('btnCancelBulkDelete');
                const progressBox = document.getElementById('deleteProgressBox');
                const progressText = document.getElementById('deleteProgressText');

                inputWord.focus();
                inputWord.addEventListener('input', () => {
                    const match = inputWord.value.trim().toUpperCase() === 'EXCLUIR';
                    btnConfirm.disabled = !match;
                });

                btnCancel.addEventListener('click', () => {
                    modal.remove();
                });

                btnConfirm.addEventListener('click', async () => {
                    if (operacaoEmAndamento) return;
                    definirOcupado(true);
                    btnConfirm.disabled = true;
                    btnCancel.disabled = true;
                    inputWord.disabled = true;
                    progressBox.style.display = 'block';

                    try {
                        await onConfirmado((msg) => {
                            if (progressText) progressText.textContent = msg;
                        });
                        modal.remove();
                    } catch (err) {
                        console.error('Erro na exclusão em lote:', err);
                        alert('Ocorreu um erro ao excluir os dados: ' + err.message);
                        btnConfirm.disabled = false;
                        btnCancel.disabled = false;
                        inputWord.disabled = false;
                        progressBox.style.display = 'none';
                    } finally { definirOcupado(false); }
                });
            }

            // Rotina de exclusão em lotes (batch chunks de até 400 docs para segurança no Firestore)
            async function processarExclusaoEmLotesFirestore(ids, onProgresso) {
                const CHUNK_SIZE = 400;
                const total = ids.length;
                await repositorio.marcarAlteracao();

                for (let i = 0; i < total; i += CHUNK_SIZE) {
                    const chunk = ids.slice(i, i + CHUNK_SIZE);
                    if (onProgresso) {
                        onProgresso(`Excluindo ${Math.min(i + chunk.length, total)} de ${total} registros...`);
                    }

                    const batch = db.batch();
                    chunk.forEach(id => {
                        const ref = hospitaisCollection.doc(id);
                        batch.delete(ref);
                    });

                    await batch.commit();
                    dadosHospitais = repositorio.remover(chunk);
                    chunk.forEach(id => itensSelecionados.delete(id));
                    atualizarDadosLocais(dadosHospitais);
                }

                // Atualizar cache local
                dadosHospitais = repositorio.remover(ids);

                // Limpar seleção
                ids.forEach(id => itensSelecionados.delete(id));

                // Atualizar filtros e interface
                popularFiltroEstados();
                popularFiltroCidades();
                aplicarFiltrosETabela(false);

                await registrarHistorico({ acao: 'exclusao', removidos: total });
                await publicarPortal();
                alert(`${total} registro(s) excluído(s) com sucesso!`);
            }

            // --- EVENT LISTENERS ---

            // Baixar modelo Excel
            const baixarModeloBtn = document.getElementById('baixarModelo');
            if (baixarModeloBtn) {
                baixarModeloBtn.addEventListener('click', baixarModeloExcel);
            }

            // Upload de arquivo
                if (fileInput) {
                    fileInput.addEventListener('change', (e) => {
                        if (e.target.files.length > 0) {
                            handleFile(e.target.files[0]);
                        }
                    });
                }

                // Drag and drop
                if (uploadArea) {
                    uploadArea.addEventListener('dragover', (e) => {
                        e.preventDefault();
                        uploadArea.classList.add('dragover');
                    });

                    uploadArea.addEventListener('dragleave', () => {
                        uploadArea.classList.remove('dragover');
                    });

                    uploadArea.addEventListener('drop', (e) => {
                        e.preventDefault();
                        uploadArea.classList.remove('dragover');
                        if (e.dataTransfer.files.length > 0) {
                            handleFile(e.dataTransfer.files[0]);
                        }
                    });
                }

            // Botão cancelar upload
            if (cancelUploadBtn) {
                cancelUploadBtn.addEventListener('click', () => {
                    if (operacaoEmAndamento) return;
                    importacaoPendente = null; errosPlanilha = []; ignoradosUpload = 0;
                    uploadPreview.classList.add('hidden');
                    if (fileInput) fileInput.value = '';
                    dadosUpload = [];
                });
            }

            // One server snapshot per import; all duplicate checks are local.
            confirmUploadBtn.addEventListener('click', async () => {
                if (operacaoEmAndamento || errosPlanilha.length || !dadosUpload.length) return;
                const sessao = versaoSessao;
                definirOcupado(true);
                try {
                    if (!importacaoPendente) {
                        confirmUploadBtn.textContent = 'Conferindo a versão do painel...';
                        if (!await painelAtualizado()) return;
                    }
                    if (!importacaoPendente && operadoraAtualizacao && document.getElementById('modoAtualizacao')?.checked) {
                        confirmUploadBtn.textContent = 'Comparando com o portal...';
                        const dados = await repositorio.sincronizar();
                        atualizarDadosLocais(dados);
                        const plano = RedeData.calcularAtualizacao(dados, dadosUpload, operadoraAtualizacao);
                        const exemplos = (lista, f) => lista.slice(0, 5).map(x => '  • ' + f(x)).join('\n');
                        const nome = r => r.nome + ' — ' + r.cidade + '/' + r.estado;
                        const queda = plano.totalAtual > 0 && plano.removidos.length / plano.totalAtual > 0.2;
                        const resumo = 'Atualizar ' + getOperadoraNome(operadoraAtualizacao) + ' em ' + plano.ufs.join(', ') + '\n\n' +
                            'Hoje no portal: ' + plano.totalAtual + '\n' +
                            'Novos: ' + plano.novos.length + '\n' + exemplos(plano.novos, nome) + '\n' +
                            'Alterados: ' + plano.alterados.length + '\n' + exemplos(plano.alterados, a => nome(a.dados)) + '\n' +
                            'Removidos: ' + plano.removidos.length + '\n' + exemplos(plano.removidos, nome) + '\n' +
                            'Sem mudança: ' + plano.iguais +
                            (plano.foraDoEscopo ? '\nCom mais de uma operadora (não alterados): ' + plano.foraDoEscopo : '') +
                            (plano.preservados ? '\nDe outra origem, não alterados (ex.: hospitais da ANS × clínicas do buscador): ' + plano.preservados : '') +
                            (plano.jaNaOutraOrigem ? '\nJá cadastrados pela outra origem (não duplicados): ' + plano.jaNaOutraOrigem : '') +
                            (queda ? '\n\nATENÇÃO: mais de 20% dos registros atuais serão removidos. Confira se a planilha está completa.' : '') +
                            '\n\nConfirmar?';
                        if (!plano.novos.length && !plano.alterados.length && !plano.removidos.length) {
                            alert('Nenhuma mudança: o portal já está igual à planilha.'); return;
                        }
                        if (!confirm(resumo)) return;
                        importacaoPendente = RedeData.criarAtualizacao(hospitaisCollection, plano);
                        importacaoPendente.historico = { acao: 'atualizacao-rede', operadora: operadoraAtualizacao,
                            ufs: plano.ufs.join(','), incluidos: plano.novos.length, alterados: plano.alterados.length,
                            removidos: plano.removidos.length,
                            ...(origemRobo ? { detalhe: ('Coleta do robô ' + origemRobo).slice(0, 500) } : {}) };
                    }
                    if (!importacaoPendente) {
                        confirmUploadBtn.textContent = 'Verificando duplicatas...';
                        const dados = await repositorio.sincronizar();
                        atualizarDadosLocais(dados);
                        const indice = RedeData.indice(dados);
                        const duplicatas = dadosUpload.flatMap(registro =>
                            (indice.get(chaveRegistro(registro)) || []).map(existente => ({
                                novoRegistro: registro, registroExistente: existente
                            })));
                        if (duplicatas.length) {
                            const acao = await solicitarAcaoDuplicatas(duplicatas);
                            if (acao === 'cancelar') return;
                            if (acao === 'ignorar') {
                                const antes = dadosUpload.length;
                                dadosUpload = dadosUpload.filter(registro => !indice.has(chaveRegistro(registro)));
                                ignoradosUpload += antes - dadosUpload.length;
                            }
                        }
                        if (!dadosUpload.length) {
                            alert('Todos os registros já existem. Nenhum registro enviado.');
                            uploadPreview.classList.add('hidden'); return;
                        }
                        importacaoPendente = RedeData.criarImportacao(hospitaisCollection, dadosUpload);
                        importacaoPendente.historico = { acao: 'importacao', incluidos: dadosUpload.length,
                            ...(operadoraAtualizacao ? { operadora: operadoraAtualizacao } : {}),
                            ...(origemRobo ? { detalhe: ('Coleta do robô ' + origemRobo).slice(0, 500) } : {}) };
                    }
                    exigirSessao(sessao);
                    await repositorio.marcarAlteracao();
                    await RedeData.enviarImportacao(db, importacaoPendente,
                        (registros, removidos = []) => {
                            repositorio.adicionar(registros);
                            atualizarDadosLocais(repositorio.remover(removidos));
                        },
                        (salvos, total) => {
                            confirmUploadBtn.textContent = 'Enviados ' + salvos + ' de ' + total;
                            previewTableContainer.textContent = 'Enviados ' + salvos + ' de ' + total + '. Ignorados: ' + ignoradosUpload;
                        }, () => exigirSessao(sessao));
                    confirmUploadBtn.textContent = 'Publicando no portal...';
                    const historico = importacaoPendente.historico || { acao: 'importacao' };
                    await registrarHistorico(historico);
                    await publicarPortal(historico.acao === 'atualizacao-rede' ? historico.operadora : null);
                    alert(importacaoPendente.atualizacao
                        ? 'Atualização concluída: ' + importacaoPendente.confirmados + ' inclusões, alterações e remoções gravadas.'
                        : importacaoPendente.confirmados + ' registros confirmados. Ignorados: ' + ignoradosUpload + '.');
                    importacaoPendente = null; dadosUpload = []; fileInput.value = '';
                    uploadPreview.classList.add('hidden');
                } catch (error) {
                    console.error(error);
                    if (sessao !== versaoSessao) return;
                    const confirmados = importacaoPendente?.confirmados || 0;
                    const pendentes = importacaoPendente ? importacaoPendente.itens.length - confirmados : dadosUpload.length;
                    previewTableContainer.textContent = 'Importação interrompida. Confirmados: ' + confirmados +
                        '. Pendentes: ' + pendentes + '. ' + error.message +
                        '. Use Confirmar/Retomar Upload para continuar na mesma sessão.';
                    alert('Importação interrompida: ' + error.message);
                } finally {
                    if (sessao !== versaoSessao) return;
                    definirOcupado(false);
                    confirmUploadBtn.textContent = importacaoPendente ? 'Retomar Upload' : 'Confirmar Upload';
                    confirmUploadBtn.disabled = !dadosUpload.length || errosPlanilha.length > 0;
                }
            });


            // --- EVENT LISTENERS DA ABA VISUALIZAR DADOS ---

            // Debounce para busca de texto
            let searchTimeout = null;
            if (viewSearch) {
                viewSearch.addEventListener('input', () => {
                    clearTimeout(searchTimeout);
                    searchTimeout = setTimeout(() => {
                        aplicarFiltrosETabela(true);
                    }, 250);
                });
            }

            // Filtro de Estado: atualiza as cidades disponíveis e reaplica filtros
            if (viewEstado) {
                viewEstado.addEventListener('change', () => {
                    popularFiltroCidades();
                    aplicarFiltrosETabela(true);
                });
            }

            // Filtro de Cidade
            if (viewCidade) {
                viewCidade.addEventListener('change', () => {
                    aplicarFiltrosETabela(true);
                });
            }

            // Filtro de Operadora
            if (viewFilter) {
                viewFilter.addEventListener('change', () => {
                    aplicarFiltrosETabela(true);
                });
            }

            // Botão Limpar Filtros
            if (clearViewFiltersBtn) {
                clearViewFiltersBtn.addEventListener('click', () => {
                    if (viewSearch) viewSearch.value = '';
                    if (viewEstado) viewEstado.value = '';
                    popularFiltroCidades();
                    if (viewCidade) viewCidade.value = '';
                    if (viewFilter) viewFilter.value = '';
                    aplicarFiltrosETabela(true);
                });
            }

            // Botão Atualizar Dados do Banco
            if (reloadViewDataBtn) {
                reloadViewDataBtn.addEventListener('click', async () => {
                    if (operacaoEmAndamento) return;
                    definirOcupado(true);
                    const icone = reloadViewDataBtn.querySelector('i');
                    if (icone) icone.classList.add('fa-spin');
                    reloadViewDataBtn.disabled = true;

                    try { await carregarTabelaDados(true); } finally {
                        definirOcupado(false);
                        if (icone) icone.classList.remove('fa-spin');
                        reloadViewDataBtn.disabled = false;
                    }
                });
            }

            // Botão Excluir Grupo Filtrado
            if (btnExcluirGrupo) {
                btnExcluirGrupo.addEventListener('click', () => {
                    const total = dadosFiltrados.length;
                    if (total === 0) {
                        alert('Nenhum registro selecionado pelos filtros atuais.');
                        return;
                    }

                    const estado = viewEstado ? viewEstado.value.trim().toUpperCase() : '';
                    const cidade = viewCidade ? viewCidade.value.trim() : '';
                    const operadora = viewFilter ? viewFilter.value.trim() : '';
                    const busca = viewSearch ? viewSearch.value.trim() : '';

                    let rotulosFiltro = [];
                    if (estado) rotulosFiltro.push(`Estado: ${estado}`);
                    if (cidade) rotulosFiltro.push(`Cidade: ${escaparHTML(cidade)}`);
                    if (operadora) rotulosFiltro.push(`Operadora: ${getOperadoraNome(operadora)}`);
                    if (busca) rotulosFiltro.push(`Busca: "${busca}"`);

                    const descricaoFiltros = rotulosFiltro.length > 0
                        ? rotulosFiltro.join(' | ')
                        : 'Todos os registros exibidos';

                    const idsParaExcluir = dadosFiltrados.map(d => d.id);

                    abrirModalConfirmacaoExclusao({
                        titulo: `Exclusão em Grupo (${total} registros)`,
                        descricaoFiltros: descricaoFiltros,
                        idsParaExcluir: idsParaExcluir,
                        onConfirmado: async (onProgresso) => {
                            await processarExclusaoEmLotesFirestore(idsParaExcluir, onProgresso);
                        }
                    });
                });
            }

            // Botão Excluir Selecionados via Checkbox
            if (btnExcluirSelecionados) {
                btnExcluirSelecionados.addEventListener('click', () => {
                    const idsParaExcluir = Array.from(itensSelecionados);
                    const total = idsParaExcluir.length;
                    if (total === 0) {
                        alert('Nenhum registro marcado para exclusão.');
                        return;
                    }

                    abrirModalConfirmacaoExclusao({
                        titulo: `Exclusão de Registros Selecionados`,
                        descricaoFiltros: `${total} estabelecimento(s) selecionado(s) individualmente via caixa de seleção`,
                        idsParaExcluir: idsParaExcluir,
                        onConfirmado: async (onProgresso) => {
                            await processarExclusaoEmLotesFirestore(idsParaExcluir, onProgresso);
                        }
                    });
                });
            }

            // Paginação: Botão Anterior
            if (btnPrevPage) {
                btnPrevPage.addEventListener('click', () => {
                    if (paginaAtual > 1) {
                        paginaAtual--;
                        renderizarTabela();
                    }
                });
            }

            // Paginação: Botão Próxima
            if (btnNextPage) {
                btnNextPage.addEventListener('click', () => {
                    const totalPaginas = Math.ceil(dadosFiltrados.length / ITENS_POR_PAGINA);
                    if (paginaAtual < totalPaginas) {
                        paginaAtual++;
                        renderizarTabela();
                    }
                });
            }

            // --- INICIALIZAÇÃO ---
            console.log('Admin inicializado com sucesso!');
        }
