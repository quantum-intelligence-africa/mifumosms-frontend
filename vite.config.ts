import { defineConfig, type Plugin } from "vite";
import type { OutputChunk } from "rollup";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import fs from "fs";
import ts from "typescript";
import { componentTagger } from "lovable-tagger";

// A public page's own code used to be requested only after the main script had downloaded and run
// (main -> page -> the page's helpers: two extra round trips, ~0.3 s each on mobile). This writes a
// tiny inline script into index.html that asks for the current page's files straight away, so they
// download alongside the main script. It only adds <link rel="modulepreload"> hints: if anything in
// it is wrong the page still loads exactly as before.
const PRELOAD_ROUTES: Record<string, string> = {
  "/": "src/website/pages/Home.tsx",
  "/pricing": "src/website/pages/Pricing.tsx",
  "/developer": "src/website/pages/Developers.tsx",
  "/book-demo": "src/website/pages/BookDemo.tsx",
  "/products/bulk-sms": "src/website/pages/BulkSms.tsx",
  "/products/whatsapp": "src/website/pages/WhatsApp.tsx",
  "/products/call-center": "src/website/pages/Product.tsx",
  "/use-cases/transport": "src/website/pages/Transport.tsx",
  "/login": "src/pages/Login.tsx",
  "/signup": "src/pages/Signup.tsx",
};
// The app shell is also written as app.html. The hosting fallback points at app.html, because
// index.html becomes the pre-rendered home page (scripts/prerender.mjs) and must not be what every
// other address (/login, /dashboard, ...) receives.
function appShellCopy(): Plugin {
  let serverBuild = false;
  return {
    name: "senda-app-shell",
    apply: "build",
    configResolved(config) {
      serverBuild = Boolean(config.build.ssr);
    },
    closeBundle() {
      // Not during the pre-render's own server build: by then index.html may already be a static page.
      if (serverBuild) return;
      const index = path.resolve(__dirname, "dist/index.html");
      if (fs.existsSync(index)) fs.copyFileSync(index, path.resolve(__dirname, "dist/app.html"));
    },
  };
}

// "virtual:ui-texts": a hash of every text written in the interface's source. The click tracker names an
// element only with words in this list, which is how customers' names, numbers and messages stay out
// of the analytics (src/lib/behaviour/labels.ts). The sample names on the public site are left out.
function uiTexts(): Plugin {
  const id = "\0virtual:ui-texts";
  const hash = (text: string) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    return h >>> 4; // 28 bits
  };
  const files = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
      const full = path.join(dir, f.name);
      if (f.isDirectory()) return /^(website|preview|examples|admin)$/.test(f.name) ? [] : files(full);
      return /\.tsx?$/.test(f.name) ? [full] : [];
    });
  return {
    name: "senda-ui-texts",
    resolveId: (source) => (source === "virtual:ui-texts" ? id : undefined),
    load(source) {
      if (source !== id) return;
      const found = new Set<number>();
      for (const file of files(path.resolve(__dirname, "src"))) {
        const tree = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, false, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
        const visit = (node: ts.Node) => {
          if (ts.isStringLiteralLike(node) || ts.isJsxText(node)) {
            const text = node.text.replace(/\s+/g, " ").trim();
            // Interface words start with a capital; class names, keys and addresses do not.
            if (text.length >= 2 && text.length <= 40 && /^\p{Lu}/u.test(text)) found.add(hash(text));
          }
          ts.forEachChild(node, visit);
        };
        visit(tree);
      }
      // Sorted, as the steps between them in 16 bits: about 2 bytes a text. labels.ts reads it back.
      const steps: number[] = [];
      let last = 0;
      for (const n of [...found].sort((a, b) => a - b)) {
        let step = n - last;
        last = n;
        for (; step >= 0xffff; step -= 0xffff) steps.push(0xffff);
        steps.push(step);
      }
      return `export default ${JSON.stringify(Buffer.from(Uint16Array.from(steps).buffer).toString("base64"))}`;
    },
  };
}

