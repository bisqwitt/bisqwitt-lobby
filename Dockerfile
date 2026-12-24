FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev --ignore-scripts; else npm install --omit=dev --ignore-scripts; fi
RUN node --input-type=module -e "import {existsSync} from 'node:fs'; import {WebSocketServer} from 'ws'; import ssh from 'ssh2'; import {Sandbox} from 'railway'; if(!WebSocketServer||!ssh.Client||!Sandbox||!['node_modules/@xterm/xterm/lib/xterm.js','node_modules/@xterm/xterm/css/xterm.css','node_modules/@xterm/addon-fit/lib/addon-fit.js'].every(existsSync)) process.exit(1)"
COPY server.mjs terminal.mjs lobby.html lobby.css lobby.js terminal.js dreamland.html dreamland.css dreamland.js dreamland-world.png dreamland-night.png ./
COPY checks ./checks
RUN npm test
ENV PORT=8080
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
