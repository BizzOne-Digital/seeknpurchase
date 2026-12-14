/**
 * Holiday collections confirmed by the client: Mother's Day, Valentine's Day, 4th of July and St. Patrick's Day.
 * Adds any that are missing and switches them on. Christmas and everything else is left as it is.
 * A collection only shows on the site once it has products (add its slug to a product's Tags).
 * Run: npx tsx --env-file=.env.local scripts/add-holidays.ts
 */
import mongoose from "mongoose";
import { Category } from "../src/models";

const HOLIDAYS = [
  { name: "Valentine's Day", slug: "valentines-day", nameEs: "San Valentín", description: "Thoughtful gifts for the ones you love.", sortOrder: 21 },
  { name: "St. Patrick's Day", slug: "st-patricks-day", nameEs: "Día de San Patricio", description: "Green picks for St. Patrick's Day.", sortOrder: 22 },
  { name: "Mother's Day", slug: "mothers-day", nameEs: "Día de las Madres", description: "Gifts to celebrate Mom.", sortOrder: 23 },
  { name: "4th of July", slug: "4th-of-july", nameEs: "4 de Julio", description: "Red, white and blue picks for Independence Day.", sortOrder: 24 },
];

(async () => {
  await mongoose.connect(process.env.MONGODB_URI!);
  for (const h of HOLIDAYS) {
    const { slug, ...rest } = h;
    const r = await Category.updateOne(
      { slug },
      { $setOnInsert: { ...rest, slug, featuredOnHome: false }, $set: { seasonal: true, active: true } },
      { upsert: true },
    );
    console.log(`${h.name} (tag: ${slug}): ${r.upsertedCount ? "added" : "switched on"}`);
  }
  await mongoose.disconnect();
})();
