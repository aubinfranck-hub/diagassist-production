import WebSocket from "ws";

export const QWEN_LIVE_MODEL = "qwen3.8-omni-flash-realtime";
export type LiveVoiceMode = "gemini" | "auto" | "qwen";
export type LiveVoiceProvider = "gemini" | "qwen";
export interface QwenLiveConfig { url: string; apiKey: string }
export function qwenLiveConfig(env: NodeJS.ProcessEnv = process.env): QwenLiveConfig | null {
  if (env.QWEN_LIVE_ENABLED !== "1") return null;
  const key = (env.QWEN_LIVE_API_KEY || "").trim();
  const workspace = (env.QWEN_LIVE_WORKSPACE_ID || "").trim();
  // The hostname is derived only from an administrator's workspace ID, never user input.
  if (!key || !/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/i.test(workspace) || /[\r\n]/.test(key)) return null;
  return { apiKey: key, url: `wss://${workspace}.ap-southeast-1.maas.aliyuncs.com/api-ws/v1/realtime?model=${QWEN_LIVE_MODEL}` };
}
export function allowedVoiceMode(mode: unknown, admin: boolean, configured: boolean, consent: unknown): LiveVoiceMode | null {
  if (mode === undefined || mode === "gemini") return "gemini";
  if ((mode === "auto" || mode === "qwen") && admin && configured && consent === true) return mode;
  return null;
}

// A session may try each provider only once. There is no ping-pong or replay of user media.
export class VoiceProviderSequence {
  private remaining: LiveVoiceProvider[];
  constructor(readonly mode: LiveVoiceMode) {
    this.remaining = mode === "auto" ? ["gemini", "qwen"] : mode === "qwen" ? ["qwen", "gemini"] : ["gemini"];
  }
  next(): LiveVoiceProvider | undefined { return this.remaining.shift(); }
  async openNext(connect: (provider: LiveVoiceProvider, switched: boolean) => Promise<void>,
    closeCurrent: () => void, cancelled: () => boolean, switched: boolean): Promise<void> {
    let provider: LiveVoiceProvider | undefined;
    while (!cancelled() && (provider = this.next())) {
      try { await connect(provider, switched); return; }
      catch { closeCurrent(); switched = true; }
    }
    throw new Error("Aucun moteur Live disponible.");
  }
}

export function qwenSessionUpdate(report: string) {
  // Deliberately no tools, web search, account history, or fabricated technical references.
  const instructions = "Vous êtes DiagAssist, assistant de diagnostic automobile francophone. Répondez oralement en français, deux phrases maximum, avec une seule vérification sûre à la fois. Distinguez une hypothèse d'une cause confirmée; demandez le véhicule et le symptôme ou le code DTC si nécessaire. Ne prétendez jamais à un accès à HP-Web, à la valise, à des mesures non fournies, à un historique, à un rapport enregistré ou à une commande effectuée. Ne commandez aucun véhicule ou équipement; les actions sensibles exigent un technicien présent. Ne saluez pas plusieurs fois. Après changement de moteur, le mécanicien répète sa dernière question. Contexte du véhicule communiqué par le mécanicien :\n" + report.slice(0, 4000);
  return {
    type: "session.update",
    session: {
      modalities: ["text", "audio"],
      instructions,
      turn_detection: { type: "semantic_vad_ec", threshold: 0.5, silence_duration_ms: 800 },
      audio: {
        input: { format: { type: "pcm", sample_rate: 16000, sample_format: "s16le", channels: 1, packing: "interleaved", channel_layout: "mono" } },
        output: { voice: "Emilien", format: { type: "pcm", sample_rate: 24000 } },
      },
      input_audio_transcription: { model: "qwen3-asr-flash-realtime" },
      enable_search: false,
      tools: [],
    },
  };
}

