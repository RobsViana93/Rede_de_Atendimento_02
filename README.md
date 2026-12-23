# Rede de Atendimento — Pesquisa de Planos de Saúde

Portal de consulta de hospitais, clínicas e laboratórios, com painel de cadastro,
importação de Excel e exclusão de registros. HTML, CSS e JavaScript puro, Firebase
Authentication e Firestore. Não há servidor próprio nem compilação obrigatória.

## Estrutura

| Arquivo | Responsabilidade |
|---|---|
| `index.html` | Consulta pública e botão Atualizar dados |
| `script.js` | Busca, filtros e exibição em grupos de 50 |
| `admin.html` | Interface e estilos específicos do login |
| `admin.js` | Autenticação, tabela, cadastro, importação e exclusão |
| `rede-data.js` | Validação, normalização, índice de duplicatas, repositório e lotes |
| `styles.css` | Estilos compartilhados e responsividade |
| `firebase-config.js` | Configuração local, ignorada pelo Git e publicada no Hosting |
| `firebase-config.example.js`, `env.example` | Modelos de configuração |
| `generate-config.sh` | Geração de configuração a partir de `.env` |
| `firebase.json` | Hosting, cache, cabeçalhos e caminho das regras |
| `firebase.emulator.json` | Configuração isolada dos testes do Firestore em localhost |
| `firestore.rules` | Segurança e validação do Firestore, na raiz |
| `.firebaserc` | Projeto padrão: `rede-de-atendimento-saude` |
| `_config.yml` | Compatibilidade com GitHub Pages/Jekyll |
| `tests/` | Testes offline com Node, sem acessar o Firebase |

Bibliotecas via CDN: Firebase SDK 8.10.1, SheetJS 0.18.5, Font Awesome e Inter.
O arquivo `download` é um arquivo de texto legado, não o modelo Excel; é excluído
da publicação. O modelo Excel é gerado pelo botão do painel.

## Leituras e fluxo de importação

Antes, cada linha da planilha provocava uma consulta de toda a coleção. Para uma
base de N documentos e M linhas, a verificação podia ler aproximadamente N × M
documentos quando atendida pelo servidor.

Agora o admin lê a mesma cópia compacta que a página pública (`publicacao/meta` e
`publicacao/parte-N`, poucos documentos grandes), e não um documento por registro:

1. O login lê `meta`, a marca `pendente` e as partes, e a barra de status confere `meta` e `pendente`
   de novo. Medido em 01/12/2026, com 11.012 registros em 2 partes: **6 leituras por login**
   (antes, cerca de 11 mil), mais 1 leitura de `admins/{uid}` para conferir o papel. O uso do console do Firebase também conta na cota: abrir a aba Dados
   do Firestore pode custar centenas de leituras.
2. Antes de cada cadastro ou importação, o admin confere `meta` e `pendente` (2 leituras). Só relê as
   partes se outra versão foi publicada (por exemplo, por outro administrador).
3. Antes de gravar no banco, o admin cria `publicacao/pendente`; a publicação, refeita após cada
   alteração, apaga a marca no mesmo lote. Se a marca existe (publicação falhou ou importação foi
   interrompida), a cópia pode estar defasada e o admin lê a coleção completa, como antes.
4. "Recarregar do banco" lê a coleção completa sob demanda (uma leitura por registro).
5. Um `Map` agrupa a base por nome, cidade e estado normalizados. Todas as linhas são comparadas em memória.
6. Duplicatas internas são removidas. Duplicatas da base podem ser ignoradas, canceladas ou enviadas por escolha explícita.
7. A gravação usa até 400 documentos por lote e uma estimativa conservadora de 4 MiB em UTF-8 para limitar o tamanho dos pedidos.
8. Cada lote confirmado atualiza a memória e a tabela. Não há consulta completa após gravar ou excluir.

Filtros, paginação e mudança de aba reutilizam os dados da sessão. Se a leitura falhar,
a importação é interrompida; a falha não significa base vazia.

