import "server-only";
import { HttpError } from "./api";

/**
 * FedEx REST API (rates, shipment + label). Credentials come only from server env vars:
 * FEDEX_API_KEY, FEDEX_SECRET_KEY, FEDEX_ACCOUNT_NUMBER, FEDEX_ENV (production|sandbox) and SHIP_FROM_*.
 */
const BASE = () => (process.env.FEDEX_ENV === "sandbox" ? "https://apis-sandbox.fedex.com" : "https://apis.fedex.com");

export const fedexConfigured = () => Boolean(process.env.FEDEX_API_KEY && process.env.FEDEX_SECRET_KEY && process.env.FEDEX_ACCOUNT_NUMBER);

export function shipFrom() {
  const e = process.env;
  const from = {
    contact: { personName: e.SHIP_FROM_NAME || "", phoneNumber: (e.SHIP_FROM_PHONE || "").replace(/\D/g, ""), companyName: e.SHIP_FROM_COMPANY || "SeeknPurchase" },
    address: { streetLines: [e.SHIP_FROM_STREET || ""].filter(Boolean), city: e.SHIP_FROM_CITY || "", stateOrProvinceCode: e.SHIP_FROM_STATE || "", postalCode: e.SHIP_FROM_ZIP || "", countryCode: "US" },
  };
  const missing = !from.address.streetLines.length || !from.address.city || !from.address.stateOrProvinceCode || !from.address.postalCode || !from.contact.phoneNumber || !from.contact.personName;
  return { from, missing };
}

let token: { value: string; expires: number } | null = null;
async function auth() {
  if (token && token.expires > Date.now() + 60_000) return token.value;
  const r = await fetch(`${BASE()}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: process.env.FEDEX_API_KEY!, client_secret: process.env.FEDEX_SECRET_KEY! }),
    cache: "no-store",
  });
  if (!r.ok) throw new HttpError(502, "FedEx sign-in failed. Check the FedEx API key and secret.");
  const d = await r.json();
  token = { value: d.access_token, expires: Date.now() + (Number(d.expires_in) || 3000) * 1000 };
  return token.value;
}

async function call<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`${BASE()}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${await auth()}`, "X-locale": "en_US" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = (d?.errors || []).map((e: { message?: string }) => e.message).filter(Boolean).join(" ") || `FedEx error ${r.status}`;
    throw new HttpError(r.status >= 500 ? 502 : 400, msg);
  }
  return d as T;
}

export type Pkg = { weightLb: number; length?: number; width?: number; height?: number };
export type Recipient = { name: string; phone?: string; email?: string; address: string; apartment?: string; city: string; state: string; zip: string; country?: string };

const recipientOf = (to: Recipient) => ({
  contact: { personName: to.name.slice(0, 70), phoneNumber: (to.phone || process.env.SHIP_FROM_PHONE || "").replace(/\D/g, "").slice(-10), emailAddress: to.email },
  address: {
    streetLines: [to.address, to.apartment].filter(Boolean).map((s) => String(s).slice(0, 35)),
    city: to.city, stateOrProvinceCode: to.state.trim().slice(0, 2).toUpperCase(), postalCode: to.zip.trim(), countryCode: (to.country || "US").length === 2 ? (to.country || "US").toUpperCase() : "US",
    residential: true,
  },
});

const packages = (p: Pkg) => [{
  weight: { units: "LB", value: Math.max(0.1, Math.round(p.weightLb * 10) / 10) },
  ...(p.length && p.width && p.height ? { dimensions: { length: Math.ceil(p.length), width: Math.ceil(p.width), height: Math.ceil(p.height), units: "IN" } } : {}),
}];

export type Rate = { serviceType: string; serviceName: string; amount: number; currency: string; delivery?: string };

export async function getRates(to: Recipient, pkg: Pkg): Promise<Rate[]> {
  const { from, missing } = shipFrom();
  if (missing) throw new HttpError(400, "Ship-from address is not set (SHIP_FROM_* settings).");
  type Reply = { output?: { rateReplyDetails?: { serviceType: string; serviceName?: string; ratedShipmentDetails?: { totalNetCharge?: number; currency?: string }[]; commit?: { dateDetail?: { dayFormat?: string } } }[] } };
  const d = await call<Reply>("/rate/v1/rates/quotes", {
    accountNumber: { value: process.env.FEDEX_ACCOUNT_NUMBER },
    requestedShipment: {
      shipper: { address: from.address }, recipient: { address: recipientOf(to).address },
      pickupType: "USE_SCHEDULED_PICKUP", rateRequestType: ["ACCOUNT"], requestedPackageLineItems: packages(pkg),
    },
  });
  return (d.output?.rateReplyDetails || []).map((x) => ({
    serviceType: x.serviceType, serviceName: x.serviceName || x.serviceType.replace(/_/g, " "),
    amount: Number(x.ratedShipmentDetails?.[0]?.totalNetCharge || 0), currency: x.ratedShipmentDetails?.[0]?.currency || "USD",
    delivery: x.commit?.dateDetail?.dayFormat,
  })).filter((r) => r.amount > 0).sort((a, b) => a.amount - b.amount);
}

/** Creates a real shipment with FedEx. Returns the tracking number and the 4x6 PDF label (base64). */
export async function createShipment(to: Recipient, pkg: Pkg, serviceType: string, reference: string) {
  const { from, missing } = shipFrom();
  if (missing) throw new HttpError(400, "Ship-from address is not set (SHIP_FROM_* settings).");
  type Reply = { output?: { transactionShipments?: { masterTrackingNumber?: string; serviceType?: string; pieceResponses?: { trackingNumber?: string; packageDocuments?: { encodedLabel?: string }[] }[]; shipmentDocuments?: { encodedLabel?: string }[]; completedShipmentDetail?: { shipmentRating?: { shipmentRateDetails?: { totalNetCharge?: number }[] } } }[] } };
  const d = await call<Reply>("/ship/v1/shipments", {
    labelResponseOptions: "LABEL",
    accountNumber: { value: process.env.FEDEX_ACCOUNT_NUMBER },
    requestedShipment: {
      shipper: from, recipients: [recipientOf(to)],
      shipDatestamp: new Date().toISOString().slice(0, 10),
      serviceType, packagingType: "YOUR_PACKAGING", pickupType: "USE_SCHEDULED_PICKUP", blockInsightVisibility: false,
      shippingChargesPayment: { paymentType: "SENDER" },
      labelSpecification: { imageType: "PDF", labelStockType: "PAPER_4X6" },
      requestedPackageLineItems: packages(pkg).map((p) => ({ ...p, customerReferences: [{ customerReferenceType: "CUSTOMER_REFERENCE", value: reference.slice(0, 30) }] })),
    },
  });
  const t = d.output?.transactionShipments?.[0];
  const piece = t?.pieceResponses?.[0];
  const tracking = t?.masterTrackingNumber || piece?.trackingNumber;
  const label = piece?.packageDocuments?.[0]?.encodedLabel || t?.shipmentDocuments?.[0]?.encodedLabel;
  if (!tracking || !label) throw new HttpError(502, "FedEx did not return a tracking number and label.");
  return { tracking, label, cost: Number(t?.completedShipmentDetail?.shipmentRating?.shipmentRateDetails?.[0]?.totalNetCharge || 0) || undefined };
}
