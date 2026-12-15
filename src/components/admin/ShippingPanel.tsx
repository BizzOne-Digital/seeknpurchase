"use client";

import { useEffect, useState } from "react";
import { Loader2, Printer, Truck } from "lucide-react";
import { useToast } from "@/components/providers/ToastProvider";
import { formatMoney } from "@/lib/utils";

type Rate = { serviceType: string; serviceName: string; amount: number; currency: string; delivery?: string };
type Shipment = { carrier: string; service: string; trackingNumber: string; cost?: number };

/** FedEx: rates, buy and print a label, and keep the tracking number on the order. */
export function ShippingPanel({ orderId, onShipped }: { orderId: string; onShipped: () => void }) {
  const { toast } = useToast();
  const [info, setInfo] = useState<{ configured: boolean; shipFromMissing: boolean; shipment: Shipment | null } | null>(null);
  const [pkg, setPkg] = useState({ weightLb: "1", length: "12", width: "10", height: "3" });
  const [rates, setRates] = useState<Rate[] | null>(null);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState<"" | "rates" | "label">("");

  const load = () => fetch(`/api/admin/orders/${orderId}/shipping`).then((r) => r.json()).then(setInfo).catch(() => setInfo(null));
  useEffect(() => { load(); }, [orderId]); // eslint-disable-line react-hooks/exhaustive-deps

  const post = async (body: unknown) => {
    const r = await fetch(`/api/admin/orders/${orderId}/shipping`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "FedEx request failed");
    return d;
  };
  const getRates = async () => {
    setBusy("rates"); setRates(null); setPick("");
    try { const d = await post({ action: "rates", pkg }); setRates(d.rates); if (!d.rates.length) toast("FedEx returned no services for this address", "error"); }
    catch (e) { toast((e as Error).message, "error"); }
    finally { setBusy(""); }
  };
  const buy = async () => {
    const r = rates?.find((x) => x.serviceType === pick);
    if (!r || !confirm(`Buy a FedEx ${r.serviceName} label for ${formatMoney(r.amount, r.currency)}? This creates a real shipment on your FedEx account.`)) return;
    setBusy("label");
    try { const d = await post({ action: "label", pkg, serviceType: pick }); toast(`Label created. Tracking ${d.trackingNumber}`); await load(); onShipped(); }
    catch (e) { toast((e as Error).message, "error"); }
    finally { setBusy(""); }
  };

  const box = "rounded-lg border border-line p-4";
  if (!info) return <div className={box}><Loader2 className="h-4 w-4 animate-spin" /></div>;
  if (info.shipment) {
    const s = info.shipment;
    return (
      <div className={box}>
        <h3 className="mb-2 flex items-center gap-2 font-sans font-semibold"><Truck className="h-4 w-4 text-gold" /> Shipped with {s.carrier}</h3>
        <p>Tracking: <a className="font-semibold underline" target="_blank" rel="noreferrer" href={`https://www.fedex.com/fedextrack/?trknbr=${s.trackingNumber}`}>{s.trackingNumber}</a></p>
        <p className="text-xs text-slate-500">{s.service.replace(/_/g, " ")}{s.cost ? ` · ${formatMoney(s.cost)}` : ""}</p>
        <a href={`/api/admin/orders/${orderId}/label`} target="_blank" rel="noreferrer" className="btn-outline mt-3 inline-flex"><Printer className="h-4 w-4" /> Print label</a>
      </div>
    );
  }
  if (!info.configured) return <div className={`${box} text-slate-500`}>FedEx is not connected yet.</div>;
  if (info.shipFromMissing) return <div className={`${box} text-amber-700`}>FedEx is connected, but the ship-from address is not set yet (SHIP_FROM_* settings).</div>;
  return (
    <div className={box}>
      <h3 className="mb-3 flex items-center gap-2 font-sans font-semibold"><Truck className="h-4 w-4 text-gold" /> FedEx shipping label</h3>
      <div className="grid grid-cols-4 gap-2">
        {([["weightLb", "Weight (lb)"], ["length", "Length (in)"], ["width", "Width (in)"], ["height", "Height (in)"]] as const).map(([k, l]) => (
          <label key={k} className="text-xs font-semibold">{l}
            <input className="input mt-1" inputMode="decimal" value={pkg[k]} onChange={(e) => { setPkg({ ...pkg, [k]: e.target.value }); setRates(null); }} />
          </label>
        ))}
      </div>
      <button type="button" onClick={getRates} disabled={!!busy} className="btn-outline mt-3">{busy === "rates" && <Loader2 className="h-4 w-4 animate-spin" />} Get FedEx rates</button>
      {rates && rates.length > 0 && (
        <div className="mt-3 space-y-2">
          {rates.map((r) => (
            <label key={r.serviceType} className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-line px-3 py-2 text-sm has-[:checked]:border-navy has-[:checked]:bg-cream">
              <span className="flex items-center gap-2"><input type="radio" name="svc" checked={pick === r.serviceType} onChange={() => setPick(r.serviceType)} />{r.serviceName}{r.delivery && <span className="text-xs text-slate-500">· {r.delivery}</span>}</span>
              <b>{formatMoney(r.amount, r.currency)}</b>
            </label>
          ))}
          <button type="button" onClick={buy} disabled={!pick || !!busy} className="btn-primary">{busy === "label" && <Loader2 className="h-4 w-4 animate-spin" />} Create label</button>
        </div>
      )}
    </div>
  );
}
