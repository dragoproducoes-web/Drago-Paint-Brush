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

O workflow `.github/workflows/pages.yml` prepara apenas os arquivos do aplicativo e publica via GitHub Pages quando houver push em `main`. Para ativar, em **Settings → Pages**, selecione **GitHub Actions** como fonte de publicação. Como o repositório está privado, a disponibilidade do Pages depende do plano e das configurações da conta; este projeto não altera a visibilidade do repositório.

**Nota sobre a borracha:** esta versão trabalha sobre papel branco opaco; a borracha restaura branco sólido e ignora o controle de opacidade. Apagar para transparência ou recuperar pixels de uma imagem importada depende de camadas e fica para uma etapa futura.\n\n## Ainda não incluído

Camadas, máscaras, modos de mesclagem, ferramentas vetoriais, filtros, gerenciamento ICC, PSD/ORA, animação, pixel art e simulação física de pigmentos são etapas futuras. Não aparecem como recursos ativos nesta versão.
