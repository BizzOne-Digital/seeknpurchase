"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Heart, Minus, Plus, ShoppingCart, Zap } from "lucide-react";
import type { ProductCardData } from "@/lib/types";
import { useStore } from "@/components/providers/StoreProvider";
import { useI18n } from "@/components/providers/I18nProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { cn } from "@/lib/utils";
import { customizationPrice, customizationSummary } from "@/lib/customization";
import { colorHex, mockupKind } from "@/lib/mockups";
import { ProductCustomizer, cleanCustomization, defaultCustom, validateCustomization } from "./ProductCustomizer";
import Link from "next/link";
import { SizeGuideButton } from "./SizeGuideButton";
import type { Tier } from "@/lib/tiers";
import { optionCharge, selectedValues, sizesForGender } from "@/lib/options";

export function QtyStepper({ value, onChange, max = 99, min = 1, size = "md" }: { value: number; onChange: (n: number) => void; max?: number; min?: number; size?: "sm" | "md" }) {
  const { t } = useI18n();
  const h = size === "sm" ? "h-8" : "h-11";
  return (
    <div className={cn("inline-flex items-center rounded-md border border-line bg-white", h)}>
      <button type="button" aria-label="Decrease quantity" onClick={() => onChange(Math.max(min, value - 1))} className="flex h-full w-9 items-center justify-center hover:bg-cream disabled:opacity-40" disabled={value <= min}>
        <Minus className="h-3.5 w-3.5" />
      </button>
      <input
        aria-label={t.common.quantity}
        inputMode="numeric"
        value={value}
        onChange={(e) => {
          const n = parseInt(e.target.value.replace(/\D/g, ""), 10);
          onChange(Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min);
        }}
        className="h-full w-12 border-x border-line text-center text-sm font-semibold focus:outline-none"
      />
      <button type="button" aria-label="Increase quantity" onClick={() => onChange(Math.min(max, value + 1))} className="flex h-full w-9 items-center justify-center hover:bg-cream disabled:opacity-40" disabled={value >= max}>
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function AddToCartPanel({ p, onAdded, compact }: { p: ProductCardData; onAdded?: () => void; compact?: boolean }) {
  const { add, toggleWish, inWishlist, setCartOpen, money } = useStore();
  const { t, locale } = useI18n();
  const { toast } = useToast();
  const router = useRouter();
  const [qty, setQty] = useState(1);
  const [customOn, setCustomOn] = useState(false);
  const [custom, setCustom] = useState(() => defaultCustom(p.customType));
  // Links from the Custom page (?custom=1) open with customization switched on.
  useEffect(() => {
    // Jerseys are made to order, so their designer opens straight away.
    if (p.customizable && (p.slug.includes("jersey") || new URLSearchParams(window.location.search).get("custom") === "1")) setCustomOn(true);
  }, [p.customizable, p.slug]);
  const [sel, setSel] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const out = p.stock <= 0;
  const variants = p.variants || [];
  const wished = inWishlist(p.slug);
  const colorVariant = variants.find((v) => /colou?r/i.test(v.name));
  // Custom products: enter a quantity for every size at once (team and bulk orders).
  const sizeVariant = p.customizable && !compact ? variants.find((v) => /^(size|talla)$/i.test(v.name)) : undefined;
  const genderVariant = variants.find((v) => /^(gender|género)$/i.test(v.name));
  const styleVariant = variants.find((v) => /^(style|estilo)$/i.test(v.name));
  const sleeveVariant = variants.find((v) => /^(sleeve|manga)$/i.test(v.name));
  const sizeOf = variants.find((v) => /^(size|talla)$/i.test(v.name));
  const gender = genderVariant ? sel[genderVariant.name] : undefined;
  // Youth only gets youth sizes, Men's/Women's only adult sizes.
  const sizeOptions = sizeOf ? sizesForGender(sizeOf.options, gender) : [];
  const optionExtra = optionCharge(p.optionPrices, selectedValues(sel));
  const [sizeQty, setSizeQty] = useState<Record<string, number>>({});
  const gridTotal = Object.values(sizeQty).reduce((n, q) => n + q, 0);
  const totalQty = sizeVariant ? gridTotal : qty;

  const tierFields = p.tiers?.length ? { tiers: p.tiers, basePrice: p.price } : {};
  const doAdd = (): boolean => {
    if (sizeVariant) {
      const sizes = sizeOptions.filter((o) => (sizeQty[o] || 0) > 0);
      if (!sizes.length) {
        setErr(locale === "es" ? "Ingresa la cantidad de al menos una talla" : "Enter a quantity for at least one size");
        return false;
      }
      return sizes.every((o) => addOne({ ...sel, [sizeVariant.name]: o }, sizeQty[o]));
    }
    return addOne(sel, qty);
  };
  const addOne = (sel: Record<string, string>, qty: number) => {
    const missing = variants.find((v) => !sel[v.name]);
    if (missing) {
      setErr(`${t.product.select} ${missing.name}`);
      return false;
    }
    const baseVariant = variants.map((v) => `${v.name}: ${sel[v.name]}`).join(", ") || undefined;
    if (p.customizable && customOn) {
      const bad = validateCustomization(custom, locale === "es");
      if (bad) {
        setErr(bad);
        return false;
      }
      const c = cleanCustomization(custom);
      const variant = [baseVariant, customizationSummary(c)].filter(Boolean).join(" | ");
      setErr("");
      const extra = (customizationPrice(c, p.customType) ?? 0) + optionCharge(p.optionPrices, selectedValues(sel));
      add({ slug: p.slug, title: p.title, image: p.image, price: p.price + extra, stock: p.stock, variant, baseVariant, custom: c, ...tierFields, extra }, qty);
      return true;
    }
    setErr("");
    const extra = optionCharge(p.optionPrices, selectedValues(sel));
    add({ slug: p.slug, title: p.title, image: p.image, price: p.price + extra, stock: p.stock, variant: baseVariant, ...tierFields, ...(extra ? { extra } : {}) }, qty);
    return true;
  };

  return (
    <div className="space-y-4">
      {variants.map((v) => v === sizeVariant ? (
        <fieldset key={v.name}>
          <legend className="mb-2 text-sm font-semibold">
            {locale === "es" ? "Tallas y cantidades" : "Enter Sizes & Quantities"}
            <SizeGuideButton es={locale === "es"} />
          </legend>
          {genderVariant && !gender && <p className="mb-2 text-xs text-slate-500">{locale === "es" ? "Elige primero el género para ver las tallas." : "Choose a gender first to see its sizes."}</p>}
          <div className="flex flex-wrap gap-2">
            {(genderVariant && !gender ? [] : sizeOptions).map((o) => (
              <label key={o} className="flex w-[60px] flex-col items-center gap-1 text-xs font-semibold">
                <input inputMode="numeric" aria-label={`${o} ${locale === "es" ? "cantidad" : "quantity"}`} value={sizeQty[o] || ""} placeholder="0"
                  onChange={(e) => { const n = Math.min(99, parseInt(e.target.value.replace(/\D/g, ""), 10) || 0); setSizeQty((q) => ({ ...q, [o]: n })); setErr(""); }}
                  className={cn("h-11 w-full rounded-md border text-center text-sm font-normal outline-none focus:border-navy", sizeQty[o] ? "border-navy bg-cream" : "border-line")} />
                {o}
              </label>
            ))}
          </div>
          {gridTotal > 0 && <p className="mt-2 text-xs text-slate-500">{locale === "es" ? "Total" : "Total"}: <b>{gridTotal}</b> {locale === "es" ? "unidades" : "units"}</p>}
        </fieldset>
      ) : (
        <fieldset key={v.name}>
          <legend className="mb-2 text-sm font-semibold">
            {v.name}: <span className="font-normal text-slate-500">{sel[v.name] || t.product.select}</span>
            {/^size$|^talla$/i.test(v.name) && (
              <SizeGuideButton es={locale === "es"} />
            )}
          </legend>
          <div className="flex flex-wrap gap-2">
            {v === colorVariant ? v.options.map((o) => (
              <button
                key={o}
                type="button"
                title={o}
                aria-label={o}
                aria-pressed={sel[v.name] === o}
                onClick={() => setSel((s) => ({ ...s, [v.name]: o }))}
                className={cn("flex h-10 w-10 items-center justify-center rounded-full border-2 transition", sel[v.name] === o ? "border-navy" : "border-transparent hover:border-line")}
              >
                <span className="h-8 w-8 rounded-full border border-black/15 shadow-inner" style={{ backgroundColor: colorHex(o) }} />
              </button>
            )) : (v === sizeOf ? sizeOptions : v.options).map((o) => (
              <button
                key={o}
                type="button"
                aria-pressed={sel[v.name] === o}
                onClick={() => {
                  setSel((s) => {
                    const next = { ...s, [v.name]: o };
                    if (v === genderVariant && sizeOf && next[sizeOf.name] && !sizesForGender(sizeOf.options, o).includes(next[sizeOf.name])) delete next[sizeOf.name];
                    return next;
                  });
                  if (v === genderVariant) setSizeQty((q) => Object.fromEntries(Object.entries(q).filter(([sz]) => sizesForGender(sizeOf?.options || [], o).includes(sz))));
                }}
                className={cn(
                  "min-w-[44px] rounded-md border px-3 py-2 text-sm transition",
                  sel[v.name] === o ? "border-navy bg-navy text-white" : "border-line hover:border-navy",
                )}
              >
                {o}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
      {optionExtra > 0 && (
        <p className="rounded-lg bg-cream px-3 py-2 text-sm text-navy">{locale === "es" ? "Opciones seleccionadas" : "Selected options"}: <b>+{money(optionExtra)}</b> {locale === "es" ? "por unidad" : "per item"}</p>
      )}
      {p.customizable && !out && (
        <ProductCustomizer uniform={Boolean(styleVariant && /uniform/i.test(sel[styleVariant.name] || ""))} enabled={customOn} onToggle={setCustomOn} value={custom} onChange={setCustom} basePrice={p.price} type={p.customType} kind={(() => { const k = mockupKind(p.slug, p.customType); return k === "jersey" && sleeveVariant && /long/i.test(sel[sleeveVariant.name] || "") ? "jersey-long" : k; })()}
          color={colorHex(sel[colorVariant?.name || ""] || colorVariant?.options[0])} />
      )}
      {err && <p className="field-error" role="alert">{err}</p>}
      {!!p.tiers?.length && !out && <PriceTiers base={p.price} tiers={p.tiers} qty={Math.max(1, totalQty)} es={locale === "es"} />}

      <div className="flex flex-wrap items-center gap-3">
        {!out && !sizeVariant && <QtyStepper value={qty} onChange={setQty} max={Math.min(p.stock, 99)} />}
        <button
          type="button"
          disabled={out}
          onClick={() => {
            if (doAdd()) {
              toast(`${p.title} — ${t.common.added}`);
              onAdded?.();
              setCartOpen(true);
            }
          }}
          className="btn-primary flex-1"
        >
          <ShoppingCart className="h-4 w-4" strokeWidth={1.75} /> {out ? t.common.outOfStock : t.common.addToCart}
        </button>
        {!compact && (
          <button
            type="button"
            onClick={() => toast(toggleWish(p.slug) ? t.common.addToWishlist : t.common.removeFromWishlist, "info")}
            aria-pressed={wished}
            aria-label={wished ? t.common.removeFromWishlist : t.common.addToWishlist}
            className="flex h-11 w-11 items-center justify-center rounded-md border border-line hover:border-navy"
          >
            <Heart className={cn("h-5 w-5", wished && "fill-gold text-gold")} strokeWidth={1.5} />
          </button>
        )}
      </div>
      {!out && !compact && (
        <button
          type="button"
          onClick={() => {
            if (doAdd()) router.push("/checkout");
          }}
          className="btn-outline w-full"
        >
          <Zap className="h-4 w-4" strokeWidth={1.75} /> {t.common.buyNow}
        </button>
      )}
      {!compact && p.wholesalePrice && (
        <p className="rounded-lg bg-gold-50 px-4 py-3 text-sm text-navy">
          {locale === "es" ? "¿Compras al por mayor?" : "Buying in bulk?"}{" "}
          <Link href="/wholesale" className="font-semibold underline hover:text-gold-600">
            {locale === "es" ? "Solicita una cotización de mayoreo" : "Request a wholesale quote"}
          </Link>
        </p>
      )}
    </div>
  );
}

function PriceTiers({ base, tiers, qty, es }: { base: number; tiers: Tier[]; qty: number; es: boolean }) {
  const { money } = useStore();
  const rows = [{ min: 1, price: base }, ...tiers];
  const activeIdx = rows.reduce((a, r, i) => (qty >= r.min ? i : a), 0);
  return (
    <div className="rounded-xl border border-line">
      <p className="border-b border-line bg-cream px-4 py-2.5 text-sm font-semibold text-navy">{es ? "Compra más, ahorra más" : "Buy More, Save More"}</p>
      <ul className="divide-y divide-line text-sm">
        {rows.map((r, i) => {
          const next = rows[i + 1];
          const range = next ? `${r.min}–${next.min - 1}` : `${r.min}+`;
          const save = Math.round((1 - r.price / base) * 100);
          return (
            <li key={r.min} className={cn("flex items-center justify-between px-4 py-2", i === activeIdx && "bg-gold/10 font-semibold")}>
              <span>{range} {es ? "unidades" : "units"}</span>
              <span>{money(r.price)} <span className="text-slate-500">/ {es ? "c.u." : "each"}</span>{save > 0 && <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-semibold text-emerald-700">{es ? "Ahorra" : "Save"} {save}%</span>}</span>
            </li>
          );
        })}
      </ul>
      {activeIdx < rows.length - 1 && (
        <p className="border-t border-line px-4 py-2 text-xs text-slate-600">
          {es ? `Agrega ${rows[activeIdx + 1].min - qty} más para pagar ${money(rows[activeIdx + 1].price)} c/u.` : `Add ${rows[activeIdx + 1].min - qty} more to pay ${money(rows[activeIdx + 1].price)} each.`}
        </p>
      )}
    </div>
  );
}
