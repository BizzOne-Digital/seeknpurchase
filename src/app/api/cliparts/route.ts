import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { ClipArt, ClipArtCategory } from "@/models";

export const dynamic = "force-dynamic";

/** Active clip art for the product designer (clip art in archived categories is left out). */
export async function GET() {
  if (!process.env.MONGODB_URI) return NextResponse.json({ items: [] });
  try {
    await connectDB();
    const archived = (await ClipArtCategory.find({ active: false }).select("name").lean()).map((c) => c.name);
    const items = await ClipArt.find({ active: true, ...(archived.length ? { category: { $nin: archived } } : {}) })
      .sort({ category: 1, sortOrder: 1, createdAt: -1 }).limit(500).select("title category image").lean();
    return NextResponse.json(
      { items: items.map((c) => ({ id: String(c._id), title: c.title, category: c.category || "General", image: c.image })) },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
    );
  } catch {
    return NextResponse.json({ items: [] });
  }
}
