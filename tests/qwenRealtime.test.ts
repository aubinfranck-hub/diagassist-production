import assert from "node:assert/strict";
import test from "node:test";
import { EventEmitter } from "node:events";
import WebSocket from "ws";
import { allowedVoiceMode, connectGeminiUntilClosed, qwenLiveConfig, QwenRealtimeSession, VoiceProviderSequence } from "../src/modules/live/qwenRealtime";

const env = { QWEN_LIVE_ENABLED: "1", QWEN_LIVE_API_KEY: "fake-test-only", QWEN_LIVE_WORKSPACE_ID: "llm-testworkspace" };

class FakeSocket extends EventEmitter {
  readyState: number = WebSocket.OPEN;
  bufferedAmount = 0;
  sent: any[] = [];
  closeCount = 0;
  send(body: string) { this.sent.push(JSON.parse(body)); }
  terminate() { this.closeCount++; this.readyState = WebSocket.CLOSED; this.emit("close"); }
  receive(event: object) { this.emit("message", Buffer.from(JSON.stringify(event))); }
}
function fixture() {
  const socket = new FakeSocket();
  const received: any[] = [];
  let failures = 0;
  let init: { url: string; options: WebSocket.ClientOptions } | undefined;
  const session = new QwenRealtimeSession(qwenLiveConfig(env)!, "Véhicule de démonstration", event => received.push(event),
    () => { failures++; }, (url, options) => { init = { url, options }; return socket as unknown as WebSocket; });
  return { socket, session, received, failures: () => failures, init: () => init };
}
const pcm = "AAABAA==";
const jpeg = "/9j/2Q=="; // Synthetic JPEG boundary bytes only; no private image.

test("Qwen pilot is disabled by default, fixed Singapore host, explicit admin consent", () => {
  assert.equal(qwenLiveConfig({}), null);
  assert.equal(qwenLiveConfig({ ...env, QWEN_LIVE_ENABLED: "0" }), null);
  assert.equal(qwenLiveConfig({ ...env, QWEN_LIVE_WORKSPACE_ID: "x.example.org/path" }), null);
  assert.equal(qwenLiveConfig({ ...env, QWEN_LIVE_API_KEY: "" }), null);
  assert.equal(qwenLiveConfig(env)!.url, "wss://llm-testworkspace.ap-southeast-1.maas.aliyuncs.com/api-ws/v1/realtime?model=qwen3.8-omni-flash-realtime");
  assert.equal(allowedVoiceMode(undefined, false, false, false), "gemini");
  assert.equal(allowedVoiceMode("auto", false, true, true), null);
  assert.equal(allowedVoiceMode("auto", true, true, false), null);
  assert.equal(allowedVoiceMode("qwen", true, false, true), null);
  assert.equal(allowedVoiceMode("auto", true, true, true), "auto");
  assert.equal(allowedVoiceMode("qwen", true, true, true), "qwen");
});

test("Qwen: no micro before session.updated; exact PCM, no tools, bounded JPEG, transcription and interruption", async () => {
  const { socket, session, received, init } = fixture();
  assert.equal(session.sendAudio(pcm), false);
  assert.equal(socket.sent.length, 0);
  assert.equal(init()!.options.headers!.Authorization, "Bearer fake-test-only");
  assert.equal(init()!.options.followRedirects, false);
  socket.receive({ type: "session.created" });
  assert.equal(socket.sent[0].type, "session.update");
  assert.equal(socket.sent[0].session.audio.input.format.sample_rate, 16000);
  assert.equal(socket.sent[0].session.audio.output.format.sample_rate, 24000);
  assert.equal(socket.sent[0].session.turn_detection.type, "semantic_vad_ec");
  assert.deepEqual(socket.sent[0].session.tools, []);
  assert.equal(session.sendAudio(pcm), false);
  socket.receive({ type: "session.updated" });
  await session.ready;
  assert.equal(session.sendImage(jpeg, "image/jpeg"), false);
  assert.equal(session.sendAudio("????"), false);
  assert.equal(session.sendAudio(pcm), true);
  assert.deepEqual(socket.sent.at(-1), { type: "input_audio_buffer.append", audio: pcm });
  assert.equal(session.sendImage(jpeg, "image/png"), false);
  assert.equal(session.sendImage(jpeg, "image/jpeg"), true);
  assert.deepEqual(socket.sent.at(-1), { type: "input_image_buffer.append", image: jpeg });
  assert.equal(session.sendImage(jpeg, "image/jpeg"), false);
  socket.receive({ type: "response.created" });
  socket.receive({ type: "response.audio.delta", delta: pcm });
  socket.receive({ type: "response.audio_transcript.delta", delta: "Bonjour test" });
  socket.receive({ type: "input_audio_buffer.speech_started" });
  socket.receive({ type: "response.audio.delta", delta: pcm }); // interrupted; dropped
  socket.receive({ type: "input_audio_buffer.speech_stopped" });
  socket.receive({ type: "conversation.item.input_audio_transcription.completed", transcript: "Code défaut" });
  socket.receive({ type: "response.created" });
  socket.receive({ type: "response.audio.delta", delta: pcm });
  socket.receive({ type: "response.done", response: { status: "completed" } });
  assert.deepEqual(received.map(e => e.type), ["audio", "outputTranscript", "interrupted", "inputTranscript", "audio", "turnComplete"]);
  session.close();
  assert.equal(session.sendAudio(pcm), false);
  socket.receive({ type: "response.audio.delta", delta: pcm });
  assert.equal(received.length, 6);
});

