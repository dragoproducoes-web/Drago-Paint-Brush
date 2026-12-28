# Drago Paint Studio

Ateliê digital pessoal de desenho e pintura, construído com HTML, CSS e JavaScript modular. O primeiro marco prioriza uma tela de pintura real e leve, sem dependências de runtime ou serviços externos.

## O que já funciona

- Tela de 1400 × 900 px, com importação de imagens e limites seguros para documentos muito grandes.
- Pincel, lápis, marcador, carvão, borracha de papel branco com opacidade integral e ferramenta de linha reta (L).
- Tamanho, opacidade, estabilização e cor configuráveis.
- Pressão da caneta quando o PointerEvent do dispositivo fornece esse dado; mouse e toque usam pressão constante.
- Conta-gotas, paleta rápida com amostra da cor ativa, zoom, ajuste automático, barras de rolagem visíveis e navegação com Espaço + arrastar.
- Histórico de desfazer/refazer limitado para controlar o uso de memória.
- Exportação PNG e recuperação automática local via IndexedDB.
- PWA com cache offline após o primeiro carregamento.

## Executar localmente

É um site estático. Na pasta do projeto, execute:

```bash
python -m http.server 8000
```

Abra `http://localhost:8000`. Servir por HTTP é necessário para módulos JavaScript e para o Service Worker; abrir o HTML diretamente por `file://` não é o caminho recomendado.

## Testes

Requer Node.js 20 ou superior. Não há instalação de dependências:

```bash
npm test
```

## Atalhos

| Atalho | Ação |
|---|---|
| B | Pincel |
| P | Lápis |
| M | Marcador |
| L | Linha reta |
| C | Carvão |
| E | Borracha |
| I | Conta-gotas |
| Espaço + arrastar | Mover a visualização |
| Ctrl/Cmd + Z | Desfazer |
| Ctrl/Cmd + Shift + Z ou Ctrl/Cmd + Y | Refazer |
| Ctrl/Cmd + S | Salvar recuperação local agora |
| + / - | Aumentar / diminuir zoom |
| Clique no percentual de zoom | Ajustar tela à área |

## Publicação

O workflow `.github/workflows/pages.yml` publica o aplicativo via GitHub Pages quando há push em `main`. Esta branch de desenvolvimento não altera o site publicado; a versão online só muda depois que as alterações forem integradas à `main`.

**Nota sobre a borracha:** esta versão trabalha sobre papel branco opaco; a borracha restaura branco sólido e ignora o controle de opacidade. Apagar para transparência ou recuperar pixels de uma imagem importada depende de camadas e fica para uma etapa futura.

## Ainda não incluído

Camadas, máscaras, modos de mesclagem, ferramentas vetoriais, filtros, gerenciamento ICC, PSD/ORA, animação, pixel art e simulação física de pigmentos são etapas futuras. Não aparecem como recursos ativos nesta versão.


## Estado da implementação em relação ao projeto Ateliê Digital

A aplicação continua sendo desenvolvida a partir do escopo integral definido no projeto mestre. Os recursos abaixo são os que estão efetivamente implementados nesta versão; itens planejados não devem ser interpretados como ferramentas já disponíveis.

### Implementado nesta linha de desenvolvimento
- Motor de pintura Canvas 2D com pincel, lápis, marcador, carvão, borracha e linha.
- Controles de tamanho, opacidade, cor, estabilização e suporte à pressão quando o dispositivo fornece esse dado.
- Navegação por zoom e rolagem vertical/horizontal.
- Documentos com camadas raster independentes e fundo protegido.
- Ferramenta Texto como objeto editável, com edição multilinha, fontes locais, tamanho, peso, itálico, preenchimento, alinhamento, entrelinha, espaçamento, movimentação, redimensionamento e rotação.
- Painel de camadas com criação, seleção, duplicação, renomeação, visibilidade, bloqueio, opacidade, reordenação e exclusão.
- Histórico cronológico compartilhado, com orçamento de memória.
- Salvamento automático local por camada, migração do autosave PNG antigo e exportação PNG em resolução do documento.
- PWA com app shell offline e persistência local via IndexedDB.

### Ainda não implementado
Grupos de camadas, máscaras, modos de mesclagem, seleção e transformação de conteúdo raster, vetores editáveis, ferramentas geométricas avançadas, gradientes, paletas avançadas, curvas de pressão, inclinação e rotação da caneta, biblioteca extensa de pincéis texturizados, simetria, perspectiva, réguas e guias, filtros não destrutivos, referências, animação 2D, pixel art, spritesheets, formato nativo exportável, OpenRaster, PSD, plugins e simulação física de pigmentos.

### Sequência de evolução
1. Completar os recursos de edição e composição da fase de camadas: grupos, máscaras, mesclagem, seleções, transformações e filtros.
2. Expandir as ferramentas profissionais: vetores, formas, simetria, perspectiva, guias, réguas e referências.
3. Construir os módulos especializados de pixel art, animação e sprites.
4. Consolidar otimização, compatibilidade, testes de desempenho, recuperação e instalação offline.

A ferramenta Texto foi antecipada a pedido do usuário e implementada como objeto de camada, para que a arquitetura não precise ser refeita quando os vetores e os demais recursos profissionais forem adicionados. O objetivo continua sendo um instrumento de desenho real: nenhum recurso deve ser marcado como concluído apenas por existir um botão ou painel.
