// ChemVerse — service worker (offline + installable)
// Registered by chemverse.js on https:// and http://localhost only.
//
//  • HTML navigations: network-first (fresh pages when online), cached copy offline.
//  • Other same-origin GETs: cache-first, filled at install (PRECACHE) or on first use.
//  • Cross-origin requests and Range requests (video) are not touched.
//
// Bump VERSION whenever shipped files change; old caches are deleted on activate.
// The precache list is generated: run `node scripts/build-sw-manifest.mjs` after adding files.
const VERSION = 'v4';
const PRECACHE = 'chemverse-precache-' + VERSION;
const RUNTIME = 'chemverse-runtime-' + VERSION;

// <precache:generated> by scripts/build-sw-manifest.mjs — do not edit by hand
const PRECACHE_URLS = [
    './',
    'calorimetry.css',
    'calorimetry.html',
    'calorimetry.js',
    'chem-core.js',
    'chemverse.js',
    'crystal.css',
    'crystal.html',
    'crystal.js',
    'curriculum.css',
    'curriculum.json',
    'electrochem.css',
    'electrochem.html',
    'electrochem.js',
    'element-properties.js',
    'equilibrium.css',
    'equilibrium.html',
    'equilibrium.js',
    'explain.css',
    'explain.js',
    'export.js',
    'forcefield.js',
    'gas-laws.css',
    'gas-laws.html',
    'gas-laws.js',
    'glossary-lookup.js',
    'glossary.css',
    'glossary.html',
    'glossary.js',
    'glossary.json',
    'index.html',
    'investigate.css',
    'investigate.js',
    'kinetics.css',
    'kinetics.html',
    'kinetics.js',
    'learn.css',
    'learn.html',
    'learn.js',
    'main.js',
    'manifest.webmanifest',
    'mechanisms.css',
    'mechanisms.html',
    'mechanisms.js',
    'mo-diagram.css',
    'mo-diagram.html',
    'mo-diagram.js',
    'model-sources.js',
    'mol3d.css',
    'mol3d.html',
    'mol3d.js',
    'molecule-records.js',
    'molecules-3d.js',
    'nav.js',
    'notebook.css',
    'notebook.html',
    'notebook.js',
    'nuclear.css',
    'nuclear.html',
    'nuclear.js',
    'organic.css',
    'organic.html',
    'organic.js',
    'pdf-lite.js',
    'periodic-table.css',
    'periodic-table.html',
    'periodic-table.js',
    'phases.css',
    'phases.html',
    'phases.js',
    'reaction-energy.js',
    'reaction-lab.css',
    'reaction-lab.html',
    'reaction-lab.js',
    'reaction-thermo.js',
    'solubility.css',
    'solubility.html',
    'solubility.js',
    'spectroscopy.css',
    'spectroscopy.html',
    'spectroscopy.js',
    'stoichiometry.css',
    'stoichiometry.html',
    'stoichiometry.js',
    'titration.css',
    'titration.html',
    'titration.js',
    'ui.css',
    'viewer.css',
    'viewer.html',
    'data/bonding.js',
    'data/electrochem.js',
    'data/elements.js',
    'data/reactions.js',
    'data/util.js',
    'orbitals/sampling.js',
    'orbitals/scene.js',
    'orbitals/ui.js',
    'investigations/crystal-density.json',
    'investigations/index.json',
    'investigations/ir-functional-group.json',
    'investigations/le-chatelier.json',
    'investigations/limiting-reagent.json',
    'investigations/nernst-concentration-cell.json',
    'investigations/periodic-trend.json',
    'investigations/rate-law-order.json',
    'investigations/sn1-vs-sn2.json',
    'investigations/titration-unknown-acid.json',
    'investigations/vsepr-prediction.json',
    'investigations/weak-acid-pka-half-equivalence.json',
    'icons/apple-touch-icon.png',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/icon.svg',
    'icons/maskable-512.png',
    'icons/maskable.svg',
    'vendor/fonts/fonts.css',
    'vendor/fonts/inter-latin-400-normal.woff2',
    'vendor/fonts/inter-latin-500-normal.woff2',
    'vendor/fonts/inter-latin-600-normal.woff2',
    'vendor/fonts/inter-latin-ext-400-normal.woff2',
    'vendor/fonts/inter-latin-ext-500-normal.woff2',
    'vendor/fonts/inter-latin-ext-600-normal.woff2',
    'vendor/fonts/inter-tight-latin-600-normal.woff2',
    'vendor/fonts/inter-tight-latin-700-normal.woff2',
    'vendor/fonts/inter-tight-latin-ext-600-normal.woff2',
    'vendor/fonts/inter-tight-latin-ext-700-normal.woff2',
    'vendor/fonts/jetbrains-mono-latin-400-normal.woff2',
    'vendor/fonts/jetbrains-mono-latin-500-normal.woff2',
    'vendor/fonts/jetbrains-mono-latin-ext-400-normal.woff2',
    'vendor/fonts/jetbrains-mono-latin-ext-500-normal.woff2',
    'vendor/html2canvas-1.4.1/html2canvas.min.js',
    'vendor/three-0.170.0/addons/controls/OrbitControls.js',
    'vendor/three-0.170.0/addons/renderers/CSS2DRenderer.js',
    'vendor/three-0.170.0/three.module.js',
    'media/atomic-orbitals.webp',
    'media/aura-cell.webp',
    'media/aura-diamond.webp',
    'media/aura-lattice.webp',
    'media/aura-periodic.webp',
    'media/aura-titration.webp',
    'media/calorimetry.webp',
    'media/crystal-structures.webp',
    'media/electrochemistry.webp',
    'media/equilibrium.webp',
    'media/feature-organic.webp',
    'media/gas-laws.webp',
    'media/kinetics.webp',
    'media/learn-hub.webp',
    'media/mechanisms.webp',
    'media/mo-diagram.webp',
    'media/molecular-viewer.webp',
    'media/nuclear-decay.webp',
    'media/organic-builder.webp',
    'media/periodic-table.webp',
    'media/phase-diagrams.webp',
    'media/reaction-lab.webp',
    'media/showcase-bcc-poster.webp',
    'media/solubility.webp',
    'media/spectroscopy.webp',
    'media/stoichiometry.webp',
    'media/titration.webp',
];
// </precache:generated>

