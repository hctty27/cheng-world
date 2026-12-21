// Deploy the Vite build as an assets-only Worker.
export default {
  worker: {
    name: 'cheng-world',
    compatibilityDate: '2026-12-15',
    // cw.hcsi.cc is a proxied Tunnel DNS record, with a zone Worker route for static assets.
    // Do not bind it as a Worker custom domain: /api and /admin must reach the Tunnel.
    domains: [],
    workersDev: false,
    // Keep the registered production hostname as the only public entry point.
    previewUrls: false,
  },
}
