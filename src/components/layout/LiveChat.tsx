import Script from "next/script";

/**
 * Tawk.to live chat, loaded only when its IDs are set (NEXT_PUBLIC_TAWK_PROPERTY_ID and NEXT_PUBLIC_TAWK_WIDGET_ID).
 * Loaded lazily after the page is idle so it does not slow the store down; next/script keeps it to one instance.
 * The bubble sits bottom-right, raised a little so it does not cover the cart and checkout buttons on phones.
 */
export function LiveChat() {
  // Public IDs from the client's Tawk widget code; env vars can override them.
  const property = process.env.NEXT_PUBLIC_TAWK_PROPERTY_ID || "60e400fed6e7610a49a9d02f";
  const widget = process.env.NEXT_PUBLIC_TAWK_WIDGET_ID || "1f9ta7ops";
  if (!property || !/^[\w-]+$/.test(property) || !/^[\w-]+$/.test(widget)) return null;
  return (
    <Script id="tawk-chat" strategy="lazyOnload">
      {`window.Tawk_API = window.Tawk_API || {}; window.Tawk_LoadStart = new Date();
window.Tawk_API.customStyle = { visibility: { desktop: { position: "br", xOffset: 20, yOffset: 20 }, mobile: { position: "br", xOffset: 10, yOffset: 90 } } };
(function () { var s = document.createElement("script"); s.async = true; s.src = "https://embed.tawk.to/${property}/${widget}"; s.charset = "UTF-8"; s.setAttribute("crossorigin", "*"); document.body.appendChild(s); })();`}
    </Script>
  );
}
