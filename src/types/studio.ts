export interface MenuDishItem {
  id: string;
  title: string;
  category: string;
  price: number;
  unit: string;
  description: string;
  isVeg?: boolean;
  image?: string;
  stock: number;
  selected: boolean;
  addedToInventory?: boolean;
}

export interface SavedMenuCollection {
  id: string;
  brandId: string;
  name: string;
  subtitle: string;
  items: MenuDishItem[];
  sourceImageName?: string;
  createdAt: string;
  updatedAt: string;
}

export type DesignDocType = 'MENU' | 'POSTER' | 'NOTICE' | 'OFFER';
export type DesignSizeId = 'A4_PORTRAIT' | 'A4_LANDSCAPE' | 'STORY_9_16' | 'SQUARE_1_1' | 'NOTICE_BANNER';
export type DesignThemeId = 'WARM_EMERALD' | 'ROYAL_DARK' | 'CREAM_CLASSIC' | 'FESTIVE_GOLD' | 'SPICE_CORAL';

export interface DesignDocument {
  id: string;
  brandId: string;
  docType: DesignDocType;
  sizeId: DesignSizeId;
  themeId: DesignThemeId;
  headline: string;
  subheadline: string;
  storeName: string;
  badgeText: string;
  footerText: string;
  contactInfo: string;
  showPrices: boolean;
  showImages: boolean;
  showDescriptions: boolean;
  items: MenuDishItem[];
  updatedAt: string;
}

export const DESIGN_THEMES: Record<
  DesignThemeId,
  {
    id: DesignThemeId;
    name: string;
    bg: string;
    surface: string;
    accent: string;
    accentSoft: string;
    text: string;
    muted: string;
    border: string;
    badgeBg: string;
    badgeText: string;
  }
> = {
  WARM_EMERALD: {
    id: 'WARM_EMERALD',
    name: 'OURSELL Emerald',
    bg: '#FAF3E6',
    surface: '#FFFFFF',
    accent: '#25A56A',
    accentSoft: '#E9F8F0',
    text: '#24212C',
    muted: '#6B655F',
    border: '#E9E0D3',
    badgeBg: '#FFF3BF',
    badgeText: '#6E5200',
  },
  ROYAL_DARK: {
    id: 'ROYAL_DARK',
    name: 'Midnight Gold',
    bg: '#141720',
    surface: '#1F2433',
    accent: '#F5C451',
    accentSoft: '#2E2A1E',
    text: '#F8F9FC',
    muted: '#A8B0C2',
    border: '#2E3548',
    badgeBg: '#F5C451',
    badgeText: '#141720',
  },
  CREAM_CLASSIC: {
    id: 'CREAM_CLASSIC',
    name: 'Bistro Cream',
    bg: '#FFFBF2',
    surface: '#FFFFFF',
    accent: '#7C4A27',
    accentSoft: '#F6ECE2',
    text: '#2C2118',
    muted: '#7B695B',
    border: '#E6D6C5',
    badgeBg: '#7C4A27',
    badgeText: '#FFFFFF',
  },
  FESTIVE_GOLD: {
    id: 'FESTIVE_GOLD',
    name: 'Festive Glow',
    bg: '#FFF7DF',
    surface: '#FFFFFF',
    accent: '#C97B00',
    accentSoft: '#FFF0C2',
    text: '#2B210B',
    muted: '#76613A',
    border: '#F0D999',
    badgeBg: '#24212C',
    badgeText: '#FFD84D',
  },
  SPICE_CORAL: {
    id: 'SPICE_CORAL',
    name: 'Fresh Spice',
    bg: '#FFF5F2',
    surface: '#FFFFFF',
    accent: '#D94F30',
    accentSoft: '#FDE8E2',
    text: '#2B1814',
    muted: '#7E5E57',
    border: '#F2CFC6',
    badgeBg: '#25A56A',
    badgeText: '#FFFFFF',
  },
};

export const DESIGN_SIZES: Record<
  DesignSizeId,
  { id: DesignSizeId; label: string; width: number; height: number; ratioLabel: string }
> = {
  A4_PORTRAIT: { id: 'A4_PORTRAIT', label: 'A4 Portrait', width: 1240, height: 1754, ratioLabel: 'A4' },
  A4_LANDSCAPE: { id: 'A4_LANDSCAPE', label: 'A4 Landscape', width: 1754, height: 1240, ratioLabel: 'A4 Wide' },
  STORY_9_16: { id: 'STORY_9_16', label: 'Story / Reel', width: 1080, height: 1920, ratioLabel: '9:16' },
  SQUARE_1_1: { id: 'SQUARE_1_1', label: 'Square Post', width: 1080, height: 1080, ratioLabel: '1:1' },
  NOTICE_BANNER: { id: 'NOTICE_BANNER', label: 'Notice Banner', width: 1600, height: 900, ratioLabel: '16:9' },
};

export function loadSavedMenus(brandId: string): SavedMenuCollection[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`oursell_menus_v1:${brandId || 'default'}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveMenus(brandId: string, menus: SavedMenuCollection[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`oursell_menus_v1:${brandId || 'default'}`, JSON.stringify(menus.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedDesigns(brandId: string): DesignDocument[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`oursell_designs_v1:${brandId || 'default'}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDesigns(brandId: string, docs: DesignDocument[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`oursell_designs_v1:${brandId || 'default'}`, JSON.stringify(docs.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Generates a crisp, offline-safe SVG data URL food/product placeholder thumbnail
 * matching the item category & OURSELL warm emerald theme.
 */
export function buildDishPlaceholderImage(title: string, category: string): string {
  const initials = (title || 'Item')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');
  const palette = [
    ['#E9F8F0', '#156E44'],
    ['#FFF3BF', '#6E5200'],
    ['#FDE8E2', '#B53B20'],
    ['#EEF2FF', '#3730A3'],
    ['#F5EFE4', '#6E4C2B'],
  ];
  let hash = 0;
  const seed = `${category}:${title}`;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) % palette.length;
  const [bg, fg] = palette[Math.abs(hash)];
  const safeLabel = (initials || 'IT').replace(/[<>&"']/g, '');
  const safeCat = (category || 'MENU').slice(0, 12).toUpperCase().replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">
    <rect width="240" height="240" rx="28" fill="${bg}"/>
    <circle cx="120" cy="108" r="56" fill="#FFFFFF" opacity="0.72"/>
    <text x="120" y="122" font-family="system-ui, -apple-system, sans-serif" font-size="42" font-weight="800" fill="${fg}" text-anchor="middle">${safeLabel}</text>
    <text x="120" y="198" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="700" fill="${fg}" opacity="0.82" text-anchor="middle">${safeCat}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