self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
        const cache = await caches.open(PRECACHE);
        // One by one so a single 404 does not abort the whole install.
        await Promise.allSettled(PRECACHE_URLS.map(url => cache.add(new Request(url, { cache: 'reload' }))));
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const keep = new Set([PRECACHE, RUNTIME]);
        const names = await caches.keys();
        await Promise.all(names.filter(n => n.startsWith('chemverse-') && !keep.has(n)).map(n => caches.delete(n)));
        await self.clients.claim();
    })());
});

function cacheable(response) {
    return response && response.ok && response.type === 'basic';
}

async function networkFirst(request) {
    const cache = await caches.open(RUNTIME);
    try {
        const response = await fetch(request);
        if (cacheable(response)) cache.put(request, response.clone());
        return response;
    } catch (err) {
        const cached = (await caches.match(request)) || (await caches.match(request, { ignoreSearch: true }));
        if (cached) return cached;
        const home = await caches.match('index.html');
        if (home) return home;
        throw err;
    }
}

async function cacheFirst(request) {
    const cached = await caches.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (cacheable(response)) {
        const cache = await caches.open(RUNTIME);
        cache.put(request, response.clone());
    }
    return response;
}

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;     // skip cross-origin
    if (request.headers.has('range')) return;            // video byte ranges: let the network handle them

    const isPage = request.mode === 'navigate' ||
        (request.headers.get('accept') || '').includes('text/html');
    event.respondWith(isPage ? networkFirst(request) : cacheFirst(request));
});
