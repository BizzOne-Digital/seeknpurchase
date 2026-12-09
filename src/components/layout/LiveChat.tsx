import Script from "next/script";

/**
 * Tawk.to live chat, loaded only when its IDs are set (NEXT_PUBLIC_TAWK_PROPERTY_ID and NEXT_PUBLIC_TAWK_WIDGET_ID).
 * Loaded lazily after the page is idle so it does not slow the store down; next/script keeps it to one instance.
 * The bubble sits bottom-right, raised a little so it does not cover the cart and checkout buttons on phones.
 */
export function LiveChat() {
  const property = process.env.NEXT_PUBLIC_TAWK_PROPERTY_ID;
  const widget = process.env.NEXT_PUBLIC_TAWK_WIDGET_ID || "default";
  if (!property || !/^[\w-]+$/.test(property) || !/^[\w-]+$/.test(widget)) return null;
  return (
    <Script id="tawk-chat" strategy="lazyOnload">
      {`window.Tawk_API = window.Tawk_API || {}; window.Tawk_LoadStart = new Date();
window.Tawk_API.customStyle = { visibility: { desktop: { position: "br", xOffset: 20, yOffset: 20 }, mobile: { position: "br", xOffset: 10, yOffset: 90 } } };
(function () { var s = document.createElement("script"); s.async = true; s.src = "https://embed.tawk.to/${property}/${widget}"; s.charset = "UTF-8"; s.setAttribute("crossorigin", "*"); document.body.appendChild(s); })();`}
    </Script>
  );
}
