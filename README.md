# Horários do Funchal em Tempo Real — Projeto APK (GitHub Actions)

Este repositório está pronto para compilar automaticamente o **APK Android** diretamente no **GitHub**, sem precisares de instalar o Android Studio no teu computador.

## Estrutura do Projeto

- `www/` — Aplicação web adaptada (`index.html`, `style.css`, `app.js`, `api-client.js`, `icon.png`).
- `resources/icon.png` e `resources/splash.png` — Logótipo oficial configurado (1024x1024 px) e ecrã de arranque.
- `capacitor.config.json` e `package.json` — Configuração do Capacitor para empacotar a app em Android.
- `.github/workflows/build-apk.yml` — Automação do GitHub Actions que gera o ficheiro `.apk`.
- `backend/` — Ficheiros originais (`server.js` e `_worker.js`) caso queiras alojar o servidor proxy separadamente.

## Como gerar o APK no GitHub (Passo a Passo)

1. Cria um novo repositório no teu **GitHub** (público ou privado).
2. Envia todos estes ficheiros (incluindo a pasta oculta `.github/`) para o repositório.
3. No GitHub, abre o separador **Actions** no topo do repositório.
4. Clica no workflow **Build Android APK** (ele arranca automaticamente ao fazeres push, ou podes clicar em **Run workflow**).
5. Quando terminar (cerca de 2 a 3 minutos), desce até à secção **Artifacts** no fundo da página da execução e descarrega **`Horarios-do-Funchal-APK`**.
6. Extrai o `.zip` e instala o `app-debug.apk` no teu telemóvel Android.

## Nota sobre a API

Por defeito, o ficheiro `www/api-client.js` permite que a aplicação funcione **de forma autónoma** dentro do APK, comunicando diretamente com `horariosdofunchal.pt` sem necessitar de um servidor Node.js externo. Se preferires usar um servidor próprio (`backend/server.js` ou Cloudflare Worker), basta preencheres `window.API_BASE` em `www/index.html`.
