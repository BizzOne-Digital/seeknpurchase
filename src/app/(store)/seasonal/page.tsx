import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Gift } from "lucide-react";
import { getDictionary } from "@/lib/i18n/server";
import { getSeasonalCollections } from "@/lib/data";
import { SmartImage } from "@/components/ui/SmartImage";

export const metadata: Metadata = {
  title: "Seasonal Sale",
  description: "Shop gifts and products by occasion: Christmas, Valentine's Day, Mother's Day and more.",
  alternates: { canonical: "/seasonal" },
};

export default async function SeasonalPage() {
  const { locale } = await getDictionary();
  const es = locale === "es";
  const collections = await getSeasonalCollections();
  // With a single collection there is nothing to choose: open it.
  if (collections.length === 1) redirect(`/shop?category=${collections[0].slug}`);
  return (
    <>
      <section className="bg-navy text-white">
        <div className="container py-8 md:py-10">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-gold-100">{es ? "Venta de temporada" : "Seasonal Sale"}</p>
          <h1 className="text-3xl text-white md:text-4xl">{es ? "Compra por Ocasión" : "Shop by Occasion"}</h1>
          <p className="mt-2 max-w-2xl text-white/80">{es ? "Regalos y productos especiales para cada temporada." : "Gifts and special picks for every season and celebration."}</p>
        </div>
      </section>
      <section className="container py-10 md:py-12">
        {collections.length === 0 ? (
          <div className="card p-10 text-center">
            <Gift className="mx-auto h-8 w-8 text-gold" />
            <p className="mt-3 font-serif text-xl text-navy">{es ? "Nuevas colecciones muy pronto" : "New seasonal collections coming soon"}</p>
            <Link href="/shop" className="btn-primary mt-5 inline-flex">{es ? "Ver la tienda" : "Shop all products"} <ArrowRight className="h-4 w-4" /></Link>
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {collections.map((c) => (
              <li key={c.slug}>
                <Link href={`/shop?category=${c.slug}`} className="card group flex h-full flex-col overflow-hidden hover:border-navy hover:shadow-soft">
                  <span className="relative block aspect-[16/10] bg-cream">
                    {c.image ? <SmartImage src={c.image} alt={c.name} fill sizes="(max-width:640px) 100vw, 33vw" className="object-cover transition duration-500 group-hover:scale-105" />
                      : <span className="flex h-full items-center justify-center"><Gift className="h-10 w-10 text-gold" /></span>}
                  </span>
                  <span className="p-5">
                    <span className="block font-serif text-xl text-navy">{es && c.nameEs ? c.nameEs : c.name}</span>
                    <span className="mt-1 block text-sm text-slate-600">{c.count} {es ? "productos" : c.count === 1 ? "product" : "products"}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
