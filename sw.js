// ChemVerse — service worker (offline + installable)
// Registered by chemverse.js on https:// and http://localhost only.
//
//  • HTML navigations: network-first (fresh pages when online), cached copy offline.
//  • Other same-origin GETs: cache-first, filled at install (PRECACHE) or on first use.
//  • Cross-origin requests and Range requests (video) are not touched.
//
// Bump VERSION whenever shipped files change; old caches are deleted on activate.
const VERSION = 'v1';
const PRECACHE = 'chemverse-precache-' + VERSION;
const RUNTIME = 'chemverse-runtime-' + VERSION;

const TOOLS = ['periodic-table', 'viewer', 'spectroscopy', 'organic', 'mol3d', 'reaction-lab',
    'titration', 'electrochem', 'mechanisms', 'crystal', 'stoichiometry', 'gas-laws', 'phases', 'solubility'];

const PRECACHE_URLS = [
    './',
    'index.html',
    'manifest.webmanifest',
    // Shared layer
    'chemverse.js', 'shared.js', 'chem-core.js', 'molecule-records.js', 'model-sources.js',
    'nav.js', 'explain.js', 'export.js', 'ui.css', 'explain.css',
    // Tools: page, script and stylesheet each (a missing file is skipped, not fatal)
    ...TOOLS.flatMap(t => [t + '.html', t + '.js', t + '.css']),
    'main.js',
    // Vendor
    'vendor/three-0.170.0/three.module.js',
    'vendor/three-0.170.0/addons/controls/OrbitControls.js',
    'vendor/three-0.170.0/addons/renderers/CSS2DRenderer.js',
    'vendor/html2canvas-1.4.1/html2canvas.min.js',
    'vendor/fonts/fonts.css',
    'vendor/fonts/inter-latin-400-normal.woff2',
    'vendor/fonts/inter-latin-500-normal.woff2',
    'vendor/fonts/inter-latin-600-normal.woff2',
    'vendor/fonts/inter-tight-latin-600-normal.woff2',
    'vendor/fonts/inter-tight-latin-700-normal.woff2',
    'vendor/fonts/jetbrains-mono-latin-400-normal.woff2',
    'vendor/fonts/jetbrains-mono-latin-500-normal.woff2',
    // Icons
    'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
    // Media (landing page images)
    ...['atomic-orbitals', 'aura-cell', 'aura-diamond', 'aura-lattice', 'aura-periodic', 'aura-titration',
        'crystal-structures', 'electrochemistry', 'feature-organic', 'mechanisms', 'molecular-viewer',
        'organic-builder', 'periodic-table', 'reaction-lab', 'showcase-bcc-poster', 'spectroscopy', 'titration']
        .map(n => 'media/' + n + '.webp'),
];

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
