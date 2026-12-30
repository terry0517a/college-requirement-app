import type { MetadataRoute } from 'next'
import zh from '@/i18n/zh.json'

// 'browser': added to a home screen, the site opens in the browser, with its back button.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: zh.site.name,
    short_name: zh.site.name,
    description: zh.site.description,
    lang: 'zh-Hant-TW',
    start_url: '/',
    display: 'browser',
    background_color: '#faf8f2',
    theme_color: '#faf8f2',
    icons: [
      { src: '/icon1.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon2.png', sizes: '512x512', type: 'image/png' },
    ],
  }
}
