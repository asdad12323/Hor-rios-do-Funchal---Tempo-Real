# Funchal em Tempo Real — APK

A app é a mesma página web, embrulhada com Capacitor. O APK só tem o front-end (`www/`);
os dados vêm do teu servidor (o `_worker.js` no Cloudflare Pages, ou o `server.js`).

## Como gerar o APK
1. Cria um repositório no GitHub e envia **tudo** o que está nesta pasta (incluindo `.github/`).
2. No repositório: **Settings → Secrets and variables → Actions → Variables → New repository variable**
   - Nome: `API_BASE`
   - Valor: o endereço do teu site, sem barra no fim, ex.: `https://funchal.pages.dev`
3. Separador **Actions → Build APK → Run workflow** (também corre sozinho a cada push).
4. Quando acabar (~5 min), abre a execução e descarrega **Funchal-Tempo-Real-APK** em *Artifacts*.
   Descompacta o zip, passa o `.apk` para o telemóvel e instala (permite "fontes desconhecidas").

## Notas
- O APK é "debug" (assinado com chave de depuração): instala e funciona normalmente, mas não serve para a Play Store.
- Ícone: gerado de `assets/` (autocarro sobre fundo amarelo, também em versão adaptativa do Android).
- `backend/` tem o `server.js` e o `_worker.js` só para referência; não entram no APK.
- O servidor já responde com CORS aberto (`access-control-allow-origin: *`), por isso a app local consegue lá chegar.
