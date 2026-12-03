import { PublicStoreCategory, StoreType } from './pos';

export interface StoreThemeConfig {
  paletteName: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
  heroBackgroundColor: string;
  buttonColor: string;
  textColor: string;
  navColor: string;
  cardAccentColor: string;
  surfaceColor: string;
}

export interface PromoBannerItem {
  id: string;
  title: string;
  subtitle: string;
  badge?: string;
  imageUrl?: string;
  ctaText?: string;
  linkedProductId?: string;
}

export interface StoreCustomizationConfig {
  storeName: string;
  tagline: string;
  logoUrl: string;
  coverImageUrl: string;
  theme: StoreThemeConfig;
  hero: {
    heading: string;
    highlightWords: string;
    description: string;
    ctaText: string;
    heroImageUrl: string;
  };
  bestDelivered: {
    enabled: boolean;
    heading: string;
    highlightWord: string;
    subtitle: string;
    productIds: string[];
  };
  regularMenu: {
    enabled: boolean;
    heading: string;
    highlightWord: string;
    subtitle: string;
    seeAllText: string;
    productIds: string[];
  };
  promotionalBanners: {
    enabled: boolean;
    banners: PromoBannerItem[];
  };
  aboutUs: {
    heading: string;
    content: string;
    imageUrl: string;
    phone: string;
    email: string;
    address: string;
  };
}

export interface StoreSettingsConfig {
  paymentMode: 'BEFORE_PAY' | 'AFTER_PAY';
  liveCartLabel: string;
  liveCartMessage: string;
  liveCartEtaMinutes: number;
  pickLabel: string;
  pickMessage: string;
  pickEtaMinutes: number;
  openingHours: {
    mon_fri?: string;
    sat_sun?: string;
  };
}

export interface StoreTableInfo {
  id: string;
  tableNumber: string;
  tableName: string;
  capacity: number;
  status: 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'INACTIVE';
  publicToken?: string;
  activeOrders?: Array<{
    id: string;
    orderNumber: string;
    orderStatus: string;
    paymentStatus: string;
    grandTotal: number;
    createdAt: string;
  }>;
}

export interface StorefrontProduct {
  id: string;
  title: string;
  description: string;
  category: string;
  sellingPrice: number;
  mrp: number;
  taxRate: number;
  stock: number;
  unit: string;
  image: string;
  isFeatured: boolean;
  displayOrder: number;
}

export interface StorefrontPromotion {
  id: string;
  code: string;
  title: string;
  promoType: string;
  discountValue: number;
  minCartValue: number;
}

export interface StorefrontPayload {
  found: boolean;
  error?: string;
  store: {
    id: string;
    slug: string;
    name: string;
    logoUrl?: string;
    coverImageUrl?: string;
    category: PublicStoreCategory | string;
    storeType: StoreType;
    shortDescription: string;
    currency: string;
    taxRateDefault: number;
    contactPhone: string;
    contactEmail: string;
    publicQrToken?: string;
  };
  settings: StoreSettingsConfig;
  customization: Partial<StoreCustomizationConfig>;
  products: StorefrontProduct[];
  tables: StoreTableInfo[];
  promotions: StorefrontPromotion[];
}

export type CustomerOrderStatus =
  | 'PENDING_PAYMENT'
  | 'PAID'
  | 'PENDING'
  | 'PREPARING'
  | 'READY'
  | 'READY_FOR_PAYMENT'
  | 'COMPLETED'
  | 'CANCELLED';

export interface CustomerOrderItem {
  id: string;
  productId: string | null;
  title: string;
  image?: string;
  barcode?: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  taxRate: number;
  lineTotal: number;
  addedBy?: string;
}

export interface CustomerOrderRecord {
  id: string;
  orderNumber: string;
  guestSessionToken?: string;
  storeCategory: string;
  orderChannel: 'STOREFRONT' | 'TABLE_QR' | 'KIOSK' | 'POS';
  tableId?: string | null;
  tableNumber?: string | null;
  fulfilmentMethod: 'DINE_IN' | 'LIVE_CART' | 'PICK';
  customerName?: string | null;
  customerPhone?: string | null;
  paymentMode: 'BEFORE_PAY' | 'AFTER_PAY';
  paymentStatus: 'UNPAID' | 'PAID' | 'REFUNDED';
  orderStatus: CustomerOrderStatus;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  grandTotal: number;
  appliedPromoCode?: string | null;
  notes?: string | null;
  paidAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  items: CustomerOrderItem[];
  payments?: Array<{
    id: string;
    paymentMethod: string;
    amount: number;
    cashTendered?: number | null;
    changeDue?: number | null;
    referenceId?: string | null;
    status: string;
    processedBy?: string;
    createdAt: string;
  }>;
  alarms?: Array<{
    id: string;
    message: string;
    deliveryStatus: string;
    triggeredBy?: string;
    createdAt: string;
    acknowledgedAt?: string | null;
  }>;
  statusHistory?: Array<{
    id: string;
    fromStatus?: string | null;
    toStatus: string;
    fromPaymentStatus?: string | null;
    toPaymentStatus?: string | null;
    actor: string;
    actorRole: string;
    notes?: string | null;
    createdAt: string;
  }>;
}

export const FOOD_DASH_DEFAULT_THEME: StoreThemeConfig = {
  paletteName: 'Food Dash Classic',
  primaryColor: '#FF6B1A',
  secondaryColor: '#FFF0E5',
  accentColor: '#FF6B1A',
  backgroundColor: '#FFFFFF',
  heroBackgroundColor: '#FFF0E5',
  buttonColor: '#FF6B1A',
  textColor: '#1F1F1F',
  navColor: '#1F1F1F',
  cardAccentColor: '#FF6B1A',
  surfaceColor: '#FFF4EC',
};

