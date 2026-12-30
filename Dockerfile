FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends gosu && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev --ignore-scripts; else npm install --omit=dev --ignore-scripts; fi
RUN node --input-type=module -e "import {existsSync} from 'node:fs'; import {WebSocketServer} from 'ws'; import ssh from 'ssh2'; import {Sandbox} from 'railway'; if(!WebSocketServer||!ssh.Client||!Sandbox||!['node_modules/@xterm/xterm/lib/xterm.js','node_modules/@xterm/xterm/css/xterm.css','node_modules/@xterm/addon-fit/lib/addon-fit.js'].every(existsSync)) process.exit(1)"
COPY server.mjs analytics.mjs analytics.html analytics.css analytics.js terminal.mjs sync.html sync.js sync.css lobby.html lobby.css lobby.js terminal.js dreamland.html dreamland.css dreamland.js dreamland-world.png dreamland-night.png ./
COPY build-service.mjs mac-builds.mjs mac-deploy.mjs mac-worker.mjs mac-builds.html mac-builds.js builds.css validation.mjs github-shared.mjs gitea-api.mjs ./
COPY checks ./checks
COPY start.sh ./start.sh
RUN npm test
ENV PORT=8080
EXPOSE 8080
ENTRYPOINT ["sh", "/app/start.sh"]
