import type { MetadataRoute } from 'next';

/**
 * PWA manifest — makes Marginia installable on phones and desktops so readers
 * can open the app-like shell offline and continue reading saved articles.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Marginia — 万物皆可批注',
    short_name: 'Marginia',
    description: '阅读、高亮、批注、讨论 — 让知识流动起来',
    id: '/',
    start_url: '/discover',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#1c5151',
    orientation: 'portrait-primary',
    lang: 'zh-CN',
    categories: ['education', 'books', 'productivity'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      { src: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  };
}
