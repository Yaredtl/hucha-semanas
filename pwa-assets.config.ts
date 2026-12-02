import { defineConfig, minimal2023Preset as preset } from '@vite-pwa/assets-generator/config'

// Genera los iconos PNG/ICO a partir de public/logo.svg: `npm run icons`
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...preset,
    maskable: { ...preset.maskable, resizeOptions: { background: '#121A16' } },
    apple: { ...preset.apple, resizeOptions: { background: '#121A16' } },
  },
  images: ['public/logo.svg'],
})
