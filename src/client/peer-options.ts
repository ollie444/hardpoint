import type { PeerOptions } from "peerjs";

/** The signalling service: PeerJS's free cloud unless the build names another (VITE_PEER_HOST and friends). */
export function peerOptions(): PeerOptions {
  const env = import.meta.env;
  const o: PeerOptions = { debug: 0 };
  if (env.VITE_PEER_HOST) {
    o.host = env.VITE_PEER_HOST as string;
    if (env.VITE_PEER_PORT) o.port = Number(env.VITE_PEER_PORT);
    if (env.VITE_PEER_PATH) o.path = env.VITE_PEER_PATH as string;
    if (env.VITE_PEER_SECURE) o.secure = env.VITE_PEER_SECURE !== "0";
    if (env.VITE_PEER_KEY) o.key = env.VITE_PEER_KEY as string;
  }
  return o;
}