Exemplo: com 11 mil registros (2 partes), entrar no admin e importar uma planilha custa
cerca de 6 leituras, contra cerca de 22 mil antes (a coleção inteira no login e de novo
na verificação). O plano gratuito permite 50 mil leituras por dia. Esta é uma estimativa,
não um contador de faturamento. Consulte o uso real no console Firebase.

### Falha parcial e retomada

Lotes são atômicos individualmente; a planilha inteira não é uma única transação.
O painel informa confirmados, ignorados e pendentes. Use **Retomar Upload** na mesma
sessão: as referências são geradas antes do envio e reutilizadas se a resposta
de um lote for perdida, evitando novos documentos na repetição da tentativa.
A repetição de uma gravação ainda pode contar como outra escrita.

Não feche/recarregue a página nem saia da sessão para retomar a tentativa existente.
Os IDs pendentes são mantidos em memória. Ao sair, a tentativa é descartada; os lotes
já salvos permanecem no banco. Para reimportar depois, confira os registros existentes
e escolha ignorar duplicadas. Operações e uploads simultâneos no mesmo painel ficam bloqueados.

## Consulta pública

O site não lê a coleção `hospitais` documento a documento: lê a **publicação**, uma cópia
compacta na coleção `publicacao` (`meta` + `parte-0`, `parte-1`...; textos repetidos num
dicionário, até ~900 KB por documento). Com ~10 mil registros são 2 a 3 leituras por visita,
em vez de uma por registro (a cota gratuita do Firestore é de 50 mil leituras por dia).
O admin refaz a publicação, a partir dos dados já carregados na sessão, ao fim de cada
importação, cadastro e exclusão; a barra no topo do admin mostra a data da última
publicação e o botão **Publicar no portal** permite refazê-la. A gravação é um único lote
atômico e a página confere a versão de todas as partes; sem publicação válida, ela volta a
ler a coleção completa. A página mostra a data da publicação em "Dados atualizados em".

O site carrega os dados uma vez por abertura, sem assinatura `onSnapshot`.
Busca sem acentos, filtros e Mostrar mais trabalham localmente. Para obter novos
cadastros sem reabrir a página, use **Atualizar dados**. Se a atualização falhar,
os últimos resultados bem-sucedidos são preservados e a falha é informada.
As mudanças do banco não são mais recebidas automaticamente por todos os visitantes
durante uma importação.

**Baixar Excel** (no resumo da busca) exporta todos os resultados filtrados, não só os 50
exibidos. O SheetJS é carregado do cdnjs apenas no primeiro clique.

A aba **Comparar planos** mostra, para um estado (e opcionalmente cidade e tipo), até 4 planos
lado a lado, com ✓ onde o estabelecimento é coberto. A lógica fica em `RedeData.comparar`:
- O mesmo estabelecimento em operadoras diferentes vira uma linha só, pela chave
  `chaveEstabelecimento`: o "núcleo" do nome (sem o que está entre parênteses, pontuação, artigos,
  LTDA/S.A./S.C. e as palavras Hospital/Hosp/Maternidade/Mat), a cidade, a UF e se é hospital.
  Hospital só se junta com hospital. Ex.: "HOSPITAL SÃO RAIMUNDO (ICC)" = "HOSPITAL SAO RAIMUNDO";
  "GASTROCLINICA" = "HOSPITAL E MATERNIDADE GASTROCLINICA". Cada linha mostra os outros nomes em
  "Também listado como" (também no Excel), para o corretor conferir. Quando a mesma operadora lista
  dois nomes diferentes no mesmo núcleo, são unidades distintas (`agruparEstabelecimentos`):
  "HOSPITAL OTOCLINICA" e "HOSPITAL OTOCLINICA (SUL)" na Amil, e os três Mater Dei de BH, ficam separados,
  e as outras operadoras vão para a unidade de mesmo nome, contando o que está entre parênteses.
