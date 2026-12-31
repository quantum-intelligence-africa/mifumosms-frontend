// Build-time rendering of the public marketing pages to plain HTML (see scripts/prerender.mjs).
// Only the website pages are rendered here; the signed-in app is never rendered on the server.
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { LanguageContext } from "@/contexts/LanguageContext";
import Home from "@/website/pages/Home";
import Pricing from "@/website/pages/Pricing";
import Developers from "@/website/pages/Developers";
import BookDemo from "@/website/pages/BookDemo";
import BulkSms from "@/website/pages/BulkSms";
import WhatsApp from "@/website/pages/WhatsApp";
import Product from "@/website/pages/Product";
import Transport from "@/website/pages/Transport";

const PAGES: Record<string, () => JSX.Element> = {
  "/": () => <Home />,
  "/pricing": () => <Pricing />,
  "/developer": () => <Developers />,
  "/book-demo": () => <BookDemo />,
  "/products/bulk-sms": () => <BulkSms />,
  "/products/whatsapp": () => <WhatsApp />,
  "/products/call-center": () => <Product />,
  "/use-cases/transport": () => <Transport />,
};

export const paths = Object.keys(PAGES);

/** English HTML for one public page, plus the title the page sets. */
export function render(path: string): { html: string; title: string } {
  const g = globalThis as { __SENDA_SSR_TITLE?: string };
  g.__SENDA_SSR_TITLE = "";
  const language = { language: "en" as const, setLanguage: () => {}, t: (key: string) => String(key) };
  const html = renderToString(
    <LanguageContext.Provider value={language as never}>
      <StaticRouter location={path}>{PAGES[path]()}</StaticRouter>
    </LanguageContext.Provider>,
  );
  return { html, title: g.__SENDA_SSR_TITLE || "" };
}
