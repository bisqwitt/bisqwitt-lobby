# Bisqwitt Hub

Die private Startseite für https://bisqwitt.dev/. Eigenständiger Node.js-Service ohne Abhängigkeit von Codex CLI, Docker-Volume oder Testwerk.

## Railway

Im Railway-Projekt **Lobby** einen eigenen Service **bisqwitt-hub** erstellen. Diesen Ordner (nicht codex-hub) deployen. Die Domain bisqwitt.dev muss diesem Service auf Port 8080 zugeordnet sein, nicht Codex Hub. Railway zeigt dafür die DNS-Einträge an.

Im Service bisqwitt-hub zwei private/sealed Variables setzen:

- BISQWITT_ACCESS_CODE: dein bisheriger persönlicher Zugangscode (20 bis 256 Zeichen).
- BISQWITT_SSO_SECRET: zufällige 64 Hex-Zeichen, unabhängig vom Zugangscode. Lokal z.B. mit Node erzeugen: `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Nicht in Git oder Chat kopieren.

Sobald die Lobby live ist, im bestehenden Service codex-hub das gleiche BISQWITT_SSO_SECRET und BISQWITT_SSO_ENABLED=1 konfigurieren und den aktualisierten Codex-Hub-Code deployen. Der Zugangscode bleibt in der Lobby; Codex Hub nutzt das SSO-Secret nur für die authentisierten Server-zu-Server-Anfragen über HTTPS. Die ältere direkte Anmeldung bleibt deaktiviert, sobald SSO aktiv ist. Daten und bestehendes Volume von Codex Hub unverändert lassen.

Sessions sind acht Stunden gültig und werden bei Neustart der Lobby ungültig. Beide Services verwenden separate Host-only HttpOnly Secure Cookies. Browser erhalten kein SSO-Secret. Einmalige Tickets sind 60 Sekunden gültig und an einen nur dem ursprünglichen Hub-Browser bekannten Verifier gebunden. Abmelden widerruft die zentrale Sitzung und alle dazugehörigen Dienst-Zugänge. Neue Dienste benötigen eine eigene serverseitige SSO-Integration.

## Tests

`npm test` prüft die Lobby unabhängig von Codex Hub. `node integration.mjs` prüft den gesamten Login zwischen beiden lokalen Projekten (benötigt den benachbarten Ordner codex-hub). Die Tests verwenden ausschliesslich Testpasswörter und keine Live-Dienste.

## SSH-Terminal (optional)

Die Lobby enthält ein xterm.js-Terminal mit einer nativen SSH-PTY-Verbindung über den Railway-Relay `ssh.railway.com`. Der WebSocket überträgt nur Terminaldaten; der SSH-Schlüssel bleibt im Lobby-Service. Der Benutzer muss für jede neue Verbindung den bestehenden Zugangscode bestätigen. Das Einmalticket ist 30 Sekunden gültig, an die zentrale Sitzung gebunden und kein Railway-Credential. Logout (auch aus Codex Hub), Ablauf der Login-Sitzung, 10 Minuten ohne Eingabe oder 30 Minuten Gesamtdauer beenden die Verbindung. Es gibt maximal eine offene Verbindung pro Anmeldung und zwei pro Lobby-Instanz. Für den Lobby-Service sollte weiterhin nur eine Replica verwendet werden (die Sitzungen liegen im Arbeitsspeicher).

### Einmalige Einrichtung

1. Einen **neuen, ausschliesslich dafür verwendeten** OpenSSH-Ed25519-Schlüssel ausserhalb des Repos erzeugen, beispielsweise in PowerShell:

   ```powershell
   $key = Join-Path $env:USERPROFILE '.ssh\bisqwitt-hub-railway'
   ssh-keygen -t ed25519 -f $key -C 'bisqwitt-hub-railway'
   railway ssh keys add --key "$key.pub" --name 'bisqwitt-hub-railway'
   ```

   Für den unbeaufsichtigten Lobby-Service muss dieser spezielle Schlüssel ohne Passphrase erzeugt werden. Vorhandene persönliche / GitHub-Schlüssel nicht wiederverwenden. Railway-SSH-Schlüssel gelten nicht ausschliesslich für einzelne Ziele; einen möglichst restriktiv berechtigten Railway-Account verwenden. Der Schlüssel kann bei kompromittiertem Lobby-Service entwendet werden (auch wenn er nie im Browser oder Git gespeichert wird). In Railway kann man ihn jederzeit widerrufen.
2. Nur im Railway-Service **bisqwitt-hub**, als sealed/private Variable `BISQWITT_SSH_PRIVATE_KEY_BASE64` setzen. Den Wert lokal direkt in die Zwischenablage kopieren, nicht in Chat oder Git:

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes($key)) | Set-Clipboard
   ```

   Base64 ist keine Verschlüsselung. Nach dem Einfügen die Zwischenablage leeren (`Set-Clipboard -Value ''`).