- "Ouro (apenas acomodação QP)" conta como Ouro e mostra a observação.
- "Todos os planos da Sul América" e "A partir do Exato até o Prestige" cobrem qualquer plano
  da operadora.
- As opções de plano saem dos próprios dados (`catalogoPlanos`). Na Bradesco, os hospitais
  usam as linhas da ANS ("Efetivo") e as clínicas, os nomes do buscador ("Efetivo IV").

A comparação pode ser baixada em Excel ou impressa/salva em PDF (a impressão mostra só a tabela).

**Ver no mapa** (em cada card, no comparador e na coluna Mapa dos Excel) abre a busca do Google
Maps por nome + cidade + UF. Substitui endereço e telefone na base, que não chegariam a toda a rede:
a medição de 11/12/2026 deu 55% de endereço e 48% de telefone (Amil e o buscador da Bradesco não
trazem endereço; o CNES só casa por nome em parte dos casos).

## Métricas de uso

Contagem anônima, sem cookies e sem dados pessoais. O portal junta os eventos da visita e grava de
uma vez (ao sair da página ou a cada 2 minutos); cada coisa conta uma vez por visita.

| Coleção | Conteúdo |
|---|---|
| `metricas/AAAA-MM-DD` (dia de Brasília) | visitas, buscas, buscas sem resultado, comparações, Excel da busca e da comparação, Ver no mapa, reportes, `op_<operadora>` e `uf_<UF>` |
| `metricas_termos/AAAA-MM__termo` | termo buscado no mês: `total` e `semResultado` |

- Os termos são normalizados (minúsculas, sem acentos) e só entram com letras e espaços, de 3 a 40
  caracteres: números (CPF, telefone) nunca são guardados. Conta o termo final, depois de 1,5 s sem digitar.
- Operadora e UF contam quando entram num filtro da busca ou numa coluna/estado do comparador.
- As chaves aceitas estão em `RedeData.CHAVES_METRICAS`; o bloco de `firestore.rules` foi gerado a
  partir dela (mantenha os dois iguais). As regras aceitam só soma de até 50 por chave e até 12 chaves
  por gravação (o resto vai na seguinte), por causa do limite de 1000 expressões por pedido; termos
  somam até 5. Só o admin lê.
- O admin mostra a aba **Uso do portal**: totais de 7 e 30 dias, por dia, operadoras, UFs e os termos
  mais buscados e sem resultado do mês (cerca de 30 + 40 leituras, só ao abrir a aba). Os termos usam os
  índices de `firestore.indexes.json`.
- Custo: uma gravação de contadores por visita, mais no máximo 10 termos.

## Planilha e dados

Cabeçalhos obrigatórios: `Nome`, `Estado`, `Cidade`, `Tipo`, `Operadoras`.
Cabeçalhos opcionais: `Modalidades`, `Planos`, `Razão Social` (a busca do portal também encontra o prestador por ela). A primeira aba é importada.
Linhas completamente vazias são ignoradas. Erros indicam a linha original da planilha
e bloqueiam o envio até a correção e nova seleção do arquivo.

| Campo no Firestore | Validação |
|---|---|
| `nome`, `cidade` | Texto obrigatório, até 300 caracteres |
| `estado` | Uma das 27 UFs, em maiúsculas |
| `tipo` | `hospital`, `clinica`, `laboratorio`; tipo vazio na planilha assume hospital |
| `operadoras` | Lista com pelo menos uma operadora válida |
| `modalidades`, `planos` | Texto opcional, até 10.000 caracteres por campo |

Chaves aceitas: `amil`, `amil-selecionada`, `amil-black`, `bradesco`, `sulamerica`, `hapvida`, `liv-saude`.
Aliases como Sul América, SulAmérica, Amil Selecionada, Liv Saúde e Clínica são
padronizados automaticamente. Operadoras desconhecidas, como Unimed, precisam ser
corrigidas; elas não são silenciosamente cadastradas.