function routePreload(): Plugin {
  return {
    name: "senda-route-preload",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return html;
        const chunks = Object.values(bundle).filter((c): c is OutputChunk => c.type === "chunk");
        const closure = (start: OutputChunk) => {
          const seen = new Set<string>();
          const todo = [start.fileName];
          while (todo.length) {
            const f = todo.pop()!;
            const c = bundle[f];
            if (seen.has(f) || !c || c.type !== "chunk") continue;
            seen.add(f);
            todo.push(...c.imports);
          }
          return seen;
        };
        const entry = chunks.find((c) => c.isEntry);
        if (!entry) return html;
        const already = closure(entry);
        const map: Record<string, string[]> = {};
        for (const [route, file] of Object.entries(PRELOAD_ROUTES)) {
          const chunk = chunks.find((c) => c.moduleIds.some((id) => id.replace(/\\/g, "/").endsWith("/" + file)));
          if (!chunk) continue;
          map[route] = [...closure(chunk)].filter((f) => !already.has(f)).map((f) => "/" + f);
        }
        // The app's English text is a separate on-demand file. The marketing pages do not use it, so
        // there it loads after first paint; everywhere else (login, sign-up, the signed-in app) it is
        // requested at once, alongside the main script, exactly as early as before.
        const englishChunk = chunks.find((c) => c.moduleIds.some((id) => id.replace(/\\/g, "/").endsWith("/src/i18n/en.ts")));
        const english = englishChunk ? [...closure(englishChunk)].filter((f) => !already.has(f)).map((f) => "/" + f) : [];
        const marketing = Object.keys(map).filter((r) => r !== "/login" && r !== "/signup");
        const script =
          "(function(){try{var m=" + JSON.stringify(map) + ",k=" + JSON.stringify(marketing) +
          ",e=" + JSON.stringify(english) + ";" +
          "var p=location.pathname.replace(/\\/+$/,'')||'/';var s=false;try{s=!!localStorage.getItem('access_token')}catch(x){}" +
          "var l=(s&&p==='/')?[]:(m[p]||[]).slice();if(s||k.indexOf(p)<0)l=l.concat(e);" +
          "l.forEach(function(h){var n=document.createElement('link');n.rel='modulepreload';n.crossOrigin='';n.href=h;document.head.appendChild(n)})}catch(x){}})()";
        return { html, tags: [{ tag: "script", children: script, injectTo: "head" }] };
      },
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    // localhost only: binding "::" exposed the dev server (and its proxy) to the
    // whole network, which together with the vite CVE allowed outside requests.
    host: "localhost",
    port: 8080,
    proxy: {
      // Forward the SENDA Voice/IVR API through the dev server so browser
      // requests stay same-origin on localhost:8080 — the live backend's
      // CORS allowlist only permits localhost:3000, not 8080. See voiceApi.ts.
      "/voice-api": {
        target: "https://voice-app.duckdns.org",
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/voice-api/, "/api"),
      },
      // Call-center WebSocket (incoming-call rings, agent presence). The
      // backend only accepts origins on its CORS allow-list, so the proxied
      // upgrade request presents the one dev origin that is on it.
      "/voice-ws": {
        target: "https://voice-app.duckdns.org",
        changeOrigin: true,
        secure: true,
        ws: true,
        rewrite: (path) => path.replace(/^\/voice-ws/, "/ws"),
        configure: (proxy) => {
          proxy.on("proxyReqWs", (proxyReq) => proxyReq.setHeader("origin", "http://localhost:3000"));
        },
      },
    },
  },
  plugins: [react(), uiTexts(), routePreload(), appShellCopy(), mode === "development" && componentTagger()].filter(Boolean),
  // Security: Strip console.log/debug and debugger statements in production builds (keep warn/error).
  ...(mode === "production" ? { esbuild: { pure: ["console.log", "console.debug"], drop: ["debugger"] } } : {}),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  // Ensure SPA routing files are copied to build output
  publicDir: "public",
  build: {
    outDir: "dist",
    assetsDir: "assets",
    // Security: Remove console statements in production
    minify: "esbuild",
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html"),
      },
      output: {
        // Let Rollup split by dependency graph: a library used only by lazy routes (charts, the IVR
        // flow builder, PDF/Excel export, the voice client) ships with those routes instead of in one
        // catch-all `vendor` chunk that every page had to download, parse and run. That catch-all used
        // to hold recharts (615 kB), chart.js (413 kB), motion-dom, lodash, canvg/pako/core-js (PDF
        // helpers), @xyflow (IVR builder) and the Africa's Talking client — about 1.5 MB on the login page.
        // React is not given its own chunk: react/react-dom are CommonJS, and splitting them out produced
        // a circular chunk-init order ("Cannot read properties of undefined (reading 'forwardRef')").
        // The automatic graph-based split has no such cycle.
        manualChunks(id) {
          // The English text (src/i18n/en.ts) is imported on demand by LanguageContext, so Rollup
          // gives it its own chunk without help. It must NOT be forced into a named chunk here: doing
          // that dragged a small shared helper in with it, which made the main script import the
          // whole 390 kB text file again.
          if (id.includes("node_modules")) {
            if (id.includes("xlsx")) return "xlsx";
            // Keep react/react-dom/scheduler in the entry chunk: splitting them
            // out produced a circular init order ("Cannot read properties of
            // undefined (reading 'forwardRef')"). Everything below only depends
            // on react, so shipping it as its own parallel-downloaded chunk is
            // safe and turns the one 941 kB serial download into several that
            // fetch concurrently (and cache independently across deploys).
            if (/[/\\](react|react-dom|scheduler)[/\\]/.test(id) || id.includes("react/jsx")) return;
            // @radix-ui is deliberately NOT forced into one chunk: that made every page (the public
            // home page included) download all 288 kB of it. Split by the dependency graph, each page
            // gets only the components it uses (measured: -25 kB gzip on first load).
            if (id.includes("lucide-react")) return "icons";
            if (id.includes("@tanstack")) return "query";
            if (id.includes("date-fns")) return "date-fns";
          }
        },
      },
    },
  },
}));
