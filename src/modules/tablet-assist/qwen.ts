// Only the admin screen-guide route calls this provider. No audio, fallback or tool execution.
export type QwenGuideInput = { image: string; mimeType: 'image/jpeg'; question: string; consent: true };
const DEFAULT_BASE = 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1';
const MODEL = 'qwen3.5-flash';
const MAX_OUTPUT = 256;
export function qwenGuideConfig(env: NodeJS.ProcessEnv = process.env) {
  const key = env.TABLET_QWEN_API_KEY?.trim();
  if (!key) return null;
  const url = new URL(env.TABLET_QWEN_BASE_URL?.trim() || DEFAULT_BASE);
  const workspaceHost = /^llm-[a-z0-9-]+\.(?:eu-central-1|ap-southeast-1)\.maas\.aliyuncs\.com$/;
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash ||
      (url.hostname !== 'dashscope-intl.aliyuncs.com' && !workspaceHost.test(url.hostname)) ||
      url.pathname.replace(/\/$/, '') !== '/compatible-mode/v1') throw new Error('Qwen endpoint invalid');
  return { key, endpoint: url.origin + '/compatible-mode/v1/chat/completions' };
}
export async function askQwenTabletGuide(input: QwenGuideInput, systemPrompt: string, env: NodeJS.ProcessEnv = process.env, send: typeof fetch = fetch): Promise<string> {
  const cfg = qwenGuideConfig(env);
  if (!cfg || input.consent !== true) throw new Error('Qwen configuration or consent missing');
  const result = await send(cfg.endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(25_000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.key}` },
    body: JSON.stringify({ model: MODEL, stream: false, enable_thinking: false, max_tokens: MAX_OUTPUT, temperature: 0.1,
      messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: [
        { type: 'text', text: input.question || 'Quelle prochaine étape de navigation sûre ?' },
        { type: 'image_url', image_url: { url: `data:${input.mimeType};base64,${input.image}` } },
      ] }],
    }),
  });
  if (!result.ok) throw new Error('Qwen unavailable');
  const data = await result.json() as { choices?: { finish_reason?:string; message?: { content?: unknown; tool_calls?: unknown } }[] };
  const choice = data.choices?.[0];
  if (choice?.finish_reason !== 'stop' || choice.message?.tool_calls || typeof choice.message?.content !== 'string') throw new Error('Qwen incomplete response');
  const reply = choice.message.content.trim();
  if (!reply || reply.length > 2000) throw new Error('Qwen invalid response');
  return reply;
}