Na leitura, grafias reconhecidas de documentos antigos são normalizadas apenas
em memória. Nenhum documento existente é migrado ou sobrescrito automaticamente.
Duplicatas existentes são preservadas para revisão manual.

## Atualização semanal das redes (robôs)

Os robôs gravam em `robos/saida/<operadora>/` (fora do Git e do deploy; uma pasta por operadora)
a planilha no formato de importação, um JSON e um relatório com o que entrou, saiu ou mudou desde a
coleta anterior.

Os hospitais da Amil e da Amil Selecionada vêm dos dados abertos da ANS (registro 326305, ver `robos/ans.cjs`). A Linha Amil fica com os hospitais dos
planos Bronze, Prata, Ouro, Platinum e Platinum Mais; a Selecionada, com os dos planos S380, S450 e S750.

`robos/kitcorretor.cjs` lê o resumo da rede PME em kitcorretoramil.com.br, que informa os planos: laboratórios e
clínicas da Amil (`amil_laboratorios`) e da Selecionada (`amil-selecionada_laboratorios`), e hospitais mais
laboratórios da Amil Black (`amil-black_rede`). Nas duas primeiras, ficam de fora os hospitais (vêm da ANS). As
variantes viram o plano que os hospitais já usam, com observação: "Ouro (exceto Ouro II)", "Bronze (apenas Bronze
RJ Mais)". Linhas sem município válido na UF ficam de fora e vão para o relatório. Não entram o S80 e o S1500,
que o site lista quase sem rede. Se uma coluna aparecer sem plano correspondente, o robô falha em vez de adivinhar.

Nenhum robô inclui profissionais pessoa física: nomes de pessoa são descartados por
`nomeDePessoa` (`robos/comum.cjs`), com os prenomes de `robos/prenomes.json`, e listados no relatório.

`robos/hapvida-unidades.cjs` coleta a rede própria do grupo Hapvida (Hapvida, NotreDame,
Clinipam, Minas e Porto Alegre) pela API pública da página de unidades
(www2.hapvida.com.br/unidades): clínicas, prontos atendimentos e laboratórios, que a ANS
não publica. Cidade e UF saem do endereço em texto livre, conferidas com a lista de
municípios do IBGE (cache de 30 dias em `robos/cache/`); o que não casar vai para o
relatório. Ficam de fora unidades administrativas (central de atendimento, biometria,
autorização), hospitais (vêm da ANS, com os planos; os não achados lá vão para o
relatório) e clínicas que a ANS já traz. Planos: "Rede própria Hapvida", porque o site
não informa planos por unidade. A planilha `hapvida_completa_<data>` junta essas unidades
à última coleta da ANS (`hapvida_ans_*`): importe-a com "Atualizar a rede" da Hapvida, que
substitui a rede inteira da operadora nas UFs da planilha.

`robos/liv.cjs` coleta a rede própria da Liv Saúde no guia médico
(livtech.livsaude.com.br), rede a rede (Rede 150 a 800, Própria, Executivo...), e usa
os nomes das redes como Planos. Ficam de fora a rede nacional Mediservice, a rede
odontológica e profissionais individuais (médicos, psicólogos etc.). Hospitais viram
`hospital`; laboratórios e centros de diagnóstico, `laboratorio`; clínicas, serviços
de diagnose e pronto atendimento, `clinica`. Modalidades trazem as especialidades do
guia e "Urgência e Emergência" quando marcado. Cada cidade de atendimento do
prestador gera um registro.

