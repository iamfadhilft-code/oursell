import type { Language } from '@/types/pos';
import type { SoftwarePlatformName } from '@/types/downloads';

export interface DownloadsTranslation {
  navStore: string;
  navDownloads: string;
  navHome: string;
  navLogin: string;
  heroTag: string;
  heroTitle: string;
  heroDesc: string;
  primaryCta: string;
  secondaryCta: string;
  detectedPrefix: string;
  recommendedForYou: string;
  switchPlatformHint: string;
  allPlatformsTitle: string;
  allPlatformsSubtitle: string;
  comingSoon: string;
  noReleasePublished: string;
  versionLabel: string;
  channelLabel: string;
  archLabel: string;
  sizeLabel: string;
  releaseDateLabel: string;
  minOsLabel: string;
  checksumLabel: string;
  copyChecksum: string;
  copied: string;
  installStepsTitle: string;
  releaseNotesTitle: string;
  previousVersionsTitle: string;
  filterAllChannels: string;
  stableChannel: string;
  betaChannel: string;
  alphaChannel: string;
  verifyIntegrityTitle: string;
  applePolicyNote: string;
  macNotarizedNote: string;
  pwaInstalledBadge: string;
  pwaInstallReady: string;
  pwaManualHint: string;
  updateAvailableBanner: string;
  updateNowBtn: string;
  platforms: Record<
    SoftwarePlatformName,
    {
      name: string;
      tagline: string;
      cta: string;
      secondaryCta?: string;
      requirements: string;
      steps: string[];
    }
  >;
}