3. `BISQWITT_SSH_HOST_KEYS` enthält die ausdrücklich erlaubten Host-Key-Fingerprints von `ssh.railway.com` (`SHA256:...`, mehrere durch Leerzeichen oder Komma getrennt). Bekannte Schlüssel lassen sich lokal mit `ssh-keygen -F ssh.railway.com | ssh-keygen -lf -` anzeigen. Railway veröffentlicht keine verifizierbare Liste und rotiert seine Relay-Hostschlüssel. Unbekannte Schlüssel werden deshalb abgelehnt und der vorgelegte Fingerprint angezeigt. `ssh-keyscan` allein kann die Echtheit **nicht** bestätigen. Nur nach einer bewussten Vertrauensentscheidung erlauben; bei Schlüsselwechsel müssen die Pins angepasst werden. Wenn die Identität nicht hinreichend geprüft werden kann, SSH nicht aktivieren und stattdessen die Railway-Konsole verwenden.
4. `BISQWITT_SSH_SANDBOX_ID` auf `${{codex-hub.CODEX_RAILWAY_SANDBOX_ID}}` setzen (Railway-Variablenreferenz), sodass das Terminal exakt die Worker-Sandbox verwendet. Die Service-Ziele sind fest auf `bisqwitt.dev`, `codex-hub.bisqwitt.dev`, `buglab.bisqwitt.dev` `storage.bisqwitt.dev` und `git.bisqwitt.dev` gesetzt. Optional `BISQWITT_SSH_SANDBOX_PROJECT_TOKEN` als private Referenz auf `${{codex-hub.CODEX_RAILWAY_PROJECT_TOKEN}}` setzen: damit sendet das offizielle Railway-SDK nur während einer offenen Sandbox-Sitzung alle 60 Sekunden einen Keepalive. Ohne diesen Projekt-Token kann Railway die Sandbox früher schlafen legen. Es werden keine Sandboxes erstellt oder gelöscht.
5. `BISQWITT_SSH_ENABLED=1` setzen und deployen. Bei unvollständiger SSH-Konfiguration bleibt die Lobby funktionsfähig und SSH deaktiviert. `npm install` erzeugt bei normalem Netzwerkzugriff die Lockdatei; Docker installiert die Abhängigkeiten vor den Tests.

Erster Live-Test: bei allen sechs Zielen `hostname`, `pwd` und `whoami` ausführen, das Terminal trennen und erneut verbinden. Zusätzlich Logout mit geöffnetem Terminal testen. Die SSH-Verbindung selbst wird in den Unit-Tests simuliert.

## Monitoring

Der Monitoring-Service wird aus `bisqwitt/bisqwitt-monitoring` als eigener Railway-Service bereitgestellt. Dieses Repository enthält lediglich die Verknüpfung im Lobby-Header und die zentrale SSO-Autorisierung. Die Variable `BISQWITT_MONITOR_SECRET` verweist auf `${{monitoring.BISQWITT_MONITOR_SECRET}}`. Auf die separate Monitoring-Implementierung wird beim Lobby-Build nicht zugegriffen.

## Analytics

