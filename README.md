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
