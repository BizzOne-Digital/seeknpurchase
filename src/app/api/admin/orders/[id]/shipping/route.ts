import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { handle, ok, requireAdmin, HttpError } from "@/lib/api";
import { connectDB } from "@/lib/db";
import { Order } from "@/models";
import { createShipment, fedexConfigured, getRates, shipFrom, type Recipient } from "@/lib/fedex";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

const pkg = z.object({
  weightLb: z.coerce.number().positive().max(150),
  length: z.coerce.number().positive().max(119).optional(),
  width: z.coerce.number().positive().max(119).optional(),
  height: z.coerce.number().positive().max(119).optional(),
});
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("rates"), pkg }),
  z.object({ action: z.literal("label"), pkg, serviceType: z.string().regex(/^[A-Z_]{3,60}$/) }),
]);

async function load(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!isValidObjectId(id)) throw new HttpError(400, "Invalid id");
  await connectDB();
  const o = await Order.findById(id);
  if (!o) throw new HttpError(404, "Order not found");
  return o;
}

const recipient = (o: InstanceType<typeof Order>): Recipient => ({
  name: `${o.customerInfo?.firstName || ""} ${o.customerInfo?.lastName || ""}`.trim() || "Customer",
  phone: o.customerInfo?.phone || undefined, email: o.customerInfo?.email || undefined,
  address: o.shippingAddress?.address || "", apartment: o.shippingAddress?.apartment || undefined,
  city: o.shippingAddress?.city || "", state: o.shippingAddress?.state || "", zip: o.shippingAddress?.zip || "", country: o.shippingAddress?.country || "US",
});

/** Shipping status for the admin order panel. */
export const GET = handle(async (_req: Request, ctx: Ctx) => {
  await requireAdmin();
  const o = await load(ctx);
  return ok({ configured: fedexConfigured(), shipFromMissing: shipFrom().missing, shipment: o.shipment?.trackingNumber ? o.shipment : null });
});

export const POST = handle(async (req: Request, ctx: Ctx) => {
  await requireAdmin();
  if (!fedexConfigured()) throw new HttpError(400, "FedEx is not connected yet.");
  const data = body.parse(await req.json());
  const o = await load(ctx);
  if (data.action === "rates") return ok({ rates: await getRates(recipient(o), data.pkg) });

  // Only one label per order: a second request must not buy a second shipment.
  const claimed = await Order.findOneAndUpdate(
    { _id: o._id, $or: [{ "shipment.trackingNumber": { $exists: false } }, { "shipment.trackingNumber": null }, { "shipment.trackingNumber": "" }], "shipment.carrier": { $ne: "pending" } },
    { $set: { "shipment.carrier": "pending" } },
  );
  if (!claimed) throw new HttpError(409, "A label already exists (or is being created) for this order.");
  try {
    const s = await createShipment(recipient(o), data.pkg, data.serviceType, o.orderNumber);
    await Order.updateOne({ _id: o._id }, {
      $set: {
        shipment: { carrier: "FedEx", service: data.serviceType, trackingNumber: s.tracking, cost: s.cost, createdAt: new Date(), ...data.pkg, label: s.label },
        status: "Shipped", fulfillmentStatus: "fulfilled",
      },
    });
    return ok({ trackingNumber: s.tracking });
  } catch (e) {
    await Order.updateOne({ _id: o._id }, { $unset: { "shipment.carrier": "" } });
    throw e;
  }
});
