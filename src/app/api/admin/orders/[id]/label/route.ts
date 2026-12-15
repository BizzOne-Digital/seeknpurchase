import { isValidObjectId } from "mongoose";
import { handle, requireAdmin, HttpError } from "@/lib/api";
import { connectDB } from "@/lib/db";
import { Order } from "@/models";

export const runtime = "nodejs";

/** The saved carrier label as a PDF (admin only). */
export const GET = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin();
  const { id } = await ctx.params;
  if (!isValidObjectId(id)) throw new HttpError(400, "Invalid id");
  await connectDB();
  const o = await Order.findById(id).select("+shipment.label orderNumber").lean();
  const label = o?.shipment?.label;
  if (!label) throw new HttpError(404, "No label for this order");
  return new Response(Buffer.from(label, "base64"), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="label-${o!.orderNumber}.pdf"`, "Cache-Control": "private, no-store" },
  });
});
