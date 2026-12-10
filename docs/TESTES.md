# Verificação de Vértice Atlântico

## Simulação

**9 testes aprovados** com Node.js 24. Os casos cobrem projeção na pista na linha de largada, bloqueio pela contagem regressiva, ré, nitro, drift, colisão com barreira, recuperação, diferenças entre carros, corrida curta, Grande Prêmio e ritmo dos adversários. A automação percorreu as três voltas do Grande Prêmio e verificou a ordenação dos seis pilotos.

## Navegador

O Chromium 156 abriu o menu e a garagem, trocou de carro, salvou preferências, correu com teclado, ativou o nitro, alternou a câmera, pausou, engatou a ré, fez reposicionamento e reiniciou a corrida. Um controle padrão simulado dirigiu uma volta completa do Contra o Relógio em **32,167 s**, com **33,050 s** incluindo o trecho antes da linha. A tela de resultados registrou o tempo e o menu exibiu o recorde.

Um teste separado serviu o build de produção sob o caminho **/codex-vero/**. A arte do menu foi decodificada, a corrida respondeu ao teclado e a saída do motor teve sinal RMS de **0,1159**. O teste observou **zero erros críticos** e **zero respostas HTTP com erro**.

Os mesmos controles funcionaram no pacote HTML independente com a rede desligada. O teste carregou o HTML em memória, sem requisições HTTP externas, e mediu RMS de **0,1176**. O Chromium gerenciado bloqueou a navegação direta por arquivo local.

No viewport de **390 × 844**, o menu coube na largura e o pedal de toque acelerou o carro no Chromium emulado.

![Tela de resultados após completar a volta](resultados.webp)

## Desempenho observado

| Navegador e ambiente | Área visível | Qualidade | Amostras | FPS médio | Quadro p95 |
|---|---:|---|---:|---:|---:|
| Chromium 156, software SwiftShader, sem GPU dedicada no ambiente | 960 × 540 | Econômica, resolução dinâmica | 224 | 9,73 | 133,2 ms |

A medição usou os intervalos de animation frame durante 23 segundos da volta cronometrada. O ambiente atingiu 508 × 286 de resolução interna no modo Econômica. A meta de 60 FPS requer validação em hardware acelerado. O controle físico não foi testado, apenas a entrada padrão simulada.

## Reprodução

- **npm test** executa os testes de simulação.
- **npm run dev -- --port 3000** e **npm run test:browser** verificam os fluxos de navegador em desenvolvimento.
- **npm run test:release -- URL** verifica um build servido, inclusive o endereço público quando ativado. Forneça uma URL de arquivo para testar o HTML independente em memória com a rede desligada.
