# Ateliê Digital — visão-mestra e trilha do produto

Este documento registra a relação entre as entregas incrementais do Drago Paint Studio e o prompt completo **PROJETO: ATELIÊ DIGITAL** fornecido pelo usuário em 28/12/2026. O prompt original continua sendo a referência funcional mais ampla; este mapa não o reduz nem declara concluídas fases que ainda estão pendentes.

## Diretriz principal

Construir primeiro um excelente instrumento de desenho e pintura digital para navegador; depois expandi-lo para um ambiente completo de criação. Cada ferramenta só pode ser chamada de implementada quando executa trabalho real, é testável e não é apenas uma opção visual.

## Restrições permanentes do produto

- Aplicação independente em HTML5, CSS moderno e JavaScript modular (ES Modules), com motor gráfico próprio.
- Canvas 2D como base; WebGL/WebGPU, Web Workers e OffscreenCanvas só quando houver benefício real e compatibilidade adequada.
- Sem cadastro, assinatura, servidor obrigatório ou conexão permanente; projetos e configurações locais.
- Suporte a mouse, toque e caneta digital por Pointer Events, incluindo pressão/inclinação/rotação quando o hardware e navegador fornecerem esses dados.
- IndexedDB para projetos e recuperação; Service Worker/PWA para uso offline depois do carregamento.
- Arquitetura separada por responsabilidade; evitar um único arquivo monolítico e dependências de execução desnecessárias.
- Preservar recursos funcionais e não substituir a aplicação principal durante o desenvolvimento de prévias isoladas.
- Não oferecer controles falsos, não misturar dados demonstrativos com documentos reais e não declarar suporte de formatos proprietários sem comprovação.

## Mapa do escopo original

| Área do prompt | Direção contínua |
|---|---|
| Missão e tecnologias | Instrumento artístico real, modular, offline-first, sem serviço obrigatório. |
| Motor de desenho | Documentos de alta resolução, zoom, rolagem, rotação, navegação, estabilização, precisão, grades, réguas, tiles e miniaturas. |
| Motor de pincéis | Tamanho, opacidade, fluxo, dureza, espaçamento, textura, granulação, dinâmica, mistura e presets artísticos reais. |
| Sensibilidade de caneta | Pressão, inclinação, rotação, velocidade, direção e curvas de resposta; alternativas para mouse/toque. |
| Ferramentas de pintura | Pincel, lápis, caneta, borracha, aerógrafo, conta-gotas, preenchimento, gradientes e ferramentas geométricas. |
| Camadas e composição | Camadas, grupos, máscaras, recorte, transparência, referência, fundo, mesclagem e composição real. |
| Seleção e transformação | Seleção geométrica/livre/por cor, recorte, transformação livre, perspectiva e alinhamento. |
| Cores | HSV/HSL/RGB/HEX/alpha, paletas, histórico, harmonia cromática e gradientes. |
| Precisão | Simetria, perspectiva, grades, réguas, guias, snap e medidas. |
| Texto e vetores | Texto editável, fontes, formas vetoriais, curvas Bézier, nós, alças e SVG. |
| Filtros e imagem | Filtros não destrutivos, ajustes tonais e de cor com prévia e reversão. |
| Fluxo criativo | Referências, composição, guias, comparação e modo de apresentação. |
| Animação 2D | Linha do tempo, frames, onion skin, reprodução e exportações próprias, como módulo separado. |
| Pixel art e sprites | Edição pixel-perfect, paletas limitadas, sprites e spritesheets. |
| Histórico e segurança | Undo/redo, histórico visual, autosave, versões, backup e recuperação sem memória ilimitada. |
| Arquivos | Importar/exportar imagens e preservar documentos nativos editáveis; investigar ORA/PSD sem prometer compatibilidade integral. |
| Interface | Ferramentas, painéis recolhíveis/móveis, atalhos, temas, responsividade e acessibilidade. |
| Desempenho | Renderização incremental, cache, tiles, controle de memória e fallback sem GPU avançada. |
| Offline/PWA | Instalação, cache, persistência local e atualização controlada. |
| Expansões | Pigmento físico, aquarela, partículas, procedural, plugins e IA somente com resultado real e consentimento explícito. |
| Desenvolvimento e testes | Inspeção prévia, preservação, arquitetura, critérios de aceitação, testes automatizados e testes manuais de interação. |

## Fases do prompt original

1. **Fundação funcional:** interface, tela, motor, navegação, ferramentas básicas, cor, histórico, salvamento, importação e PNG.
2. **Pintura avançada:** pincéis, estabilização, pressão, texturas, presets, paletas e gradientes.
3. **Camadas e edição:** camadas, grupos, máscaras, mesclagem, seleções, transformações e filtros.
4. **Ferramentas profissionais:** vetores, texto, simetria, perspectiva, guias, referências e formas.
5. **Módulos especializados:** pixel art, animação, spritesheets e recursos experimentais.
6. **Otimização e publicação:** PWA/offline, desempenho, persistência, compatibilidade, recuperação e publicação.

## Incremento autorizado em 28/12/2026

A entrega atual é um incremento integrado de **Fase 3 + antecipação da base da Fase 4**:

- Documento tipado com camadas raster e texto editável.
- Composição por camadas, histórico cronológico e persistência local versionada.
- Texto como objeto editável, não rasterizado, com controles tipográficos e transformações.
- Migração de autosaves PNG antigos e exportação PNG composta.
- Pontos de extensão explícitos para máscaras, modos de mesclagem e tipos futuros, sem expor esses recursos como se já funcionassem.

Esta entrega **não conclui** a Fase 3 nem a Fase 4. Grupos, máscaras, blend modes, seleção geral, filtros, ferramentas vetoriais completas, simetria, perspectiva, referência, animação, pixel art, exportações avançadas, ICC, formatos de projeto interoperáveis e simulação de pigmento permanecem em etapas próprias, conforme o prompt original.

## Incremento autorizado em 29/12/2026

Entrega de duas ferramentas geométricas raster:
- Retângulo e Elipse com desenho por arraste e prévia no canvas transparente.
- Shift restringe a proporção para quadrado/círculo.
- Herda cor, tamanho, opacidade e estilo da ferramenta de pintura ativa.
- Uma forma concluída corresponde a uma ação no histórico; cancelamento não grava pixels.
- Atalhos R e O; cache offline v11.

Esta entrega não cria objetos vetoriais editáveis nem formas preenchidas. Ferramentas de preenchimento, gradientes, seleção, Bézier e formas vetoriais continuam como etapas futuras.

## Regra de priorização

Manter a qualidade do desenho e a estabilidade do que já funciona como critério superior à quantidade de controles. Cada etapa deve produzir uma versão testável, conservar dados e preservar a navegação da tela.
