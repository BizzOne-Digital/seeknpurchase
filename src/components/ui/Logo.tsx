import Link from "next/link";
import { SmartImage } from "./SmartImage";
import { cn } from "@/lib/utils";

/** Store logo: the admin-uploaded logo when present, otherwise the SeeknPurchase brand logo. */
export function Logo({ name = "SeeknPurchase", logo, light, className }: { name?: string; logo?: string; light?: boolean; className?: string }) {
  return (
    <Link href="/" aria-label={`${name} home`} className={cn("inline-flex items-center", className)}>
      {/* Admin-uploaded logo wins; otherwise the brand logo (white "Seekn" version on dark backgrounds). */}
      <SmartImage src={logo || (light ? "/images/brand/logo-light.webp" : "/images/brand/logo.webp")} alt={name} width={447} height={160}
        className={cn("w-auto object-contain", light ? "h-16" : "h-11 md:h-14")} priority={!light} />
    </Link>
  );
}
