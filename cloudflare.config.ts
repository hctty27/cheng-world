// Deploy the Vite build as an assets-only Worker.
export default {
  worker: {
    name: 'cheng-world',
    compatibilityDate: '2026-12-15',
    domains: ['hcsi.cc'],
    workersDev: true,
    // Keep branch Preview URLs available; Cloudflare Access protects previews only.
    previewUrls: true,
  },
}