type LiveEvent = { type: "audio"; audio: string } | { type: "outputTranscript" | "inputTranscript"; text: string } | { type: "interrupted" | "turnComplete" };
type SocketFactory = (url: string, options: WebSocket.ClientOptions) => WebSocket;
function validB64(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max && value.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export class QwenRealtimeSession {
  readonly ready: Promise<void>;
  private socket: WebSocket;
  private stopped = false;
  private configured = false;
  private sentConfig = false;
  private sentAudio = false;
  private suppressOutput = false;
  private userSpeaking = false;
  private lastImageAt = 0;
  private rejectReady!: (error: Error) => void;
  private timer: ReturnType<typeof setTimeout>;

  constructor(config: QwenLiveConfig, report: string, private readonly output: (event: LiveEvent) => void,
    private readonly failed: () => void, factory: SocketFactory = (url, options) => new WebSocket(url, options)) {
    this.socket = factory(config.url, {
      headers: { Authorization: `Bearer ${config.apiKey}` },
      followRedirects: false, handshakeTimeout: 12000, maxPayload: 2_000_000, perMessageDeflate: false,
    });
    let resolveReady!: () => void;
    this.ready = new Promise<void>((resolve, reject) => { resolveReady = resolve; this.rejectReady = reject; });
    this.timer = setTimeout(() => this.fail(), 15000);
    this.timer.unref?.();
    this.socket.on("error", () => this.fail());
    this.socket.on("close", () => this.fail());
    this.socket.on("message", data => {
      if (this.stopped) return;
      let event: any;
      try { event = JSON.parse(data.toString()); } catch { this.fail(); return; }
      if (!event || typeof event !== "object") { this.fail(); return; }
      if (event.type === "error") { this.fail(); return; }
      if (event.type === "session.created" && !this.sentConfig) {
        this.sentConfig = true;
        if (!this.send(qwenSessionUpdate(report))) this.fail();
        return;
      }
      if (event.type === "session.updated" && this.sentConfig && !this.configured) {
        this.configured = true;
        clearTimeout(this.timer);
        resolveReady();
        return;
      }
      if (!this.configured) return;
      switch (event.type) {
        case "input_audio_buffer.speech_started":
          this.suppressOutput = true;
          this.userSpeaking = true;
          this.output({ type: "interrupted" });
          break;
        case "input_audio_buffer.speech_stopped": this.userSpeaking = false; break;
        case "response.created": this.suppressOutput = this.userSpeaking; break;
        case "response.audio.delta":
          if (!this.suppressOutput && validB64(event.delta, 1_000_000)) this.output({ type: "audio", audio: event.delta });
          break;
        case "response.audio_transcript.delta":
          if (!this.suppressOutput && typeof event.delta === "string") this.output({ type: "outputTranscript", text: event.delta.slice(0, 4000) });
          break;
        case "conversation.item.input_audio_transcription.completed":
          if (typeof event.transcript === "string") this.output({ type: "inputTranscript", text: event.transcript.slice(0, 4000) });
          break;
        case "response.done":
          if (event.response?.status === "failed") { this.fail(); return; }
          this.output({ type: "turnComplete" });
          break;
      }
    });
  }
  isReady(): boolean { return this.configured && !this.stopped && this.socket.readyState === WebSocket.OPEN; }
  private send(event: object): boolean {
    if (this.stopped || this.socket.readyState !== WebSocket.OPEN || this.socket.bufferedAmount > 1_000_000) return false;
    try { this.socket.send(JSON.stringify(event)); return true; } catch { this.fail(); return false; }
  }
  sendAudio(audio: unknown): boolean {
    if (!this.isReady() || !validB64(audio, 200_000) || Buffer.from(audio, "base64").length % 2 !== 0) return false;
    const sent = this.send({ type: "input_audio_buffer.append", audio });
    if (sent) this.sentAudio = true;
    return sent;
  }
  sendImage(image: unknown, mime: unknown): boolean {
    // Live image frames are documented as part of a spoken turn; JPEG only for the pilot.
    if (!this.configured || !this.sentAudio || mime !== "image/jpeg" || !validB64(image, 750_000) || Date.now() - this.lastImageAt < 1000) return false;
    const bytes = Buffer.from(image, "base64");
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return false;
    const sent = this.send({ type: "input_image_buffer.append", image });
    if (sent) this.lastImageAt = Date.now();
    return sent;
  }
  private fail() {
    if (this.stopped) return;
    const wasReady = this.configured;
    this.close();
    if (wasReady) this.failed();
  }
  close() {
    if (this.stopped) return;
    this.stopped = true;
    clearTimeout(this.timer);
    // Terminate immediately; no input is queued, retried or sent to an alternate provider.
    try { this.socket.terminate(); } catch {}
    if (!this.configured) this.rejectReady(new Error("Qwen Live indisponible."));
  }
}

// The Google SDK waits for setupComplete. A close before that event may leave its
// connection promise unresolved. A confirmed upstream close lets us safely try
// another provider. Never race a still-open Gemini connection against Qwen on timeout.
export async function connectGeminiUntilClosed<T extends { close(): void }>(
  connect: (params: any) => Promise<T>, params: any, cancelled: () => boolean,
): Promise<T> {
  let starting = true;
  let closed = false;
  let lastError: unknown;
  let rejectClose!: (error: unknown) => void;
  const earlyClose = new Promise<never>((_, reject) => { rejectClose = reject; });
  const original = params.callbacks || {};
  const opening = Promise.resolve().then(() => connect({
    ...params, callbacks: {
      ...original,
      onerror: (error: unknown) => { lastError = error; original.onerror?.(error); },
      onclose: (event: unknown) => {
        if (starting) { closed = true; rejectClose(lastError || new Error("Gemini fermé avant confirmation.")); }
        original.onclose?.(event);
      },
    },
  })).then(session => {
    if (closed || cancelled()) { try { session.close(); } catch {} throw new Error("Session Gemini fermée."); }
    return session;
  });
  try { return await Promise.race([opening, earlyClose]); }
  finally { starting = false; }
}
