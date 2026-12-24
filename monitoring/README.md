# Sysdeck — Monitoring

Sysdeck runs as a separate Railway service `monitoring` in the existing `Lobby` production project. Its dashboard is at `https://monitoring.bisqwitt.dev/` and is accessible from the waveform icon next to Abmelden in Lobby. Both services use the central Lobby login, with an independent service secret and host-only session cookies. Logging out of Lobby invalidates the monitoring session too. The collector keeps checking the public `/healthz` endpoints of Lobby and Codex Hub every 60 seconds, regardless of whether the dashboard is open. It intentionally does not wake or keep the Codex sandbox awake.

## Railway setup (repository: bisqwitt/bisqwitt-lobby, branch main)

- Service: `monitoring` in `Lobby` / `production`.
- Root directory `/monitoring`; watch paths `/monitoring/**`; Dockerfile in the root directory; healthcheck `/healthz`; one replica; Serverless/sleep disabled. Set these directly in Railway service settings, rather than using the deprecated Config as Code mechanism.
- `PORT=8080` and `BISQWITT_MONITOR_SECRET` (64 random lowercase hexadecimal characters) only in the monitoring service. In the Lobby service, set `BISQWITT_MONITOR_SECRET` to `${{monitoring.BISQWITT_MONITOR_SECRET}}`. Never use the existing Codex SSO secret or the access code as this secret.
- Custom domain `monitoring.bisqwitt.dev` routes to port 8080. Use the CNAME and ownership TXT records Railway provides, without Cloudflare proxying during verification. Both services need valid TLS.
- Optional: create a Railway **workspace** token scoped to your workspace under Railway account settings → Tokens. Store it only in **monitoring** as `MONITOR_RAILWAY_WORKSPACE_TOKEN`. The built-in `RAILWAY_ENVIRONMENT_ID` selects the environment for CPU, RAM and latest deployment queries. Project tokens cannot query RailQL. Workspace tokens can have broader permissions than monitoring; never enter them in the browser or source code. The collector implements only read queries. Without a token only the HTTP checks are shown.

## Persistence and limitations

- By default the last 24 hours of probe results are kept in memory (up to 1440 samples per target); restarts discard those samples. Missing samples are not counted as downtime or success. The dashboard reports measured uptime, not guaranteed 24-hour uptime.
- To preserve this history, optionally mount a new volume on **monitoring** at `/data` and set `MONITOR_DATA_DIR=/data`. The Node process needs write access to that directory; verify the mount's ownership before enabling it. A storage error is reported on the dashboard without stopping the collector.
- CPU/RAM and deployment queries run every five minutes using the Railway public GraphQL API. HTTP checks measure the health endpoint, not all app functions. If Lobby is unavailable, authentication fails closed while the collector continues to collect. An outage affecting the whole Railway platform can affect both.
- No automatic restart, deployment, secret inspection, billing queries, notifications or sandbox wake-ups are performed in this first version.

## Local tests

From the repository root: `npm test` and `node --test monitoring/server.test.mjs`.