`robos/ans.cjs` atende operadoras cujo site bloqueia robôs (a consulta da Bradesco usa
reCAPTCHA): usa os dados abertos da ANS "Produtos e Prestadores Hospitalares", baixando o
zip (~2,3 GB, em `robos/cache/`, fora do Git) apenas quando a ANS publica versão nova. O
filtro `robos/ans_filtrar.py` (Python, biblioteca padrão) lê o zip sem descompactar e
mantém só vínculos ativos em planos ativos. Hoje cobre a Bradesco (registros 005711 e
421715) e o grupo Hapvida (Hapvida, NotreDame Intermédica, H.B. Saúde, Clinipam e Centro
Clínico Gaúcho): apenas hospitais, com "Urgência e Emergência" quando informado. A ANS
traz só a razão social; `robos/cnes_nomes.py` cruza cada estabelecimento com a base
pública do CNES (DATASUS, ~57 MB, renovada a cada 7 dias em `robos/cache/`) pelo código
CNES (sem ele, por CNPJ + município) e o Nome passa a ser o nome fantasia (ex.: "SEISA
SERVICOS INTEGRADOS DE SAUDE LTDA" vira "HOSPITAL MONTE KLINIKUM"); a razão social vai
para a coluna `Razão Social`, também usada na busca do portal. A base
liga cada hospital aos planos (`ID_PLANO`, único; `CD_PLANO` se repete entre
operadoras); os nomes vêm da base "Características dos Produtos"
(~72 MB, também em `robos/cache/`) e são agrupados em linhas comerciais (Premium, Top
Nacional, Nacional Flex, Efetivo...) por padrões definidos em `OPERADORAS` no `ans.cjs`.
A coluna Planos lista as linhas que o hospital atende; planos sem linha reconhecida
aparecem como "Outros planos Bradesco Saúde" (na Hapvida, "Planos de operadoras incorporadas"). A base não
traz especialidades.

As clínicas e laboratórios da Bradesco vêm do "buscador" (.xlsb) publicado em bradescoseguros.com.br
(Plano de Saúde › Rede de clínicas e consultórios). A página tem link direto para o arquivo (o reCAPTCHA
do site só protege a busca interativa): `node robos/bradesco-buscador.cjs` lê a página, baixa o .xlsb só
quando o link muda (estado em `robos/saida/bradesco/buscador_versao.json`; `--forcar` reprocessa) e chama
`node robos/bradesco-clinicas.cjs <arquivo.xlsb>` (requer `pip install pyxlsb`), que gera
`robos/saida/bradesco/bradesco_clinicas_<data>`. A aba "27 ufs" tem uma linha por prestador e
especialidade; cada nome + cidade + UF vira um registro, com as especialidades em Modalidades e as
colunas de plano marcadas em Planos. Ficam de fora profissionais individuais (código com 7 ou mais
dígitos), consultórios com nome de pessoa (prenome comum entre os profissionais, sem palavra como
Clínica, Centro, Instituto ou Ltda) e hospitais (vêm da ANS); todos vão listados no relatório. Cidades
seguem a grafia do IBGE e, no DF, as regiões administrativas viram Brasília. A rede de setembro/2026
gerou 13.690 registros (268 laboratórios). Pode ser importada com "Atualizar a rede": os hospitais da ANS
ficam preservados (ver abaixo), e os nomes que já existem como hospital da ANS não são duplicados.

Os laboratórios e serviços de diagnóstico (SADT) da Bradesco vêm dos PDFs "Lista de laboratórios por
linha de planos" (bradescoseguros.com.br › Plano de Saúde › Laboratórios por linha de planos): um por UF
e as listas das linhas regionais (Regional GO I, Regional NOSP, Rio+, São Paulo+).
`node robos/bradesco-laboratorios.cjs` baixa todos os PDFs da página e os lê com `robos/pdf_tabela.py`
(só biblioteca padrão: o ✓ de cada plano é um símbolo em hexadecimal, reagrupado por posição). O texto
das colunas é centralizado, então um bairro longo cai na coluna da cidade: a cidade é o maior começo do
texto que é município do IBGE. Hospitais ficam de fora (vêm da ANS). A coluna EFETIVO vira "Efetivo IV"
e FLEX vira "Nacional Flex", como no buscador. Gera `bradesco_laboratorios_<data>` com a modalidade
"Exames laboratoriais e de diagnóstico (SADT)". Em 12/12/2026: 31 PDFs, 8.296 prestadores (2.706
laboratórios), 940 hospitais deixados de fora; aplicada ao portal, seriam 4.330 novos e 3.958 nomes que
já existem como clínica ou hospital (não duplicados).

A SulAmérica foi cadastrada manualmente (nomes do site da operadora, que só coincidem com os
da ANS em ~20% dos casos), então `robos/sulamerica.cjs` não gera a rede pela ANS: aplica sobre
a rede atual do portal apenas o que mudou na ANS desde a base de vínculos.
`node robos/sulamerica.cjs --vincular` cria `robos/dados/sulamerica_base.json` (versionado):
liga registros do portal a hospitais da ANS (nome exato, ou casamento forte e sem disputa) e
guarda a foto da ANS daquele dia; os demais vão para `robos/dados/sulamerica_revisao.csv`, com
3 candidatos. Preencha "CNES escolhido" (ou "nenhum") no Excel, salve como CSV e rode o
comando de novo para incorporar. A cada versão nova da ANS, `ans.cjs` gera a planilha completa
da SulAmérica: remove os vinculados que saíram da rede, retira dos Planos os rótulos que
sumiram desde a base (Exato/Clássico/Especial/Executivo/Prestige/Direto, com Enf/Apt pelo
QC/QP do nome do plano; "Todos os planos" vira a lista explícita) e inclui hospitais que
entraram depois da base. Registros sem vínculo nunca mudam, e os
laboratórios (origem `sadt`) ficam fora desta planilha. Importe com "Atualizar a rede
SulAmérica". A leitura da rede atual usa a cópia publicada do portal (cerca de 3 leituras, sem chave);
com `PORTAL_JSON=<arquivo>` usa uma cópia local.

### Execução semanal no GitHub Actions

O workflow `.github/workflows/robos.yml` roda toda segunda às 7h (Brasília) e também sob demanda
(Actions → Robôs semanais → Run workflow; a opção "Reprocessar a ANS" força o `--forcar`).
Executa Liv Saúde, ANS (Amil, Amil Selecionada, Bradesco, Hapvida e SulAmérica), Amil pelo
kitcorretor (laboratórios e Amil Black), rede própria Hapvida, clínicas da Bradesco (buscador) e laboratórios da Bradesco (PDFs); a falha de um robô não impede os outros, e o job termina vermelho listando quem falhou
(o GitHub avisa por e-mail quem configurou o agendamento). Nada é gravado no Firestore.

As saídas ficam no branch `dados-robos`, com um único commit substituído a cada execução: só a
última coleta de cada prefixo (que serve de comparação para a seguinte), o estado da ANS
(`ans_versao.json`, para baixar o zip de 2,3 GB só quando houver versão nova) e o
`manifest.json` gerado por `robos/manifesto.cjs`. As planilhas e relatórios também ficam
30 dias como artefato da execução. O robô da SulAmérica lê a cópia publicada do portal
(cerca de 3 leituras) em vez da coleção inteira.

No admin, a aba Upload mostra **Coletas dos robôs** (lidas do GitHub, sem custo no Firestore).
**Revisar** carrega a coleta na prévia e marca "Atualizar a rede" quando cabe; a gravação só
acontece depois de confirmar o resumo, e o histórico registra a coleta de origem.
`hapvida_ans` não aparece porque já está dentro de `hapvida_completa`. As clínicas da Bradesco
(.xlsb) continuam manuais.

`robos/executar-robos.cmd` continua disponível para rodar localmente (log em
`robos/saida/execucoes.log`). `robos/comum.cjs` reúne a gravação da planilha, do JSON e do
relatório comum a todos os robôs.

Antes de **Revisar** e de confirmar uma importação nova, o painel compara o código aberto na aba com
o que está no ar. Se saiu uma versão mais nova, ou se não der para conferir, a importação é bloqueada
até recarregar a página (Ctrl + F5). **Retomar Upload** não é bloqueado.

No admin, ao enviar uma planilha de uma única operadora, a opção **Atualizar a rede**
inclui novos registros, atualiza os alterados e remove os que saíram, apenas para
essa operadora e nas UFs presentes na planilha. Registros com mais de uma operadora
não são alterados. O resumo é exibido antes da gravação, com alerta se mais de 20%
dos registros atuais forem removidos. Em registros já existentes, nome e cidade
cadastrados (com acentos) e o tipo clínica/laboratório são mantidos; a ordem dos
itens em Modalidades e Planos não conta como alteração. Cópias duplicadas da mesma
operadora são removidas.

**Origem dos registros** (`origemRegistro` em `rede-data.js`), pela marca nas Modalidades:
- `ans`: só as modalidades que o robô da ANS gera (Assistência Hospitalar, Serviços Hospitalares,
  Serviços de Alta Complexidade, Urgência e Emergência);
- `sadt`: exatamente "Exames laboratoriais e de diagnóstico (SADT)", dos PDFs de laboratórios da Bradesco e das
  lâminas de rede da SulAmérica;
- `outra`: as demais (ex.: especialidades das clínicas do buscador; "Clínica/Laboratório" dos laboratórios da Amil).

A planilha só inclui, atualiza e remove registros das origens que ela traz. Os das outras
origens aparecem no resumo como preservados, e um nome que já existe em outra origem não é duplicado. Planilha mista (ex.: `hapvida_completa`, ANS + outra)
substitui as origens que mistura. Medição de 12/12/2026: na Bradesco, os 1.909 registros da ANS são
exatamente os marcados; nenhum dos 13.690 do buscador é.

## Segurança

**Administradores por UID.** Só administra quem entra por e-mail/senha **e** tem um documento
em `admins/{uid}`. Esses documentos são criados apenas pelo console do Firebase (Firestore →
coleção `admins` → ID do documento = UID da conta em Authentication; o conteúdo pode ser
`{ nome: "..." }`). Uma conta sem documento é desconectada no login com uma mensagem que
mostra o UID dela. Cada gravação custa 1 leitura a mais (o `exists()` das regras).
**Antes de publicar estas regras, crie o documento da sua própria conta**, ou ninguém
conseguirá gravar. Para tirar o acesso de alguém, apague o documento dessa pessoa.

**Histórico.** Cada cadastro, importação, atualização de rede, exclusão, publicação manual e
reporte resolvido grava um documento em `historico` (quem, quando pela hora do servidor, ação,
operadora/UFs e quantos registros entraram, mudaram ou saíram). Ninguém altera nem apaga esses
documentos pelo site. A aba **Histórico e Reportes** do admin mostra as últimas 30 entradas, e
elas só são lidas quando a aba é aberta.

**Reportes.** Cada card da pesquisa tem **Reportar erro**. Qualquer visitante pode criar um reporte
(mensagem de 5 a 1.000 caracteres e contato opcional), e só o admin lê e marca como resolvido.
A criação é aberta, sem login: se aparecer spam, a próxima medida é o Firebase App Check.

**Data por operadora.** Ao concluir **Atualizar a rede** de uma operadora, a publicação grava em
`publicacao/meta.operadoras` a data dessa operadora (com merge, mantendo as demais), e a pesquisa
mostra "Redes atualizadas em: ...". Importações comuns e cadastros não mudam essas datas.

Leitura de `hospitais` é pública. Criação e atualização exigem autenticação pelo
provedor e-mail/senha, o documento em `admins` e os campos/tipos acima. Exclusão exige o mesmo,
mas pode remover documentos antigos fora do novo formato. Outras coleções são negadas.

Os valores da configuração web são entregues ao navegador. A proteção está nas
regras e na autorização. `.env`, logs, testes e arquivos internos são excluídos do
Firebase Hosting. Dados interpolados em HTML são escapados; o botão de exclusão
usa um listener em vez de inserir nome/ID dentro de JavaScript inline.

## Configuração e execução

1. Copie `firebase-config.example.js` para `firebase-config.js` e preencha os valores do console Firebase.
2. Ative Authentication por e-mail/senha e crie as contas da equipe.
3. Confirme o projeto em `.firebaserc`, os domínios autorizados e as regras.
4. Sirva a pasta por HTTP. Exemplo: `npx --yes serve .`.

Alternativamente, copie `env.example` para `.env`, preencha os valores e execute
`bash generate-config.sh` em um ambiente com Bash. Ao mudar de projeto, atualize
também `.firebaserc`; a configuração do navegador não altera o destino da CLI.

HTMLs não contêm front matter de Jekyll. Firebase Hosting é o destino configurado.
Em GitHub Pages, `firebase-config.js` precisa ser gerado/incluído no artefato de
publicação; um simples push do repositório não envia o arquivo ignorado pelo Git.
HTML, JavaScript e CSS usam revalidação de cache para evitar versões antigas após publicação,
incluindo o acesso direto a `/admin.html`.

## Validação e publicação

Testes offline, sem dependências npm nem consumo da quota:

```bash
node --test tests/*.test.cjs
node --check admin.js
node --check rede-data.js
node --check script.js
```

Eles cobrem uma consulta para a verificação de 500 registros contra uma base de
2.000, importação de 850, retomada com resposta perdida, erros de leitura,
padronização, sessão, cancelamento/ignorar duplicatas e filtros sem consultas.
Os testes de interface usam DOM/Firebase simulados; não substituem uma validação
visual no navegador nem a compilação das regras no emulador.

Testes das regras no Firestore Emulator, com Java 21 e Firebase CLI:

```bash
firebase emulators:exec --only firestore --project demo-rede-tests --config firebase.emulator.json "node --test tests/firestore-rules.emulator.cjs"
```

No PowerShell, use `firebase.cmd` caso a política de execução bloqueie o wrapper
`firebase.ps1`. O primeiro uso pode baixar o componente do emulador.
A configuração usa somente localhost e o projeto fictício `demo-rede-tests`.
Os testes recusam execução sem `FIRESTORE_EMULATOR_HOST` em loopback e não acessam
o banco de produção. A limpeza de dados acontece apenas nessa base emulada.

Os 17 testes de regras foram executados com sucesso (11/12/2026): papel de admin por UID, histórico, reportes, métricas,
publicação da página pública, leitura pública de documento
e coleção, rejeição de escrita sem login/anônima, criação/atualização/exclusão por
e-mail/senha, rejeição de outros provedores, campos obrigatórios, formatos inválidos,
limites de texto, opcionais ausentes, exclusão de legado e bloqueio de outras coleções.
O emulador carregou e avaliou o arquivo `firestore.rules` da raiz sem erro de compilação.
Repita essa validação após alterar as regras e antes de publicar.

No GitHub, o workflow `.github/workflows/ci.yml` roda a sintaxe, os testes offline e os testes
de regras no emulador em cada pull request e em cada push no `main`.

Publicação, quando autorizada:

```bash
firebase deploy --only firestore:rules,hosting --project rede-de-atendimento-saude
```

Depois, faça uma importação controlada e confira as métricas de leituras/escritas
no console. As alterações locais não modificam regras ou arquivos já publicados.

## Limites e evolução

Cada nova importação ainda lê toda a coleção uma vez. Cada visitante público
também a carrega uma vez por abertura/atualização. A paginação limita a exibição,
não a consulta. Para bases muito grandes, a evolução exige busca/paginação no
servidor ou um catálogo estático versionado, preservando o comportamento de busca.

A checagem de duplicatas usa uma fotografia da base; não garante unicidade entre
dois administradores simultâneos. Também preserva a opção de inserir duplicatas
intencionalmente. Unicidade obrigatória ou consultas por chave requerem uma decisão
sobre esse comportamento, autorização e migração dos documentos legados. Não há
migração remota nem alteração dos IDs antigos nesta implementação.

## Autor e licença

RobsViana93. Projeto interno da corretora — uso restrito.
