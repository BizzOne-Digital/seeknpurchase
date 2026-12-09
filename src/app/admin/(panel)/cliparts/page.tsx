import { ResourceManager } from "@/components/admin/ResourceManager";
import { connectDB } from "@/lib/db";
import { ClipArt, ClipArtCategory } from "@/models";

export const metadata = { title: "Clip Art" };

export default async function Page() {
  await connectDB();
  const [cats, used] = await Promise.all([
    ClipArtCategory.find().sort({ sortOrder: 1, name: 1 }).select("name active").lean(),
    ClipArt.distinct("category"),
  ]);
  // Managed categories first; names already used on clip art stay selectable so nothing is lost.
  const names = [...new Set([...cats.map((c) => c.name), ...used.filter(Boolean).map(String), "General"])];
  return <ResourceManager resource="cliparts" description="Upload clip art and pick its category. Manage categories in Clip Art Categories." dynamicOptions={{ category: names.map((n) => ({ value: n, label: n })) }} />;
}
