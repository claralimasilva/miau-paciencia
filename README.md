# Miau Paciência
Paciência Klondike de uma carta, em português. Desenvolvido para Android, sem anúncios, login, permissões de rede ou dependências durante o jogo.
- **Clássico XP**: mesa verde, naipes grandes e verso azul. Visual original inspirado na Paciência clássica.
- **Padrão Miau**: mesa lilás e figuras felinas.
- O app abre em Novo jogo ou Continuar jogo. Arraste a carta ou sequência até o destino. Pausa, desfazer, refazer e dicas ficam no rodapé.
- Em Ajustes → Controles e acessibilidade, escolha slide (arrastar), toque único ou ambos. O toque prefere fundações, depois colunas com cartas e por fim um espaço vazio legal. Esta é uma ajuda de acesso, não uma estratégia. Com slide ativado, arraste a última carta de uma fundação para uma coluna permitida: isso custa 5 pontos, sem usar Desfazer. O toque não retira cartas da fundação.
- As cartas, o relógio, o tema e até 120 jogadas ficam no próprio aparelho. Ao sair, o tempo para; toque em Continuar ao voltar.
- A linha permanente usa o pacote **app.clarals.miaupaciencia**. Veja o [guia de assinatura Android](docs/android-signing.md) antes de gerar um APK para distribuição.
 
## Código
`src/assets/index.html` contém regras e apresentação offline. `src/java/MainActivity.java` é a tela Android nativa que carrega a página local sem fazer requisições de rede. Android mínimo 8.0. Este protótipo não integra o Miau SDK.

O arraste usa os quadros de animação do navegador. No Android, preferimos o modo de 120 Hz quando oferecido na resolução atual e fora da economia de bateria. A taxa efetiva depende do aparelho, do sistema e do WebView.

## Testar localmente

Abra `src/assets/index.html` em um navegador recente para jogar. Para rodar os testes do Klondike, use Node.js 20 ou superior:

```sh
node --test tests/klondike.test.cjs
```

O baralho ilustrado contém 52 cartas e verso e pode ser usado em qualquer tema. Por padrão, Clássico XP usa o baralho tradicional e Padrão Miau usa o ilustrado.

Veja os APKs de teste em [Releases](https://github.com/claralimasilva/miau-paciencia/releases). A prévia instala separadamente dos protótipos enviados antes e não importa as partidas deles.

### Pontos, final da partida e baralho retrô

- O troféu 🏆 no topo e no menu inicial abre o histórico local de vitórias. Ele mostra recorde, data, hora, duração, jogadas e pontuação, sem exigir cadastro.
- Com todas as cartas restantes expostas e um caminho válido até as quatro fundações, o jogo envia automaticamente as últimas cartas, uma a uma. Na vitória, elas saem das pilhas e quicam pela tela, como na celebração do Paciência clássico. É possível pular a animação; a preferência do sistema por movimento reduzido também é respeitada.
- Em **Ajustes → Baralho → Retrô em pixel art**, escolha o baralho opcional de [Kenney](https://opengameart.org/content/playing-cards-pack), com licença [CC0](docs/kenney-cards-license.txt). O baralho Miau Luar permanece disponível; o pacote não contém arte do Windows.
- Para usar um baralho pessoal, escolha **Ajustes → Frente das cartas → Importar baralho (PNG ou ZIP)**. O formato é uma folha de **923 × 384 px** (até 512 KB), com 13 colunas de Ás a Rei e quatro linhas na ordem paus, ouros, copas e espadas. O verso continua sendo o padrão do tema. O arquivo fica só no aparelho; use imagens que você tenha autorização para usar.
- Tema da mesa, frente e verso são independentes. Em **Verso das cartas**, escolha um estilo ou importe um PNG próprio ou um ZIP de versos numerados (`Card Back 1.png` até `Card Back 12.png`).
- O ZIP pode ter a folha `cards.png` ou 52 arquivos individuais, por exemplo `paus/as.png`, `copas/10.png` e `espadas/K.png`. Nomes em inglês, como `card_spades_A.png`, também são aceitos. Coloque `verso.png` ou `back.png` no ZIP para importar o verso junto; o limite do arquivo é de 4 MB.
- O importador ZIP usa [fflate 0.8.2](https://github.com/101arrowz/fflate/tree/v0.8.2), com [licença MIT](docs/fflate-license.txt). A importação funciona offline.
