# Backrooms Terror — publicar no Render

Pacote pronto do jogo completo, com servidor Node e multiplayer, para o
plano **gratuito** do Render. Não precisa instalar nada além do que já vem
no Node: o `package.json` não tem dependências.

## 1. Colocar os arquivos no GitHub

1. Abra o repositório **Back-rooms-terror** no GitHub.
2. Toque em **Add file** → **Upload files**.
3. Selecione **todos os arquivos deste pacote** (são arquivos soltos, sem
   pasta: `server.js`, `package.json`, `index.html`, `jogo.js`, `jogo.css`,
   os modelos 3D `.glb`, os áudios, o logo quadrado e os ícones).
4. Toque em **Commit changes** e espere o envio terminar.

> Não coloque os arquivos dentro de uma pasta: eles ficam todos na raiz
> do repositório, do jeitinho que estão no pacote.

## 2. Criar o serviço no Render

No Render: **New +** → **Web Service** → **Build and deploy from a Git
repository** → escolha o repositório **Back-rooms-terror** e confira:

| Campo | Valor |
| --- | --- |
| Name | o nome que você quiser (ex.: `back-rooms-terror`) |
| Language | **Node** |
| Branch | **main** |
| Root Directory | deixe **vazio** |
| Build Command | `npm install` |
| Start Command | `npm start` |
| Compute / plano | **Free** ($0) |

Depois toque em **Deploy web service** e espere ficar **Live**. O Render
mostra o link do jogo (termina com `.onrender.com`): é esse link que você
abre no celular e passa para os amigos jogarem junto.

## 3. Instalar como aplicativo

Abrindo o link no Chrome do celular, o próprio navegador oferece
**Instalar aplicativo** (ou pelo menu ⋮ → **Instalar app**). Instalado, o
jogo abre em tela cheia, deitado, com o **logo quadrado** de ícone e a
**tela de carregamento com o logo** toda vez que abrir.

## O que funciona

- O jogo completo: 50 estágios, 5 chaves e 5 códigos por estágio, os dois
  monstros, personagem feminina/masculino, personalização, lanterna,
  microfone, câmera de fotografia, assovios e os gritos.
- Multiplayer pelo servidor: sala com código para 1 a 5 pessoas, sala
  inicial com os quadrados verdinhos, chat digitado, assovio para os
  amigos ouvirem onde você está e chat de voz (a voz vai direto de um
  celular para o outro; o servidor só faz a ligação).
- Placar e progresso (estágio desbloqueado) de cada pessoa.

## Plano gratuito: o que esperar

- Depois de um tempo sem ninguém jogando, o servidor gratuito **dorme**.
  A primeira abertura pode demorar até 1 minuto (a tela de carregamento
  com o logo fica mostrando enquanto ele acorda); depois abre rapidinho.
- Quando o servidor reinicia, as salas abertas somem e o placar/progresso
  zeram. É limitação do plano gratuito, não erro do jogo.
- Para atualizar o jogo depois: suba os arquivos novos no GitHub por cima
  dos antigos (mesmo **Add file → Upload files**) e o Render deploya
  sozinho.
