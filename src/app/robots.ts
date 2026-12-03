import type { MetadataRoute } from 'next';

const BASE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://oursell.vercel.app').replace(/\/$/, '');

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/backoffice/', '/pos/', '/devcore/', '/api/', '/communication/'],
    },
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
