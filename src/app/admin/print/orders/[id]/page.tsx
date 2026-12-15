import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { getAdminSession } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Order } from "@/models";
import { formatDate, formatMoney } from "@/lib/utils";
import { PrintButton } from "./PrintButton";

export const metadata: Metadata = { title: "Print Order", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Custom = Record<string, string | number | boolean | undefined>;
const LABELS: [string, string][] = [
  ["placement", "Placement"], ["method", "Print method"], ["teamName", "Front team name"], ["frontNumber", "Front number"],
  ["backName", "Back player name"], ["backNumber", "Back number"], ["text", "Front text"], ["backText", "Back text"],
  ["textColor", "Text color"], ["textFont", "Font"], ["layout", "Design position"], ["notes", "Customer notes"],
];

/** Printer-friendly order sheet: no dashboard navigation, just what the team needs to produce and ship the order. */
export default async function PrintOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getAdminSession().catch(() => null);
  if (!session) redirect("/admin/login");
  const { id } = await params;
  if (!isValidObjectId(id)) notFound();
  await connectDB();
  const o = await Order.findById(id).lean();
  if (!o) notFound();
  const money = (n?: number | null) => formatMoney(n || 0, o.currency || "USD");
  const a = o.shippingAddress || {};
  const c = o.customerInfo || {};

  return (
    <main className="mx-auto max-w-3xl bg-white p-8 text-sm text-navy print:p-0">
      <style>{"@media print { @page { margin: 14mm } .no-print { display: none !important } body { background: #fff } }"}</style>
      <div className="no-print mb-6 flex justify-end gap-2"><PrintButton /></div>
      <header className="flex items-start justify-between border-b border-slate-300 pb-4">
        <div>
          <p className="text-xs uppercase tracking-widest text-slate-500">SeeknPurchase · Order</p>
          <h1 className="font-sans text-2xl font-bold">{o.orderNumber}</h1>
          <p className="text-slate-600">{formatDate(String(o.createdAt))}</p>
        </div>
        <div className="text-right text-xs">
          <p>Payment: <b className="capitalize">{o.paymentStatus}</b> ({o.paymentProvider})</p>
          <p>Status: <b>{o.status}</b></p>
          <p>Fulfillment: <b>{String(o.fulfillmentStatus || "").replace("_", " ")}</b></p>
          {o.shipment?.trackingNumber && <p>{o.shipment.carrier} tracking: <b>{o.shipment.trackingNumber}</b></p>}
        </div>
      </header>

      <section className="grid grid-cols-2 gap-6 border-b border-slate-300 py-4">
        <div>
          <h2 className="mb-1 font-sans text-xs font-bold uppercase tracking-wider text-slate-500">Customer</h2>
          <p className="font-semibold">{c.firstName} {c.lastName}</p>
          <p>{c.email}</p>
          {c.phone && <p>{c.phone}</p>}
        </div>
        <div>
          <h2 className="mb-1 font-sans text-xs font-bold uppercase tracking-wider text-slate-500">Ship to ({o.shippingMethod || "standard"})</h2>
          <address className="not-italic">{a.address}{a.apartment ? `, ${a.apartment}` : ""}<br />{a.city}, {a.state} {a.zip}<br />{a.country}</address>
        </div>
      </section>

      <section className="py-4">
        <h2 className="mb-2 font-sans text-xs font-bold uppercase tracking-wider text-slate-500">Items</h2>
        <ol className="space-y-4">
          {(o.items || []).map((it, i) => {
            const cu = (it.customization || null) as Custom | null;
            const arts = cu ? [["Front artwork", cu.artworkUrl], ["Back artwork", cu.backArtworkUrl]].filter(([, u]) => u) as [string, string][] : [];
            return (
              <li key={i} className="break-inside-avoid rounded border border-slate-300 p-3">
                <div className="flex justify-between gap-4">
                  <div>
                    <p className="font-semibold">{i + 1}. {it.name}</p>
                    {it.variant && <p className="text-xs text-slate-600">{String(it.variant).split(" | ")[0]}</p>}
                  </div>
                  <p className="whitespace-nowrap text-right">{it.quantity} × {money(it.price)}<br /><b>{money((it.price || 0) * (it.quantity || 0))}</b></p>
                </div>
                {cu && (
                  <table className="mt-2 w-full text-xs">
                    <tbody>
                      {LABELS.filter(([k]) => cu[k] !== undefined && cu[k] !== "").map(([k, l]) => (
                        <tr key={k} className="border-t border-slate-200"><th className="w-40 py-1 pr-2 text-left font-semibold text-slate-600">{l}</th><td className="py-1">{String(cu[k])}</td></tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {arts.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-4">
                    {arts.map(([l, u]) => (
                      <figure key={l} className="text-center text-xs">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={u} alt={l} className="h-28 w-28 border border-slate-200 object-contain" />
                        <figcaption className="mt-1">{l}<br /><span className="break-all text-[10px] text-slate-500">{u}</span></figcaption>
                      </figure>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <section className="ml-auto w-64 border-t border-slate-300 pt-3">
        <dl className="space-y-1">
          <div className="flex justify-between"><dt>Subtotal</dt><dd>{money(o.subtotal)}</dd></div>
          {(o.discount || 0) > 0 && <div className="flex justify-between"><dt>Discount {o.couponCode ? `(${o.couponCode})` : ""}</dt><dd>-{money(o.discount)}</dd></div>}
          <div className="flex justify-between"><dt>Shipping</dt><dd>{money(o.shipping)}</dd></div>
          {(o.tax || 0) > 0 && <div className="flex justify-between"><dt>Tax</dt><dd>{money(o.tax)}</dd></div>}
          <div className="flex justify-between border-t border-slate-300 pt-1 text-base font-bold"><dt>Total</dt><dd>{money(o.total)}</dd></div>
        </dl>
      </section>
      {o.notes && <p className="mt-4 border-t border-slate-300 pt-3 text-xs"><b>Internal notes:</b> {o.notes}</p>}
    </main>
  );
}
