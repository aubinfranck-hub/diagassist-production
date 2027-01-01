export const PHOTO_ANALYSIS = "Analyse la photo qui vient d’être transmise. Décris ce qui est lisible et utile au diagnostic. Si elle est illisible, demande une photo plus nette sans inventer de code défaut.";

// Acknowledgment only confirms bridge transmission, never model analysis.
export function forwardGeminiPhoto(session: { sendRealtimeInput: (value: any) => void }, data: unknown, mime: unknown): boolean {
  if (typeof data !== "string" || mime !== "image/jpeg" || data.length > 6_000_000 ||
    data.length < 8 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data) || !data.startsWith("/9j/")) return false;
  session.sendRealtimeInput({ video: { data, mimeType: "image/jpeg" } });
  session.sendRealtimeInput({ text: PHOTO_ANALYSIS });
  return true;
}

export function chatProviderFailure(error: unknown): { status: number; code: string; message: string } {
  const e = error as {status?: number | string; message?: string} | null;
  const status = Number(e?.status);
  if (status === 429 || /quota|resource_exhausted|rate limit/i.test(String(e?.message || ""))) {
    return { status: 429, code: "AI_QUOTA", message: "Quota du moteur IA atteint. Réessayez plus tard ; aucun nouvel envoi automatique." };
  }
  return { status: 503, code: "AI_UNAVAILABLE", message: "Le moteur IA est actuellement indisponible. Réessayez plus tard." };
}