export const DOWNLOADS_TRANSLATIONS: Record<Language, DownloadsTranslation> = {
  en: {
    navStore: 'STORE',
    navDownloads: 'DOWNLOADS',
    navHome: 'HOME',
    navLogin: 'LOGIN',
    heroTag: 'MULTI-PLATFORM SOFTWARE DISTRIBUTION',
    heroTitle: 'OURSELL. Everywhere You Work.',
    heroDesc:
      'Experience smarter business management across desktop, mobile and web. Download OURSELL and manage your business wherever you are.',
    primaryCta: 'Download OURSELL',
    secondaryCta: 'Explore Platforms',
    detectedPrefix: 'OURSELL detected your device.',
    recommendedForYou: 'Recommended for your device',
    switchPlatformHint: 'Select any platform below to view installers and requirements.',
    allPlatformsTitle: 'Choose Your Platform',
    allPlatformsSubtitle:
      'Official, checksum-verified OURSELL applications across desktop, mobile, and installable web.',
    comingSoon: 'Coming Soon',
    noReleasePublished: 'No installer has been published for this platform yet.',
    versionLabel: 'Latest Version',
    channelLabel: 'Channel',
    archLabel: 'Architecture',
    sizeLabel: 'File Size',
    releaseDateLabel: 'Release Date',
    minOsLabel: 'System Requirements',
    checksumLabel: 'SHA-256 Checksum',
    copyChecksum: 'Copy',
    copied: 'Copied',
    installStepsTitle: 'Installation Instructions',
    releaseNotesTitle: 'Release Notes',
    previousVersionsTitle: 'Version History & Releases',
    filterAllChannels: 'All Channels',
    stableChannel: 'Stable',
    betaChannel: 'Beta',
    alphaChannel: 'Alpha',
    verifyIntegrityTitle: 'Verify APK Integrity',
    applePolicyNote:
      'Distributed exclusively via the official Apple App Store and authorized TestFlight beta invitations in accordance with Apple signing policies.',
    macNotarizedNote:
      'Signed with Apple Developer ID and notarized for macOS Gatekeeper.',
    pwaInstalledBadge: 'Installed on this device',
    pwaInstallReady: 'Ready for 1-click browser installation',
    pwaManualHint:
      'Open browser menu → "Install OURSELL" or "Add to Home Screen" (Safari Share menu on iOS).',
    updateAvailableBanner: 'A new version of OURSELL Web App is available.',
    updateNowBtn: 'Update & Reload',
    platforms: {
      windows: {
        name: 'Windows',
        tagline: 'Native Desktop POS & Backoffice for Windows 10 & 11',
        cta: 'Download for Windows',
        secondaryCta: 'Download MSI',
        requirements: 'Windows 10 (64-bit) or Windows 11, 4 GB RAM, 300 MB disk space',
        steps: [
          'Download the official .exe (or .msi) installer.',
          'Optionally verify the SHA-256 checksum in PowerShell (Get-FileHash).',
          'Run the installer and follow the setup wizard.',
          'Sign in with your OURSELL Store credentials.',
        ],
      },
      macos: {
        name: 'macOS',
        tagline: 'Universal Desktop App for Apple Silicon & Intel Macs',
        cta: 'Download for macOS',
        secondaryCta: 'Download PKG',
        requirements: 'macOS 12 Monterey or newer (Apple Silicon M1–M4 & Intel x64)',
        steps: [
          'Download the signed & notarized .dmg (or .pkg) package.',
          'Open the .dmg and drag OURSELL into Applications.',
          'Launch OURSELL from Applications or Spotlight.',
          'Connect to your store workspace.',
        ],
      },
      android: {
        name: 'Android',
        tagline: 'Mobile POS, Inventory & Order Alerts on Android',
        cta: 'Download for Android',
        secondaryCta: 'Get on Google Play',
        requirements: 'Android 8.0 (Oreo) or newer, 2 GB RAM',
        steps: [
          'Install via Google Play Store (recommended) or download the verified APK.',
          'If using direct APK, verify the SHA-256 checksum before installing.',
          'Allow installation from your browser if prompted.',
          'Sign in to start mobile billing and inventory management.',
        ],
      },
      ios: {
        name: 'iOS',
        tagline: 'iPhone & iPad Companion for OURSELL Businesses',
        cta: 'Get on App Store',
        secondaryCta: 'Join TestFlight Beta',
        requirements: 'iOS 15.0 / iPadOS 15.0 or newer',
        steps: [
          'Open the official Apple App Store listing.',
          'For authorized beta testers, use the TestFlight invitation link.',
          'Install OURSELL and sign in with your store account.',
        ],
      },
      pwa: {
        name: 'PWA / Web App',
        tagline: 'Instant Installable Web Application with Offline Shell',
        cta: 'Install Web App',
        requirements: 'Chrome, Edge, Safari, or any modern standards-compliant browser',
        steps: [
          'Click "Install Web App" above (or use your browser address bar icon).',
          'On iOS Safari, tap Share → "Add to Home Screen".',
          'Launch OURSELL directly from your desktop or home screen.',
          'Updates apply automatically in the background.',
        ],
      },
    },
  },
  ml: {
    navStore: 'സ്റ്റോർ',
    navDownloads: 'ഡൗൺലോഡുകൾ',
    navHome: 'ഹോം',
    navLogin: 'ലോഗിൻ',
    heroTag: 'മൾട്ടി-പ്ലാറ്റ്‌ഫോം സോഫ്റ്റ്‌വെയർ വിതരണം',
    heroTitle: 'OURSELL. Everywhere You Work.',
    heroDesc:
      'ഡെസ്ക്ടോപ്പ്, മൊബൈൽ, വെബ് എന്നിവയിലുടനീളം മികച്ച ബിസിനസ്സ് മാനേജ്‌മെന്റ് അനുഭവിക്കൂ. നിങ്ങൾ എവിടെയായിരുന്നാലും OURSELL ഡൗൺലോഡ് ചെയ്ത് ബിസിനസ്സ് നിയന്ത്രിക്കുക.',
    primaryCta: 'Download OURSELL',
    secondaryCta: 'Explore Platforms',
    detectedPrefix: 'OURSELL detected your device.',
    recommendedForYou: 'നിങ്ങളുടെ ഉപകരണത്തിന് അനുയോജ്യമായത്',
    switchPlatformHint: 'ഇൻസ്റ്റാളറുകളും വിവരങ്ങളും കാണാൻ താഴെ നിന്ന് ഏതെങ്കിലും പ്ലാറ്റ്‌ഫോം തിരഞ്ഞെടുക്കുക.',
    allPlatformsTitle: 'നിങ്ങളുടെ പ്ലാറ്റ്‌ഫോം തിരഞ്ഞെടുക്കുക',
    allPlatformsSubtitle:
      'ഡെസ്ക്ടോപ്പ്, മൊബൈൽ, വെബ് എന്നിവയ്ക്കായി പരിശോധിച്ചുറപ്പിച്ച ഔദ്യോഗിക OURSELL ആപ്ലിക്കേഷനുകൾ.',
    comingSoon: 'Coming Soon',
    noReleasePublished: 'ഈ പ്ലാറ്റ്‌ഫോമിനായി ഇതുവരെ ഇൻസ്റ്റാളർ പ്രസിദ്ധീകരിച്ചിട്ടില്ല.',
    versionLabel: 'ഏറ്റവും പുതിയ പതിപ്പ്',
    channelLabel: 'ചാനൽ',
    archLabel: 'ആർക്കിടെക്ചർ',
    sizeLabel: 'ഫയൽ വലുപ്പം',
    releaseDateLabel: 'റിലീസ് തീയതി',
    minOsLabel: 'സിസ്റ്റം ആവശ്യകതകൾ',
    checksumLabel: 'SHA-256 ചെക്ക്സം',
    copyChecksum: 'പകർത്തുക',
    copied: 'പകർത്തി',
    installStepsTitle: 'ഇൻസ്റ്റാളേഷൻ നിർദ്ദേശങ്ങൾ',
    releaseNotesTitle: 'റിലീസ് കുറിപ്പുകൾ',
    previousVersionsTitle: 'പതിപ്പ് ചരിത്രവും റിലീസുകളും',
    filterAllChannels: 'എല്ലാ ചാനലുകളും',
    stableChannel: 'സ്റ്റേബിൾ',
    betaChannel: 'ബീറ്റ',
    alphaChannel: 'ആൽഫ',
    verifyIntegrityTitle: 'APK സുരക്ഷ പരിശോധിക്കുക',
    applePolicyNote:
      'Apple-ന്റെ ഔദ്യോഗിക സൈനിംഗ് നയങ്ങൾക്കനുസരിച്ച് App Store, TestFlight എന്നിവ വഴി മാത്രം ലഭ്യമാണ്.',
    macNotarizedNote: 'Apple Developer ID ഉപയോഗിച്ച് സൈൻ ചെയ്തതും നോട്ടറൈസ് ചെയ്തതുമാണ്.',
    pwaInstalledBadge: 'ഈ ഉപകരണത്തിൽ ഇൻസ്റ്റാൾ ചെയ്തിട്ടുണ്ട്',
    pwaInstallReady: 'ഒറ്റ ക്ലിക്കിൽ ബ്രൗസർ ഇൻസ്റ്റാളേഷൻ തയ്യാറാണ്',
    pwaManualHint:
      'ബ്രൗസർ മെനു തുറന്ന് "Install OURSELL" അല്ലെങ്കിൽ "Add to Home Screen" തിരഞ്ഞെടുക്കുക.',
    updateAvailableBanner: 'OURSELL വെബ് ആപ്പിന്റെ പുതിയ പതിപ്പ് ലഭ്യമാണ്.',
    updateNowBtn: 'അപ്ഡേറ്റ് ചെയ്ത് റീലോഡ് ചെയ്യുക',
    platforms: {
      windows: {
        name: 'Windows',
        tagline: 'Windows 10, 11 എന്നിവയ്ക്കുള്ള നേറ്റീവ് ഡെസ്ക്ടോപ്പ് POS',
        cta: 'Download for Windows',
        secondaryCta: 'MSI ഡൗൺലോഡ്',
        requirements: 'Windows 10 (64-bit) അല്ലെങ്കിൽ Windows 11, 4 GB RAM',
        steps: [
          'ഔദ്യോഗിക .exe (അല്ലെങ്കിൽ .msi) ഇൻസ്റ്റാളർ ഡൗൺലോഡ് ചെയ്യുക.',
          'SHA-256 ചെക്ക്സം പരിശോധിക്കുക.',
          'ഇൻസ്റ്റാളർ പ്രവർത്തിപ്പിച്ച് നിർദ്ദേശങ്ങൾ പാലിക്കുക.',
          'നിങ്ങളുടെ OURSELL സ്റ്റോർ അക്കൗണ്ട് ഉപയോഗിച്ച് ലോഗിൻ ചെയ്യുക.',
        ],
      },
      macos: {
        name: 'macOS',
        tagline: 'Apple Silicon & Intel Mac-കൾക്കുള്ള യൂണിവേഴ്സൽ ആപ്പ്',
        cta: 'Download for macOS',
        secondaryCta: 'PKG ഡൗൺലോഡ്',
        requirements: 'macOS 12 Monterey അല്ലെങ്കിൽ പുതിയത്',
        steps: [
          'സൈൻ ചെയ്ത .dmg (അല്ലെങ്കിൽ .pkg) പാക്കേജ് ഡൗൺലോഡ് ചെയ്യുക.',
          '.dmg തുറന്ന് OURSELL Applications ഫോൾഡറിലേക്ക് മാറ്റുക.',
          'Applications-ൽ നിന്ന് ആപ്പ് തുറക്കുക.',
        ],
      },
      android: {
        name: 'Android',
        tagline: 'Android-ൽ മൊബൈൽ POS, ഇൻവെന്ററി, ഓർഡർ അലേർട്ടുകൾ',
        cta: 'Download for Android',
        secondaryCta: 'Google Play-ൽ നേടുക',
        requirements: 'Android 8.0 അല്ലെങ്കിൽ പുതിയത്, 2 GB RAM',
        steps: [
          'Google Play Store വഴി ഇൻസ്റ്റാൾ ചെയ്യുക അല്ലെങ്കിൽ പരിശോധിച്ച APK ഡൗൺലോഡ് ചെയ്യുക.',
          'APK ആണെങ്കിൽ SHA-256 ചെക്ക്സം ഉറപ്പുവരുത്തുക.',
          'ഇൻസ്റ്റാൾ ചെയ്ത് സ്റ്റോർ അക്കൗണ്ടിൽ ലോഗിൻ ചെയ്യുക.',
        ],
      },
      ios: {
        name: 'iOS',
        tagline: 'iPhone, iPad ഉപയോക്താക്കൾക്കുള്ള OURSELL ആപ്പ്',
        cta: 'Get on App Store',
        secondaryCta: 'TestFlight ബീറ്റ',
        requirements: 'iOS 15.0 / iPadOS 15.0 അല്ലെങ്കിൽ പുതിയത്',
        steps: [
          'ഔദ്യോഗിക Apple App Store പേജ് തുറക്കുക.',
          'ബീറ്റാ ടെസ്റ്റർമാർക്ക് TestFlight ലിങ്ക് ഉപയോഗിക്കാം.',
          'ഇൻസ്റ്റാൾ ചെയ്ത് ലോഗിൻ ചെയ്യുക.',
        ],
      },
      pwa: {
        name: 'PWA / വെബ് ആപ്പ്',
        tagline: 'ഓഫ്‌ലൈൻ പിന്തുണയോടെ ഇൻസ്റ്റാൾ ചെയ്യാവുന്ന വെബ് ആപ്പ്',
        cta: 'Install Web App',
        requirements: 'Chrome, Edge, Safari അല്ലെങ്കിൽ ആധുനിക ബ്രൗസറുകൾ',
        steps: [
          'മുകളിലുള്ള "Install Web App" ബട്ടണിൽ ക്ലിക്ക് ചെയ്യുക.',
          'iOS Safari-യിൽ Share → "Add to Home Screen" തിരഞ്ഞെടുക്കുക.',
          'ഹോം സ്ക്രീനിൽ നിന്ന് നേരിട്ട് ഉപയോഗിക്കുക.',
        ],
      },
    },
  },
  ar: {
    navStore: 'المتجر',
    navDownloads: 'التنزيلات',
    navHome: 'الرئيسية',
    navLogin: 'تسجيل الدخول',
    heroTag: 'توزيع برمجيات متعدد المنصات',
    heroTitle: 'OURSELL. Everywhere You Work.',
    heroDesc:
      'اختبر إدارة أعمال أكثر ذكاءً عبر سطح المكتب والهاتف والويب. قم بتنزيل OURSELL وأدر عملك أينما كنت.',
    primaryCta: 'Download OURSELL',
    secondaryCta: 'Explore Platforms',
    detectedPrefix: 'OURSELL detected your device.',
    recommendedForYou: 'موصى به لجهازك',
    switchPlatformHint: 'اختر أي منصة أدناه لعرض ملفات التثبيت والمتطلبات.',
    allPlatformsTitle: 'اختر منصتك',
    allPlatformsSubtitle:
      'تطبيقات OURSELL الرسمية والموثقة عبر سطح المكتب والهاتف والويب القابل للتثبيت.',
    comingSoon: 'Coming Soon',
    noReleasePublished: 'لم يتم نشر ملف تثبيت لهذه المنصة بعد.',
    versionLabel: 'أحدث إصدار',
    channelLabel: 'القناة',
    archLabel: 'المعمارية',
    sizeLabel: 'حجم الملف',
    releaseDateLabel: 'تاريخ الإصدار',
    minOsLabel: 'متطلبات النظام',
    checksumLabel: 'بصمة SHA-256',
    copyChecksum: 'نسخ',
    copied: 'تم النسخ',
    installStepsTitle: 'تعليمات التثبيت',
    releaseNotesTitle: 'ملاحظات الإصدار',
    previousVersionsTitle: 'سجل الإصدارات والتحديثات',
    filterAllChannels: 'جميع القنوات',
    stableChannel: 'مستقر',
    betaChannel: 'تجريبي (Beta)',
    alphaChannel: 'ألفا (Alpha)',
    verifyIntegrityTitle: 'التحقق من سلامة APK',
    applePolicyNote:
      'يتم التوزيع حصرياً عبر متجر Apple App Store ودعوات TestFlight المصرح بها وفقاً لسياسات التوقيع الرسمية لشركة Apple.',
    macNotarizedNote: 'موقّع بمعرف مطور Apple وموثق لنظام macOS Gatekeeper.',
    pwaInstalledBadge: 'مثبّت على هذا الجهاز',
    pwaInstallReady: 'جاهز للتثبيت بنقرة واحدة من المتصفح',
    pwaManualHint:
      'افتح قائمة المتصفح ← "تثبيت OURSELL" أو "إضافة إلى الشاشة الرئيسية" في Safari.',
    updateAvailableBanner: 'يتوفر إصدار جديد من تطبيق ويب OURSELL.',
    updateNowBtn: 'تحديث وإعادة التحميل',
    platforms: {
      windows: {
        name: 'Windows',
        tagline: 'تطبيق سطح المكتب لنقاط البيع والإدارة لنظام Windows 10 و 11',
        cta: 'Download for Windows',
        secondaryCta: 'تنزيل MSI',
        requirements: 'Windows 10 (64-bit) أو Windows 11، ذاكرة 4 جيجابايت',
        steps: [
          'قم بتنزيل ملف التثبيت الرسمي .exe أو .msi.',
          'تحقق من بصمة SHA-256 اختيارياً عبر PowerShell.',
          'شغّل المثبّت واتبع خطوات الإعداد.',
          'سجّل الدخول بحساب متجرك في OURSELL.',
        ],
      },
      macos: {
        name: 'macOS',
        tagline: 'تطبيق شامل لأجهزة Apple Silicon و Intel Mac',
        cta: 'Download for macOS',
        secondaryCta: 'تنزيل PKG',
        requirements: 'macOS 12 Monterey أو أحدث (Apple Silicon و Intel)',
        steps: [
          'قم بتنزيل حزمة .dmg أو .pkg الموقّعة والموثقة.',
          'افتح الملف واسحب OURSELL إلى مجلد التطبيقات.',
          'شغّل التطبيق وسجّل الدخول لمتجرك.',
        ],
      },
      android: {
        name: 'Android',
        tagline: 'نقاط البيع المتنقلة والمخزون وتنبيهات الطلبات على Android',
        cta: 'Download for Android',
        secondaryCta: 'احصل عليه من Google Play',
        requirements: 'Android 8.0 أو أحدث، ذاكرة 2 جيجابايت',
        steps: [
          'ثبّت التطبيق عبر Google Play Store أو قم بتنزيل ملف APK الموثق.',
          'تحقق من بصمة SHA-256 قبل تثبيت APK.',
          'اسمح بالتثبيت من المتصفح عند الطلب.',
          'سجّل الدخول لبدء الفوترة وإدارة المخزون.',
        ],
      },
      ios: {
        name: 'iOS',
        tagline: 'تطبيق iPhone و iPad لإدارة متاجر OURSELL',
        cta: 'Get on App Store',
        secondaryCta: 'تجربة TestFlight',
        requirements: 'iOS 15.0 / iPadOS 15.0 أو أحدث',
        steps: [
          'افتح صفحة التطبيق الرسمية على Apple App Store.',
          'للمختبرين المصرح لهم، استخدم رابط TestFlight.',
          'ثبّت التطبيق وسجّل الدخول بحساب متجرك.',
        ],
      },
      pwa: {
        name: 'تطبيق الويب (PWA)',
        tagline: 'تطبيق ويب قابل للتثبيت الفوري مع دعم العمل دون اتصال',
        cta: 'Install Web App',
        requirements: 'Chrome أو Edge أو Safari أو أي متصفح حديث',
        steps: [
          'انقر على "Install Web App" أعلاه أو أيقونة التثبيت في شريط العنوان.',
          'على iOS Safari، اختر مشاركة ← "إضافة إلى الشاشة الرئيسية".',
          'شغّل OURSELL مباشرة من سطح المكتب أو الشاشة الرئيسية.',
        ],
      },
    },
  },
};