export const THEME_PRESET_PALETTES: Array<{ name: string; theme: StoreThemeConfig }> = [
  {
    name: 'Food Dash Classic',
    theme: FOOD_DASH_DEFAULT_THEME,
  },
  {
    name: 'Ocean Breeze',
    theme: {
      paletteName: 'Ocean Breeze',
      primaryColor: '#0284C7',
      secondaryColor: '#E0F2FE',
      accentColor: '#0EA5E9',
      backgroundColor: '#FFFFFF',
      heroBackgroundColor: '#EFF6FF',
      buttonColor: '#0284C7',
      textColor: '#0F172A',
      navColor: '#0F172A',
      cardAccentColor: '#0284C7',
      surfaceColor: '#F0F9FF',
    },
  },
  {
    name: 'Matcha Emerald',
    theme: {
      paletteName: 'Matcha Emerald',
      primaryColor: '#059669',
      secondaryColor: '#ECFDF5',
      accentColor: '#10B981',
      backgroundColor: '#FFFFFF',
      heroBackgroundColor: '#ECFDF5',
      buttonColor: '#059669',
      textColor: '#14261C',
      navColor: '#14261C',
      cardAccentColor: '#059669',
      surfaceColor: '#F0FDF4',
    },
  },
  {
    name: 'Royal Berry',
    theme: {
      paletteName: 'Royal Berry',
      primaryColor: '#E11D48',
      secondaryColor: '#FFE4E6',
      accentColor: '#F43F5E',
      backgroundColor: '#FFFFFF',
      heroBackgroundColor: '#FFF1F2',
      buttonColor: '#E11D48',
      textColor: '#1F1215',
      navColor: '#1F1215',
      cardAccentColor: '#E11D48',
      surfaceColor: '#FFF5F6',
    },
  },
  {
    name: 'Saffron Gold',
    theme: {
      paletteName: 'Saffron Gold',
      primaryColor: '#D97706',
      secondaryColor: '#FEF3C7',
      accentColor: '#F59E0B',
      backgroundColor: '#FFFFFF',
      heroBackgroundColor: '#FFFBEB',
      buttonColor: '#D97706',
      textColor: '#1F1A14',
      navColor: '#1F1A14',
      cardAccentColor: '#D97706',
      surfaceColor: '#FEF9EE',
    },
  },
];

export function resolveCustomizationWithDefaults(
  store: {
    name: string;
    logoUrl?: string;
    coverImageUrl?: string;
    shortDescription?: string;
    storeType?: string;
    contactPhone?: string;
    contactEmail?: string;
  },
  raw?: Partial<StoreCustomizationConfig> | null
): StoreCustomizationConfig {
  const isFood = store.storeType === 'FOOD';
  const r = raw || {};
  return {
    storeName: r.storeName || store.name || 'Oursell Store',
    tagline: r.tagline || store.shortDescription || 'Fresh quality products delivered fast.',
    logoUrl: r.logoUrl ?? store.logoUrl ?? '',
    coverImageUrl: r.coverImageUrl ?? store.coverImageUrl ?? '',
    theme: {
      ...FOOD_DASH_DEFAULT_THEME,
      ...(r.theme || {}),
    },
    hero: {
      heading:
        r.hero?.heading ||
        (isFood
          ? 'Quick and Tasty Food Delivered with a Dash of Speed'
          : 'Fresh and Quality Groceries Delivered with a Dash of Speed'),
      highlightWords: r.hero?.highlightWords ?? 'Tasty,Food Delivered,Dash,Fresh,Groceries',
      description:
        r.hero?.description ||
        store.shortDescription ||
        'Experience fresh quality selections prepared and packed carefully for your table or doorstep.',
      ctaText: r.hero?.ctaText || 'Order Now',
      heroImageUrl: r.hero?.heroImageUrl || '',
    },
    bestDelivered: {
      enabled: r.bestDelivered?.enabled ?? true,
      heading: r.bestDelivered?.heading || 'Our Best Delivered',
      highlightWord: r.bestDelivered?.highlightWord ?? 'Best Delivered',
      subtitle:
        r.bestDelivered?.subtitle ||
        "It's Not Just About Bringing You Good Quality, We Deliver You Experience",
      productIds: Array.isArray(r.bestDelivered?.productIds) ? r.bestDelivered.productIds : [],
    },
    regularMenu: {
      enabled: r.regularMenu?.enabled ?? true,
      heading: r.regularMenu?.heading || 'Our Regular Menu',
      highlightWord: r.regularMenu?.highlightWord ?? 'Regular',
      subtitle:
        r.regularMenu?.subtitle ||
        'There Are Our Regular Menus. You Can Order Anything You Like.',
      seeAllText: r.regularMenu?.seeAllText || 'See All',
      productIds: Array.isArray(r.regularMenu?.productIds) ? r.regularMenu.productIds : [],
    },
    promotionalBanners: {
      enabled: r.promotionalBanners?.enabled ?? false,
      banners: Array.isArray(r.promotionalBanners?.banners) ? r.promotionalBanners.banners : [],
    },
    aboutUs: {
      heading: r.aboutUs?.heading || 'About Us',
      content:
        r.aboutUs?.content ||
        `Welcome to ${store.name}. We are dedicated to providing fresh, authentic items and fast service.`,
      imageUrl: r.aboutUs?.imageUrl || '',
      phone: r.aboutUs?.phone || store.contactPhone || '',
      email: r.aboutUs?.email || store.contactEmail || '',
      address: r.aboutUs?.address || '',
    },
  };
}
