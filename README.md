# BACKROOMS TERROR — wrapper Android

Este projeto é um app Android separado que abre a versão já publicada em `https://back-rooms-terror.onrender.com/`. Ele não contém nem altera os arquivos do site.

## Otimizações incluídas

- `WebViewCompat.startUpWebView` (AndroidX WebKit 1.18.0) inicia as tarefas elegíveis do WebView em uma thread de fundo; a Activity só cria o WebView depois do callback.
- `prerenderUrlAsync` tenta preparar a página inicial quando o System WebView instalado oferece suporte. Se não houver suporte, ou se o prerender for descartado por pressão de memória, o app continua com a navegação normal.
- Cache `LOAD_DEFAULT`: respeita os cabeçalhos de cache do servidor, reutiliza recursos válidos e não apaga o cache a cada abertura.
- WebView usa aceleração de hardware, armazenamento DOM para o jogo, HTTPS sem conteúdo misto inseguro e encerra a instância corretamente ao destruir a Activity.
- Tela de carregamento, recuperação de erro e botão para tentar novamente.

A inicialização assíncrona reduz o trabalho de arranque na UI thread. O desempenho durante a execução também depende do processador, memória, rede e conteúdo WebGL do próprio jogo.

O app requer Android 7.0 ou superior (API 24), requisito mínimo do AndroidX WebKit 1.18.0.

## Compilar

Com Android SDK instalado, execute na pasta deste projeto:

```bash
./gradlew assembleDebug
```

O APK de teste sai em `app/build/outputs/apk/debug/app-debug.apk`. A variante debug usa uma chave de teste do Gradle e pode ser instalada manualmente no Android com permissão para instalar apps externos.
