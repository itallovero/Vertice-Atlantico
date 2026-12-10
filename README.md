# Vértice Atlântico

**Falésias de um lado. Atlântico do outro.**

Vértice Atlântico é um arcade de corrida 3D na Costa Brava, um circuito fictício de 1,53 km que acompanha falésias, passa pelo Farol do Cobre e desce da Serra Negra até a enseada. Escolha entre três carros com acertos diferentes, use o freio de mão nas curvas e guarde nitro para a saída.

[**Jogar no GitHub Pages após a ativação**](https://itallovero.github.io/codex-vero/) · [Código-fonte](https://github.com/itallovero/codex-vero)

![Menu de Vértice Atlântico](docs/menu.webp)

## Modos

- **Grande Prêmio** · Três voltas contra cinco adversários. As dificuldades Turista, Esporte e Lenda alteram o ritmo da IA. Os adversários reduzem antes das curvas e desviam para ultrapassar.
- **Contra o Relógio** · Uma volta livre para bater o próprio tempo. Os recordes ficam no navegador, separados por carro.
- **Garagem** · VTR-08 Turbina (equilíbrio), SLT-42 Salitre (velocidade final) e FRL-16 Farol (arrancada e aderência).

A condução usa inércia lateral, freio e ré, transferência visual de peso, menor aderência no acostamento e resposta a contatos. Drift e voltas completas recuperam nitro. O jogo inclui minimapa, classificação ao vivo, três câmeras, pausa, reinício e ajuste de qualidade.

![Grid e HUD da Costa Brava](docs/corrida.webp)

## Controles

| Ação | Teclado | Controle padrão |
|---|---|---|
| Acelerar | W ou ↑ | RT |
| Frear / dar ré | S ou ↓ | LT |
| Esterçar | A e D ou ← e → | Analógico esquerdo |
| Freio de mão / drift | Espaço | X |
| Nitro | Shift | A |
| Trocar câmera | C | RB |
| Reposicionar | R | Y |
| Pausar | Esc ou P | Start |

O navegador libera o som após a primeira interação. Na partida, acelerar e frear afetam altura e intensidade do motor. A trilha, a largada, os contatos e as derrapagens são sintetizados com Web Audio.

## Desenvolvimento

Requer Node.js 24 e npm para mexer no código. Para jogar, basta um navegador moderno com WebGL 2.

    npm ci
    npm run dev
    npm test
    npm run build
    npm run preview

O comando **npm run build:offline** gera **dist/vertice-atlantico.html**. Abra o arquivo diretamente no navegador para jogar offline. Os recursos estão embutidos.

Para verificar o fluxo no Chromium, instale o navegador com **npx playwright install chromium** ou aponte **CHROMIUM_PATH** para um executável existente. Inicie o servidor com **npm run dev -- --port 3000** e execute **npm run test:browser**. Use **VERTICE_TEST_URL** se o servidor estiver em outra porta.

## GitHub Pages

O build de produção usa caminhos relativos e pode ser servido sob o caminho do repositório. Em **Settings → Pages → Build and deployment**, selecione **GitHub Actions**. O workflow [GitHub Pages](.github/workflows/pages.yml) testa, gera e publica a pasta de produção a cada push em **main** ou em uma execução manual.

## Verificação

Os testes de simulação, navegador, áudio e build estão descritos no [relatório de testes](docs/TESTES.md).

## Tecnologia e licenças

- Three.js · MIT. [Projeto](https://threejs.org/) · [Licença incluída](public/licenses/three-MIT.txt).
- Inter e Barlow Condensed · SIL Open Font License 1.1, distribuídas via Fontsource. [Inter](public/licenses/inter-OFL.txt) · [Barlow Condensed](public/licenses/barlow-condensed-OFL.txt).
- Vite · MIT. Playwright · Apache-2.0. Ferramentas de desenvolvimento e teste. [Vite](https://vite.dev/) · [Playwright](https://playwright.dev/).
- Veículos, geometria do circuito, texturas procedurais, trilha e efeitos sonoros foram criados para Vértice Atlântico. A arte de abertura foi gerada para o jogo com OpenAI ImageGen. As imagens de corrida são capturas do jogo.

JavaScript ES modules, renderização WebGL 2, CSS e Canvas 2D no HUD, física arcade em passos de 120 Hz e áudio sintetizado. A resolução se ajusta ao tempo de quadro dentro dos limites da qualidade escolhida. Todas as funcionalidades principais executam no navegador. O projeto teve custo financeiro efetivo de **R$ 0,00**.
