# BACKROOMS TERROR — servidor multiplayer

Servidor Node.js para salas cooperativas via WebSocket, com até quatro participantes. Ele transmite movimento, chat e eventos do jogo; o estado das salas fica em memória e é perdido ao reiniciar o processo.

## Instalação

Requisitos: Node.js 18 ou superior e npm. Na pasta deste servidor:

```sh
npm install
npm start
```

A porta padrão é `8080`; altere-a pela variável de ambiente `PORT`. O endpoint `GET /health` informa se o processo está ativo. O servidor também pode entregar os arquivos estáticos do jogo na mesma porta, buscando-os no diretório do `server.js` ou no caminho indicado por `STATIC_DIR`. Este ZIP separado contém só o servidor; para servir o jogo com ele, forneça os arquivos do pacote principal. O Dockerfile usa Node.js 20 e instala `ws` em produção.

## Publicação e conexão

Publique este diretório em uma hospedagem Node.js/Docker que aceite conexões WebSocket persistentes. O processo serve HTTP/WebSocket sem TLS próprio: configure HTTPS/WSS no provedor ou em um proxy reverso. Em uma página HTTPS, conecte usando `wss://seu-servidor.exemplo`, no campo **MULTIPLAYER** do jogo, ou informe `?server=wss%3A%2F%2Fseu-servidor.exemplo` na URL da página. O GitHub Pages não executa este servidor.

O servidor concede uma janela de reconexão de 30 segundos e usa um segredo de sessão para a retomada. As salas não têm contas de usuário ou senha e são mantidas apenas na memória: para uso público, acrescente autenticação, limites de conexão e monitoramento adequados ao seu ambiente antes de publicar amplamente.
