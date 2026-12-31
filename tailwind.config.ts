import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-montserrat)', 'Montserrat', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        display: ['var(--font-montserrat)', 'Montserrat', 'sans-serif'],
      },
      colors: {
        obsidian: {
          900: "#080B12",
          800: "#0D111D",
          700: "#131828",
        },
        cyber: {
          900: "#0F172A",
          800: "#1E293B",
          700: "#334155",
        },
        oursell: {
          50: "#E9F8F0",
          100: "#D1F2E1",
          200: "#A8E5C6",
          500: "#25A56A",
          600: "#1B8754",
          700: "#156E44",
          900: "#172033",
        },
        brand: {
          50: "#E9F8F0",
          100: "#D1F2E1",
          500: "#25A56A",
          600: "#1B8754",
          700: "#156E44",
        },
        tealbrand: {
          50: "#E9F8F0",
          500: "#25A56A",
          600: "#1B8754",
          700: "#156E44",
        },
        warm: {
          cream: "#FAF3E6",
          alt: "#FFF8ED",
          surface: "#F5EFE4",
          border: "#E9E0D3",
          ink: "#24212C",
          muted: "#77716C",
        },
        editorial: {
          purple: "#6941E8",
          yellow: "#FFD84D",
          green: "#25A56A",
          greenHover: "#1B8754",
        },
      },
      borderRadius: {
        'control': '8px',
        'input': '11px',
        'card': '14px',
        'panel': '18px',
        'modal': '20px',
      },
      boxShadow: {
        'saas-xs': '0 2px 8px rgba(20, 35, 60, 0.04)',
        'saas-sm': '0 2px 10px rgba(20, 35, 60, 0.05)',
        'saas-md': '0 8px 30px rgba(20, 35, 60, 0.07)',
        'saas-lg': '0 14px 40px rgba(20, 35, 60, 0.10)',
        'warm-card': '0 10px 28px -8px rgba(93, 77, 63, 0.12), 0 2px 8px rgba(20, 35, 60, 0.04)',
        'primary-glow': '0 6px 18px -4px rgba(37, 165, 106, 0.34)',
        'purple-glow': '0 6px 18px -4px rgba(105, 65, 232, 0.25)',
      },
    },
  },
  plugins: [],
};

export default config;
