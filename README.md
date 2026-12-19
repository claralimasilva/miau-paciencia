# Miau Paciência
Paciência Klondike de uma carta, em português. Desenvolvido para Android, sem anúncios, login, permissões de rede ou dependências durante o jogo.
- **Clássico XP**: mesa verde, naipes grandes e verso azul. Visual original inspirado na Paciência clássica.
- **Padrão Miau**: mesa lilás e figuras felinas.
- O app abre em Novo jogo ou Continuar jogo. Arraste a carta ou sequência até o destino. Pausa, desfazer, refazer e dicas ficam no rodapé.
- As cartas, o relógio, o tema e até 120 jogadas ficam no próprio aparelho. Ao sair, o tempo para; toque em Continuar ao voltar.
- Este código corresponde a uma edição de teste separada. Antes de lançar a edição oficial, configure uma chave permanente com backup e um identificador estável. Não inclua chaves em arquivos do projeto.
 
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
