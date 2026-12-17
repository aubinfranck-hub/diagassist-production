// Paiement manuel de secours (Wave + validation par l'équipe), utilisé quand Jèko est en panne.

export type ManualMode = { enabled: boolean; wavePayLink: string };
export type ManualRequest = {
  id: string; kind: "plan" | "credits"; item: string; itemLabel: string; units: number; amountXof: number;
  status: "en_attente" | "valide" | "refuse"; createdAt: number; decidedAt: number | null; note: string | null;
};

const auth = () => ({ Authorization: `Bearer ${localStorage.getItem("auth_session_token") || ""}` });

export async function fetchManualMode(): Promise<ManualMode> {
  try {
    const d = await (await fetch("/api/payments/manual/mode")).json();
    return { enabled: Boolean(d?.enabled), wavePayLink: String(d?.wavePayLink || "") };
  } catch { return { enabled: false, wavePayLink: "" }; }
}

export async function fetchMyManualRequests(): Promise<ManualRequest[]> {
  try {
    const d = await (await fetch("/api/payments/manual/mine", { headers: auth() })).json();
    return d?.success ? d.requests : [];
  } catch { return []; }
}

export async function submitManualPayment(body: { kind: "plan" | "credits"; item: string; payerPhone: string; txRef?: string }): Promise<ManualRequest> {
  const res = await fetch("/api/payments/manual", { method: "POST", headers: { "Content-Type": "application/json", ...auth() }, body: JSON.stringify(body) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || !d.success) throw new Error(d.message || "La demande n'a pas pu être envoyée. Réessayez.");
  return d.request;
}

export const waveUrl = (base: string, amount: number) => `${base.replace(/\/?$/, "/")}?amount=${amount}`;
