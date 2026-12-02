import { createHash } from 'node:crypto'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Content-Security-Policy como <meta>, SOLO en el build (y por tanto en `preview`).
 * En `dev` Vite inyecta estilos y el runtime de React Refresh en linea, incompatibles
 * con una politica estricta; en produccion todo sale de archivos propios.
 * Los <style> en linea de index.html se autorizan por hash, calculado sobre el HTML final.
 */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'hucha:csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const inlineScript = /<script\b(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/i.exec(html)
        if (inlineScript) {
          throw new Error(`CSP: hay un <script> en linea en index.html que script-src 'self' bloquearia: ${inlineScript[0].slice(0, 80)}`)
        }
        const styleHashes = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(
          (m) => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`,
        )
        const csp = [
          "default-src 'self'",
          "script-src 'self'",
          ["style-src 'self'", ...styleHashes].join(' '),
          "img-src 'self' data: blob:",
          "font-src 'self'",
          "connect-src 'self'",
          "worker-src 'self'",
          "manifest-src 'self'",
          "object-src 'none'",
          "base-uri 'none'",
          "form-action 'none'",
        ].join('; ')
        const meta = `<meta http-equiv="Content-Security-Policy" content="${csp}" />`
        // Justo tras <meta charset>: debe ir antes de cualquier recurso que regule.
        const withMeta = html.replace(/(<meta charset="[^"]*"\s*\/?>)/i, `$1\n    ${meta}`)
        if (withMeta === html) throw new Error('CSP: no se encontro <meta charset> en index.html')
        return withMeta
      },
    },
  }
}

/**
 * Ruta publica en GitHub Pages: https://yaredtl.github.io/hucha-semanas/
 * Se usa tambien en dev para que las rutas se comporten igual en local y en produccion.
 */
const BASE = '/hucha-semanas/'

// https://vite.dev/config/
export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    contentSecurityPolicy(),
    VitePWA({
      // "prompt": la version nueva espera a que la persona pulse "Actualizar" (ver src/state/pwa.ts).
      registerType: 'prompt',
      // El registro lo hace la app con virtual:pwa-register; nada de scripts inyectados.
      injectRegister: false,
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'logo.svg'],
      manifest: {
        // Identidad estable de la app instalada (no cambia aunque cambie start_url).
        id: BASE,
        name: 'Hucha de Semanas',
        short_name: 'Hucha',
        description: 'Gastos, ingresos y reto de ahorro de 20 semanas.',
        lang: 'es',
        dir: 'ltr',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#121A16',
        theme_color: '#121A16',
        categories: ['finance', 'productivity'],
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Todo lo necesario para funcionar sin conexion, incluida la libreria de Excel (carga diferida) y las fuentes.
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,ico}'],
        navigateFallback: `${BASE}index.html`,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