test("Qwen pre-confirmation error fails without an active call; cancellation is immediate", async () => {
  const a = fixture();
  a.socket.receive({ type: "error", error: { message: "do not expose raw upstream detail" } });
  await assert.rejects(a.session.ready, /Qwen Live indisponible/);
  assert.equal(a.socket.closeCount, 1);
  assert.equal(a.failures(), 0);
  const b = fixture();
  b.session.close();
  await assert.rejects(b.session.ready, /Qwen Live indisponible/);
  b.socket.receive({ type: "session.created" });
  assert.equal(b.socket.sent.length, 0);
});

test("Qwen runtime failure notifies exactly once and stops all forwarding", async () => {
  const { socket, session, failures } = fixture();
  socket.receive({ type: "session.created" });
  socket.receive({ type: "session.updated" });
  await session.ready;
  socket.receive({ type: "response.done", response: { status: "failed" } });
  socket.emit("error", new Error("irrelevant"));
  assert.equal(failures(), 1);
  assert.equal(socket.closeCount, 1);
  assert.equal(session.isReady(), false);
  assert.equal(session.sendAudio(pcm), false);
});

test("Auto starts Gemini then Qwen after closing failed provider; no repeated or concurrent streams", async () => {
  const seq = new VoiceProviderSequence("auto");
  let active: string | null = null;
  const trace: string[] = [];
  const open = async (provider: string, switched: boolean) => {
    assert.equal(active, null);
    trace.push(`open:${provider}:${switched}`);
    active = provider;
    if (provider === "gemini") throw new Error("quota");
  };
  const close = () => { trace.push(`close:${active}`); active = null; };
  await seq.openNext(open, close, () => false, false);
  assert.equal(active, "qwen");
  close();
  await assert.rejects(seq.openNext(open, close, () => false, true), /Aucun moteur/);
  assert.deepEqual(trace, ["open:gemini:false", "close:gemini", "open:qwen:true", "close:qwen"]);
});

test("Qwen-first runtime fallback uses Gemini at most once; Gemini-only never starts Qwen", async () => {
  const seq = new VoiceProviderSequence("qwen");
  let active: string | null = null;
  const seen: string[] = [];
  const open = async (provider: string) => { assert.equal(active, null); active = provider; seen.push(provider); };
  const close = () => { active = null; };
  await seq.openNext(open, close, () => false, false);
  assert.equal(active, "qwen");
  close();
  await seq.openNext(open, close, () => false, true);
  assert.equal(active, "gemini");
  close();
  await assert.rejects(seq.openNext(open, close, () => false, true));
  assert.deepEqual(seen, ["qwen", "gemini"]);
  const legacy = new VoiceProviderSequence("gemini");
  assert.equal(legacy.next(), "gemini");
  assert.equal(legacy.next(), undefined);
  const cancelled = new VoiceProviderSequence("auto");
  await assert.rejects(cancelled.openNext(async () => assert.fail("opened while cancelled"), close, () => true, false));
});

test("Gemini SDK close before setup confirmation is a real failed connection, even if promise never resolves", async () => {
  let cb: any;
  const p = connectGeminiUntilClosed(async params => {
    cb = params.callbacks;
    return new Promise<{ close(): void }>(() => {});
  }, { callbacks: {} }, () => false);
  await Promise.resolve();
  cb.onerror(new Error("quota"));
  cb.onclose({});
  await assert.rejects(p, /quota/);
});

test("Late Gemini setup after confirmed close is closed and never reused", async () => {
  let cb: any; let resolve!: (value: { close(): void }) => void;
  let closed = 0;
  const p = connectGeminiUntilClosed(async params => {
    cb = params.callbacks;
    return new Promise<{ close(): void }>(r => { resolve = r; });
  }, { callbacks: {} }, () => false);
  await Promise.resolve();
  cb.onclose({});
  await assert.rejects(p, /fermé/);
  resolve({ close() { closed++; } });
  await new Promise<void>(r => setImmediate(r));
  assert.equal(closed, 1);
});
