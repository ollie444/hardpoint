// Discord Activity bootstrap. Inside Discord the page is loaded in an iframe with a frame_id query parameter;
// we authorise through the Embedded App SDK, swap the code for a token on our server, and use the Activity's
// instanceId as the room, so everyone in the same voice channel lands in the same match.

export interface DiscordIdentity {
  playerId: string;
  name: string;
  avatar?: string;
  room: string;
  /** The Discord access token: the game server checks it before touching this player's career saves. */
  token: string;
}

export const inDiscord = (): boolean => new URLSearchParams(location.search).has("frame_id");

export async function discordLogin(): Promise<DiscordIdentity> {
  const cfg = (await (await fetch("/.proxy/api/config")).json()) as { discordClientId: string | null };
  if (!cfg.discordClientId) throw new Error("The server has no DISCORD_CLIENT_ID set.");
  const { DiscordSDK } = await import("@discord/embedded-app-sdk");
  const sdk = new DiscordSDK(cfg.discordClientId);
  await sdk.ready();
  const { code } = await sdk.commands.authorize({
    client_id: cfg.discordClientId,
    response_type: "code",
    state: "",
    prompt: "none",
    scope: ["identify"],
  });
  const tokenRes = await fetch("/.proxy/api/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code }),
  });
  const { access_token } = (await tokenRes.json()) as { access_token?: string };
  if (!access_token) throw new Error("Discord sign-in failed.");
  const auth = await sdk.commands.authenticate({ access_token });
  const u = auth.user;
  const name = (u as { global_name?: string | null }).global_name || u.username;
  const avatar = u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64` : undefined;
  return { playerId: `d:${u.id}`, name, avatar, room: sdk.instanceId, token: access_token };
}
