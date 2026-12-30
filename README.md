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

## iOS Builds

Die Lobby betreibt /builds, die Warteschlange, den Worker-Zugang, die Git-Webhooks und die IPA-Verteilung. Nur der Owner verwaltet Builds. Der Mac verbindet sich direkt mit der Lobby.

### Railway und Umzug

1. Vor dem Wechsel laufende Builds abschliessen, den Mac-Worker pausieren und während des Umzugs keine Pushes auslösen. Beide Volumes sichern.
2. Lobby mit persistentem Volume /data betreiben. Die SQLite-Datei liegt unter /data/builds/builds.sqlite. Ohne Volume bleibt die Build-API auf Railway deaktiviert.
3. BUILDS_GITEA_TOKEN mit Zugriff auf die gewünschten Repositories und deren Webhooks sowie MAC_DEPLOY_STORAGE_TOKEN wie im Storage setzen. Für neue Projekte und Statusabfragen aus Codex Hub dasselbe separate BUILDS_API_TOKEN in Lobby und Codex Hub setzen (32 zufällige Bytes als 64 kleine Hex-Zeichen).
4. Für bestehende Daten temporär ein anderes zufälliges BUILDS_MIGRATION_TOKEN im gleichen Format in Lobby und Codex Hub setzen. Zuerst Lobby, dann Codex Hub deployen. Noch keinen Worker koppeln. Im Codex-Hub-Container einmal node /app/migrate-builds.mjs ausführen. Nur die drei Build-Tabellen werden übertragen. Das Ziel muss leer sein. Die Quelle bleibt unverändert.
5. In /builds den Verlauf prüfen und unter Push-Builds verwalten auf Git-Webhooks aktualisieren klicken. Beide Migrationstoken entfernen. Der Codex Hub benötigt den Storage-Token nicht mehr.
6. Worker-Datei von https://bisqwitt.dev/mac-worker.mjs aktualisieren und mit der bisherigen Konfiguration neu starten. Alte Worker werden vorübergehend über den Codex Hub weitergeleitet. Bei einer Erstinstallation ohne Umzug stattdessen einen neuen Token erzeugen.
7. Einen Test-Push durchführen und prüfen, dass nur ein Auftrag für die Commit-ID erscheint. Für einen Rollback vor weiteren Builds den alten Hub wiederherstellen, die Webhooks auf dessen alte Adresse zurückstellen und den alten Worker starten.

## Mac Build Worker (private iOS builds)

1. On the Mac, install Node.js 22 or newer and Xcode; confirm
   `node --version` and `xcodebuild -version`. Open Xcode once and complete its
   initial setup. Keep the Mac awake and connected to the internet.
2. In the lobby, open **iOS Builds**, create a worker token, and copy it privately.
   On the Mac, open Terminal and run:

   ```sh
   umask 077
   mkdir -p ~/.bisqwitt-mac-worker
   cd ~/.bisqwitt-mac-worker
   curl --fail --silent --show-error https://bisqwitt.dev/mac-worker.mjs -o mac-worker.mjs
   read -rs 'WORKER_TOKEN?Worker token: '; echo
   printf '%s\n' "$WORKER_TOKEN" > token
   unset WORKER_TOKEN
   ```

   The read command assumes macOS's default zsh. Never paste the token into a
   chat, command argument, or Git repository.

3. Create a test config first:

   ```sh
   cat > config.json <<'JSON'
   {"projects":[{"id":"test","name":"Mac connection test","directory":"/tmp","commands":[["/usr/bin/sw_vers"]]}]}
   JSON
   node mac-worker.mjs
   ```

   In the Hub, check that the worker is online and start the connection test.
   Leave the process running for now. Stop it with Ctrl+C before editing the config.
4. Configure a real project using its local absolute Git clone directory and
   locally approved executables in the commands array. For example, use
   `["/usr/bin/git","pull","--ff-only"]` followed by an absolute path to a
   locally reviewed build/distribution script. The Hub never sends shell commands,
   paths or arguments to the Mac. Do not use sudo or grant full disk access.
5. For native iOS, register your iPhone UDID in the Apple Developer portal,
   configure the correct signing team and bundle ID in Xcode, and manually
   verify an archive/export as an Ad Hoc / Release Testing signed IPA once.
   Save Xcode's generated ExportOptions.plist and use it in the local script
   (`xcodebuild archive`, then `xcodebuild -exportArchive`). Configure a private
   distribution route, e.g. Firebase App Distribution using a dedicated
   service account credential stored outside the project.
   Verify installation on your phone before automating it.

The first version supports explicit manual build requests. Automatic Git-push
triggers, automatic startup and live terminal/development on the Mac are not
included yet. Build output stays on the Mac; the Hub shows status and step number.
The worker stops accepting new requests when disconnected; an already started
local process may continue. If a connection is lost, inspect the Mac before
starting another build. Token rotation revokes the preceding worker token.

