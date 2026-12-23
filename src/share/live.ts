/**
 * The live line of a shared bench: hears that there is something new, and shows who is there.
 * It speaks the few messages of Supabase Realtime this needs. Nothing about the circuit travels on
 * it, so a line that breaks loses nothing: the page then asks the server by itself.
 */
import { token } from "@/cloud/api";
import { CLOUD } from "@/cloud/config";

export interface Line {
  close(): void;
}
interface Hears {
  news(seq: number, rev: number): void;
  /** the people whose page is open now */
  here(users: string[]): void;
  up(yes: boolean): void;
}
const BEAT = 25_000;

export function openLine(topic: string, client: string, user: string, on: Hears): Line {
  let ws: WebSocket | null = null,
    over = false,
    tries = 0,
    ref = 0,
    said = "",
    unanswered = false;
  let again: ReturnType<typeof setTimeout> | undefined, beat: ReturnType<typeof setInterval> | undefined;
  const room = `realtime:bench:${topic}`;
  /** open pages by their own name, and whose they are */
  const pages = new Map<string, string>();
  const send = (to: string, event: string, payload: unknown, join?: string) => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ topic: to, event, payload, ref: String(++ref), join_ref: join ?? "1" }));
  const tell = () => on.here([...new Set(pages.values())]);

  const down = () => {
    clearInterval(beat);
    const w = ws;
    ws = null;
    if (w) w.onclose = w.onmessage = w.onopen = null;
    w?.close();
    pages.clear();
    if (over) return;
    tell();
    on.up(false);
    clearTimeout(again);
    // everybody's line breaks at once when the service restarts: they do not all come back in the same moment
    again = setTimeout(() => void dial(), Math.min(1000 * 2 ** tries++, 30_000) * (0.7 + Math.random() * 0.6));
  };
  const dial = async () => {
    if (over || !CLOUD) return;
    try {
      said = await token();
    } catch {
      return down();
    }
    if (over) return;
    const w = (ws = new WebSocket(`${CLOUD.url.replace(/^http/, "ws")}/realtime/v1/websocket?apikey=${encodeURIComponent(CLOUD.key)}&vsn=1.0.0`));
    w.onclose = down;
    w.onopen = () => {
      ref = 0;
      send(room, "phx_join", { config: { broadcast: { ack: false, self: false }, presence: { key: client, enabled: true }, private: true }, access_token: said });
      unanswered = false;
      beat = setInterval(async () => {
        // a line that is dead without having said so
        if (unanswered) return down();
        unanswered = true;
        send("phoenix", "heartbeat", {}, "");
        try {
          const t = await token();
          if (t !== said) send(room, "access_token", { access_token: (said = t) });
        } catch {}
      }, BEAT);
    };
    w.onmessage = (m) => {
      let x: { topic?: string; event?: string; ref?: string; payload?: any };
      try {
        x = JSON.parse(m.data);
      } catch {
        return;
      }
      if (x.topic === "phoenix") return void (unanswered = false);
      if (x.topic !== room) return;
      const p = x.payload ?? {};
      if (x.event === "phx_reply" && x.ref === "1") {
        if (p.status !== "ok") return down();
        tries = 0;
        send(room, "presence", { type: "presence", event: "track", payload: { u: user } });
        on.up(true);
      } else if (x.event === "phx_close" || x.event === "phx_error") down();
      else if (x.event === "broadcast" && p.event === "new") on.news(+p.payload?.seq || 0, +p.payload?.rev || 0);
      else if (x.event === "presence_state" || x.event === "presence_diff") {
        const add = x.event === "presence_state" ? p : p.joins ?? {};
        if (x.event === "presence_state") pages.clear();
        for (const k of Object.keys(p.leaves ?? {})) if (x.event === "presence_diff" && !(k in add)) pages.delete(k);
        for (const [k, v] of Object.entries<any>(add)) if (typeof v?.metas?.[0]?.u === "string") pages.set(k, v.metas[0].u);
        tell();
      }
    };
  };
  const back = () => {
    if (over || ws) return;
    tries = 0;
    clearTimeout(again);
    void dial();
  };
  const seen = () => document.visibilityState === "visible" && back();
  addEventListener("online", back);
  document.addEventListener("visibilitychange", seen);
  void dial();
  return {
    close() {
      over = true;
      clearTimeout(again);
      removeEventListener("online", back);
      document.removeEventListener("visibilitychange", seen);
      down();
    },
  };
}
