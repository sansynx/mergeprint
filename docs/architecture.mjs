import { writeFileSync } from "node:fs";
import { render } from "pele";

const source = `architecture-beta
  service browser(mp:browser)[Browser]
  service pages(mp:pages)[Pages]
  service worker(mp:worker)[Worker]
  service context(mp:context)[Context]
  service edge(mp:edge)[Edge cache]
  service verify(mp:verify)[Turnstile]
  service card(mp:card)[PNG card]
  service store(mp:store)[SQLite]
  service github(mp:github)[GitHub API]

  browser:R --> L:pages
  pages:T --> B:edge
  pages:B --> T:card
  pages:R --> L:worker
  worker:T --> B:verify
  worker:B --> T:store
  worker:R --> L:context
  context:B --> T:github`;

// Pele supplies the 24 × 24 viewBox and stroke for each symbol
const icons = {
  browser:
    '<rect x="2" y="3" width="20" height="18" rx="1"/><path d="M2 9h20M6 6h.1M9 6h.1M12 6h.1M7 13h10M7 17h5"/>',
  pages:
    '<path d="M6 19a4.5 4.5 0 0 1-1-8.9 7 7 0 0 1 13.9.1A4.5 4.5 0 0 1 18 19h-1M10 11l-3 3 3 3m4-6 3 3-3 3"/>',
  worker: '<path d="M14 2 4 14h7l-1 8 10-12h-7l1-8Z"/>',
  context: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M7 8h6m-6 4h4"/>',
  edge: '<path d="m2 7 10-5 10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5"/>',
  verify:
    '<path d="m12 2 9 4v5c0 5-4 9-9 11-5-2-9-6-9-11V6l9-4Zm-4 10 3 3 5-6"/>',
  card: '<rect x="2" y="4" width="20" height="16" rx="1"/><circle cx="8" cy="9" r="1.5"/><path d="m3 18 6-5 3 2 5-6 5 6"/>',
  store:
    '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14a8 3 0 0 0 16 0V5M4 12a8 3 0 0 0 16 0"/>',
  github:
    '<circle cx="5" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M5 8v8m14 0V9q0-4-4-4h-4m3-3-3 3 3 3"/>',
};

const { svg } = render(source, {
  icons: (name) => icons[name.slice(3)],
  fontFamily: "Arial, sans-serif",
  fontSize: 15,
  padding: 20,
});

const theme = `<title id="title">Mergeprint architecture</title>
<desc>Pages checks the edge cache and renders PNG cards from saved reports, while the Worker manages SQLite storage, verifies Turnstile and requests GitHub data through Context</desc>
<style>
.pele{--pele-fg:#141410;--pele-line:#141410;--pele-border:#141410;--pele-surface:#f6f5ed;--pele-radius:0px}
.pele-label{font-weight:700;letter-spacing:-.4px}
.pele-node > rect,.pele-edge{stroke-width:2}
.pele-node > rect{filter:drop-shadow(3px 3px #141410)}
[data-id="pages"] > rect,[data-id="worker"] > rect{fill:#ff5927}
.pele-icon{transform:scale(1.23);transform-origin:0 24px}
</style>
<rect width="100%" height="100%" fill="#f6f5ed"/>`;
writeFileSync(
  new URL("./architecture.svg", import.meta.url),
  svg.replace(/^(<svg[^>]*>)/, "$1" + theme) + "\n",
);