### OTA distribution via Bisqwitt Storage

Set the same separate random 64-hex MAC_DEPLOY_STORAGE_TOKEN on the
Lobby and Storage Railway services. Do not use or expose the Mac worker
token here. Deploy Storage first, then Lobby. Update mac-worker.mjs on
the Mac from the existing download URL without replacing the token file.

Add an optional "ipa" property to a locally configured project in config.json,
pointing at the signed IPA after the configured commands finish. The worker
extracts app name, bundle ID and build number, requests a private upload
signature, sends the IPA directly to the bucket and confirms its size.
Successful jobs have an Install on iPhone button. It creates a signed
10-minute web install link; its manifest provides a short-lived S3 download
URL. iOS still prompts the user to confirm installation. A registered,
correctly provisioned iPhone is required.

For a first test, use a known exported IPA and a harmless command such as
/usr/bin/sw_vers, then replace the command list with archive/export commands
using the project's scheme and the known working ExportOptions.plist.
A build job without an "ipa" property still works as before.
No automatic build-artifact retention is configured yet.

## Git und automatische iOS-Builds

- In Gitea unter Settings / Applications einen Token des Benutzers `bisqwitt` mit `write:repository` und `read:user` erstellen. Private Repositories muessen erlaubt sein.
- Auf dem Mac das private Repository einmalig klonen/verbinden, einen Git-Token mit Leseberechtigung im macOS-Schluesselbund speichern und eine saubere Checkout des richtigen Branches sicherstellen. Xcode-Signierung und IPA-Build-Skript einmalig konfigurieren.
- Die aktuelle mac-worker.mjs vom Hub herunterladen. Im vorhandenen Projekt-Eintrag in config.json das Feld `"git": {"repo":"bisqwitt/mise","branch":"main","remote":"bisqwitt"}` ergaenzen (Remote-Name ggf. anpassen). Worker neu starten. Der Remote muss HTTPS auf git.bisqwitt.dev nutzen.
- In der Lobby unter **iOS Builds** das importierte Git-Projekt und sein konfiguriertes Mac-Projekt auswaehlen und **Push-Build aktivieren**. Das registriert einen signierten Gitea-Push-Webhook.
- Ein Push auf den verbundenen Branch erzeugt einen dauerhaften Build-Auftrag. Der Worker prueft die Commit-ID und aktualisiert den sauberen Checkout nur per Fast-Forward. Anschliessend fuehrt er das lokal autorisierte Build-Skript aus, laedt eine frische IPA hoch und zeigt den Installationsbutton an. Ein spaeterer Push kann einen frueheren Auftrag ueberholen; in diesem Fall wird der alte Commit nicht gebaut. Installation auf dem iPhone erfolgt per Antippen, nicht still im Hintergrund.

### iOS-Projekte automatisch in iOS Builds einrichten

- Einmalig den aktuellen Mac-Worker herunterladen und den launchd-Dienst neu starten. Vorhandene manuelle config.json-Projekte bleiben erhalten.
- Ein Repository in Git erstellen. Im Bereich **iOS Builds > iOS-Projekt einrichten** das Repository auswählen und der Ausführung des vertrauenswürdigen Projektcodes zustimmen.
- Der Mac klont das Repository in einen separaten Checkout unter `~/.bisqwitt-mac-worker/managed`. Git-Zugriff verwendet den bestehenden macOS-Schlüsselbund für den Benutzer `bisqwitt` und HTTPS. Falls noch kein Git-Token gespeichert ist, muss dieser einmalig im Schlüsselbund hinterlegt werden. Der Hub überträgt seinen Gitea-Token nicht an den Mac.
- Der Worker erkennt Xcode-Workspace/Projekt und iOS-App-Scheme; bei Mehrdeutigkeit kann ein relativer .xcodeproj/.xcworkspace-Pfad und Scheme im Formular vorgegeben werden. Nur iOS-App-Schemes werden registriert, keine beliebigen Befehle. Nach erfolgreicher Einrichtung aktiviert der Hub den Push-Webhook und stellt den ersten Build in die Warteschlange.
- Verwaltete Projekte verwenden den festen Xcode-Archive- und Release-Testing-Exportprozess mit automatischer Signierung. Apple-Developer-Team, Zertifikate, Geräte und gegebenenfalls Berechtigungen müssen im Xcode-Projekt bzw. auf dem Mac vorhanden sein. Andere Build-Frameworks und manuelle Signing-Profile werden in diesem Modus nicht automatisch eingerichtet; dafür bleiben die bisherigen lokalen Worker-Einträge verfügbar.
- Fehlgeschlagene Einrichtungen lassen sich mit korrigiertem Scheme/Projektpfad erneut einreichen. Bestehende manuell konfigurierte App-Repositories können wie bisher verknüpft werden, statt einen zweiten Checkout zu erzeugen.
