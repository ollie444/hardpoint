# Running HARDPOINT as a Discord Activity

Inside Discord the game loads in an iframe from `https://<app-id>.discordsays.com`, and every request goes through
Discord's proxy. The server answers every route both with and without the `/.proxy` prefix, so one URL mapping is
enough.

## 1. Host the server

The Activity needs a public HTTPS host running `npm start` (or the Docker image).

- **Production:** deploy to Fly.io (`fly launch --copy-config`, then `fly deploy`) or any Node host.
- **Development:** run `npm run build && npm start`, then expose port 8787 with a tunnel, for example
  `cloudflared tunnel --url http://localhost:8787`. Note the `*.trycloudflare.com` host it prints.

## 2. Create the Discord application

1. Open the Discord Developer Portal, select **New Application** and name it HARDPOINT.
2. **OAuth2:** copy the **Client ID** and **Client Secret**. Add a redirect URL (any valid URL such as
   `https://127.0.0.1` works; Activities don't use it, but authorisation needs one).
3. **Activities → URL Mappings:** add a root mapping: prefix `/`, target `your-host.example.com` (no `https://`).
4. **Activities → Settings:** enable Activities. Under supported platforms tick Web, iOS and Android.
5. **Installation:** enable the Guild Install and User Install contexts you want.

## 3. Configure the server

Set these environment variables on the host. Never commit them.

| Variable | Value |
| --- | --- |
| `DISCORD_CLIENT_ID` | the application's Client ID |
| `DISCORD_CLIENT_SECRET` | the application's Client Secret (server-side only) |
| `PORT` | optional, default 8787 |

On Fly.io: `fly secrets set DISCORD_CLIENT_ID=... DISCORD_CLIENT_SECRET=...`.

The server log line says `discord: on` once both are set.

## 4. Launch it

Join a voice channel, open the Activities launcher (the rocket icon) and pick HARDPOINT. While the app is
unverified, only members of the app's team and servers you add it to can see it.

Everyone who opens the Activity in the same channel joins the same lobby, because the room is Discord's
`instanceId`. The first pilot in is the host: they add AI pilots, set the timer and start the match. People
who join mid-match spectate and get a seat at the rematch.

## Troubleshooting

- **"The server has no DISCORD_CLIENT_ID set":** the environment variable is missing on the host.
- **Stuck on "Signing in with Discord":** check the URL mapping target, and that the server is reachable at
  `https://your-host/healthz`.
- **Sign-in fails:** the Client Secret is wrong or was reset in the portal.
