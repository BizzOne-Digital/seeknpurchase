/**
 * Live update for the December revision list. Only adds or fills in; nothing is deleted.
 *  - Seasonal collections: Christmas, Valentine's Day, Mother's Day (St. Patrick's Day added switched off until the client confirms)
 *  - Homepage offers: Seasonal Sale "Shop Now" opens /seasonal, Free Shipping opens /shop (only when still on the old default link)
 *  - Tote bag colors: Natural, White, Black
 *  - Clip art categories: one per category already used on clip art, plus the standard list
 * Run: npx tsx --env-file=.env.local scripts/update-seasonal-tote-clipart.ts
 */
import mongoose from "mongoose";
import { Category, ClipArt, ClipArtCategory, Product, SpecialOffer } from "../src/models";

const slugify = (s: string) => s.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const SEASONS = [
  { name: "Christmas", nameEs: "Navidad", description: "Gifts and festive picks for the Christmas season.", active: true, sortOrder: 20 },
  { name: "Valentine's Day", nameEs: "San Valentín", description: "Thoughtful gifts for the ones you love.", active: true, sortOrder: 21 },
  { name: "Mother's Day", nameEs: "Día de las Madres", description: "Gifts to celebrate Mom.", active: true, sortOrder: 22 },
  { name: "St. Patrick's Day", nameEs: "Día de San Patricio", description: "Green picks for St. Patrick's Day.", active: false, sortOrder: 23 },
];
const CLIP_CATS = ["Animals", "Sports", "Religious", "Holidays", "School", "General"];

(async () => {
  await mongoose.connect(process.env.MONGODB_URI!);

  for (const s of SEASONS) {
    const slug = slugify(s.name);
    const r = await Category.updateOne({ slug }, { $setOnInsert: { ...s, slug, seasonal: true, featuredOnHome: slug === "christmas" } }, { upsert: true });
    console.log(`collection ${slug}: ${r.upsertedCount ? "added" : "already exists"}${s.active ? "" : " (off until confirmed)"}`);
  }

  const seasonal = await SpecialOffer.updateOne({ title: /^Seasonal Sale/, link: { $in: [null, "", "/shop?sale=1"] } }, { $set: { link: "/seasonal" } });
  console.log(`Seasonal Sale button: ${seasonal.modifiedCount ? "now opens /seasonal" : "unchanged"}`);
  const ship = await SpecialOffer.updateOne({ title: /Free Shipping/i, link: { $in: [null, "", "/shop?sale=1"] } }, { $set: { link: "/shop" } });
  console.log(`Free Shipping button: ${ship.modifiedCount ? "now opens /shop" : "unchanged"}`);

  const tote = await Product.findOne({ slug: "custom-canvas-tote-bag" });
  if (tote) {
    const others = (tote.variants || []).filter((v) => !/colou?r/i.test(v.name || "")).map((v) => ({ name: v.name, options: v.options }));
    tote.set("variants", [...others, { name: "Color", options: ["Natural", "White", "Black"] }]);
    await tote.save();
    console.log("tote bag: Natural, White, Black");
  } else console.log("tote bag: not found");

  const used = (await ClipArt.distinct("category")).filter(Boolean).map(String);
  for (const [i, name] of [...new Set([...CLIP_CATS, ...used])].entries()) {
    const r = await ClipArtCategory.updateOne({ $or: [{ name }, { slug: slugify(name) }] }, { $setOnInsert: { name, slug: slugify(name), active: true, sortOrder: i } }, { upsert: true });
    console.log(`clip art category ${name}: ${r.upsertedCount ? "added" : "already exists"}`);
  }

  await mongoose.disconnect();
})();