`https://bisqwitt.dev/analytics` zeigt die authentifizierten Aufrufe aller eingebundenen Web-Services. Der bestehende `BISQWITT_ACCESS_CODE` erhält automatisch die stabile ID und den Typ `bisqwitt` (Owner). Nur dieser Code darf Analytics und SSH sehen. Zusätzliche Codes können als private Railway-Variable `BISQWITT_ACCESS_CODES_JSON` konfiguriert werden. Beispielstruktur (Platzhalter durch eigenständige, starke Codes ersetzen):

```json
[{"id":"guest-1","type":"guest","code":"REPLACE_WITH_A_STRONG_CODE","services":["storage"]}]
```

Die explizite Dienstliste verhindert unbeabsichtigten Zugriff auf Codex, Monitoring und andere sensible Dienste. Innerhalb eines freigegebenen Dienstes gelten weiterhin dessen normale Berechtigungen; es handelt sich nicht um getrennte Datenkonten. IDs sind dauerhaft und dürfen nicht wiederverwendet werden.

Analytics erfasst nur angemeldete Seitenaufrufe; API-, Health- und Asset-Aufrufe werden nicht gezählt. Geräteklasse, Betriebssystem und Browser sind aus dem User-Agent geschätzt. Land, Region und Stadt werden – sofern vom Proxy bereitgestellt – aus `CF-IPCountry`, `CF-Region` und `CF-IPCity` geschätzt. Ohne diese Header bleibt der Standort unbekannt. Keine IP-Adressen, Zugangscodes, Session-Cookies, URL-Querys oder Roh-User-Agents werden gespeichert. Die Daten sind maximal 90 Tage und auf 50'000 Aufrufe begrenzt.

### Deployment / weitere Services

- Lobby: Railway-Volume hinzufügen, z. B. Mount `/data`, und `ANALYTICS_DATA_DIR=/data/analytics` setzen (Schreibrechte für den Node-Prozess erforderlich). Ohne Volume bleibt Analytics flüchtig. Eine Replica verwenden.
- Im Lobby-Service `BISQWITT_STORAGE_SSO_SECRET` auf das bereits im Storage-Service verwendete gleichnamige Secret verweisen lassen.
- Buglab: in beiden Services ein neues, identisches, zufälliges `BISQWITT_BUGLAB_SSO_SECRET` (64 Hex-Zeichen) setzen und zuerst Lobby, dann Buglab deployen. Webanmeldung wird auf SSO umgestellt; Git-Zugang über `BUGLAB_GIT_TOKEN` bleibt unverändert. Ohne das Secret bleibt die alte Webanmeldung aktiv und Buglab liefert keine Analytics-Daten.
- Lobby zuerst deployen, danach aktualisierte Codex Hub-, Storage-, Monitoring- und Buglab-Services. Die neue optionale `visit`-Eigenschaft in `/sso/session` ist abwärtskompatibel.
- Weitere Services können mit `BISQWITT_SSO_CLIENTS_JSON` registriert werden: beispielsweise `[{"id":"example","origin":"https://example.bisqwitt.dev","secret":"<64 hex chars>","pages":["/","/dashboard"]}]`. Sie benötigen dieselbe serverseitige SSO-Integration und übermitteln `visit` ausschliesslich für echte Seitenaufrufe. Diese Liste ist kein automatischer Domain-Crawler.
- Hinweis: Cloudflare muss die gewünschten Geo-Header an die Apps weitergeben. Geografische Angaben sind grobe, unverifizierte Schätzungen (VPNs, Proxys und manipulierte Header können sie verfälschen). Besucher im Login werden über die Analytics-Erfassung informiert.

## Sync-API

Die Owner-Übersicht unter `/sync` ruft die Aktivitätsmetadaten serverseitig über den bestehenden Storage-SSO-Schlüssel ab. Der native Sync-Schlüssel und Rezeptinhalte gelangen nicht in die Übersicht. Storage zuerst aktualisieren; die Daten werden erst ab Einführung der Aufzeichnung erfasst.
