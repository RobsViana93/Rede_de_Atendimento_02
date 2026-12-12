# DESIGN.md — Rede de Atendimento

Guia visual da página pública (`index.html`, `privacidade.html`). Os valores vivem em `styles.css`
(variáveis em `:root`); este arquivo explica **como** usá-los. Ao mudar o visual, atualize os dois.

## Princípios

1. **Ferramenta de consulta, não página de apresentação.** A busca aparece já na primeira tela do celular.
2. **Confiança.** O aviso "confirme com a operadora" aparece no topo, perto da cobertura e no rodapé.
   As datas de atualização ficam perto dos resultados.
3. **Não depender só de cor.** Operadoras têm logo **e** nome; "cobre / não cobre" tem ícone **e** texto.
4. **Um único destaque por etapa.** O azul (`--cta`) é reservado para ações e para o que está selecionado.

## Cores

| Uso | Variável | Valor |
|---|---|---|
| Fundo da página | `--canvas` | #F1F5F9 |
| Superfícies (cartões, painéis) | `--surface` | #FFFFFF |
| Bordas / bordas em foco | `--border` / `--border-hover` | #E2E8F0 / #CBD5E1 |
| Texto principal | `--text-primary` | #0F172A |
| Texto secundário (contraste 4,7:1) | `--text-secondary`, `--text-muted` | #64748B |
| Ação e seleção | `--cta` / `--cta-hover` / `--cta-light` / `--cta-border` | #1D4ED8 / #1E40AF / #EFF6FF / #BFDBFE |
| Erro, remover | `--danger*` | #DC2626, #B91C1C, #FEF2F2, #FECACA |
| Sucesso, "atende o plano" | `--success*` | #16A34A, #F0FDF4, #BBF7D0 |
| Avisos (faixa do topo, cobertura) | fixas | fundo #FFFBEB, borda #FDE68A, texto #78350F, ícone #B45309 |

**Tipos de estabelecimento** (ícone + etiqueta): hospital `#EFF6FF/#1D4ED8` · laboratório `#F0FDF4/#15803D` ·
clínica `#FAF5FF/#7E22CE` · outro `--canvas/--text-secondary`.

**Operadoras:** use os logos de `img/operadoras/` (SVG com `viewBox`). Amil e Amil Selecionada usam o mesmo
logo; o nome escrito embaixo é o que diferencia. As cores antigas por operadora (`.operadora-badge`) ficam só no admin.

## Tipografia

- Fonte: **Inter** (400, 600, 700, 800), carregada do Google Fonts.
- Título da página: 1,9rem (1,45rem no celular), peso 800.
- Títulos de seção e nome no cartão: 1–1,05rem, peso 700.
- Corpo: 0,875–1rem. Metadados e rótulos: mínimo 0,72rem, sempre em `--text-secondary` ou mais escuro.

## Espaço, raios e sombras

- Raios: `--radius-sm` 6px (campos, botões retos) · `--radius-md` 10px (cartões pequenos) ·
  `--radius-lg` 16px (cartões de resultado, painéis) · `--radius-full` (etiquetas, chips).
- Sombras discretas: `--shadow-sm` em repouso, `--shadow-md` no hover. Nada de sombra forte.
- **Alvos de toque: 44px de altura** em botões, selects e ações dos cartões.

## Componentes

| Componente | Classe | Notas |
|---|---|---|
| Faixa de aviso | `.aviso-topo` | Abaixo da barra superior, sempre visível. |
| Marca | `.topbar-brand`, `.marca-icone`, `.marca-texto` | Escudo branco num quadrado azul + nome; no celular some "Planos de Saúde". |
| Acesso Restrito | `.topbar-link.topbar-acesso` | Canto superior direito; no celular só o cadeado (tem `aria-label`). |
| Faixa azul (topo) | `.hero-faixa` | Gradiente `--cta` → `--cta-hover`, título branco, indicadores em pílulas translúcidas. O total de estabelecimentos vem da base (`agruparEstabelecimentos`). |
| Painel sobreposto | `.hero-faixa + .container` | O painel de busca sobe 88px (56px no celular) sobre a faixa. |
| Abas em pílula | `.modo-abas`, `.modo-aba` | Seletor segmentado; no celular, nomes curtos (`.so-largo` / `.so-estreito`) e `aria-label` com o nome completo. |
| Busca | `.search-label`, `#searchInput`, `.limpar-texto` | Rótulo visível; o "×" só aparece com texto. |
| Limpar filtros | `.clear-btn` + `.clear-count` | Só aparece com filtro ativo; mostra a quantidade. |
| Cartão de operadora | `.op-cartao` | É um checkbox (teclado e leitor de tela). Desmarcado = logo cinza; marcado = borda azul + ✓. No celular vira faixa com rolagem lateral. |
| Plano | `#planoFilter`, `.plano-ajuda` | Só com uma operadora marcada. |
| Etiquetas de filtro | `.filtro-chip` | Cada uma remove o seu filtro. |
| Cartão de resultado | `.cartao-res` | Ícone do tipo → nome → razão social → tipo e cidade → "Atende o plano" → mini-logos → detalhes recolhidos → barra de ações (mapa, copiar, reportar). |
| Comparador | `.cmp-tabela` (≥ 701px e impressão) / `.cmp-cartoes` (≤ 700px) | Mesmo conteúdo, duas apresentações. |
| Rodapé | `.footer-colunas` | Sobre a base · Encontrou algo errado? · Privacidade. |

## Pontos de quebra

- **≤ 900px:** cartões de operadora em 3 colunas.
- **≤ 768px:** rodapé em uma coluna.
- **≤ 700px:** comparador em cartões.
- **≤ 600px:** topo compacto, operadoras em faixa rolável, resultados em uma coluna, "Limpar filtros" em largura total.

## Acessibilidade (checklist ao mudar algo)

- Contraste mínimo de 4,5:1 para texto (não use cinza mais claro que #64748B em fundo branco).
- Foco visível em tudo que é clicável (`:focus-visible` ou `:has(input:focus-visible)`).
- Quantidades e mensagens de erro vão para `#anuncioResultados` (`role="status"`), não para a seção inteira.
- Ícones decorativos com `aria-hidden="true"`; ações só com ícone precisam de `aria-label`.
