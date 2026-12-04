import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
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
          50: "#EEF5FF",
          100: "#DCEAFF",
          200: "#BDD7FF",
          500: "#1769E8",
          600: "#1358C7",
          700: "#0F47A6",
          900: "#0B1220",
        },
        brand: {
          50: "#EEF5FF",
          100: "#DCEAFF",
          500: "#1769E8",
          600: "#1358C7",
          700: "#0F47A6",
        },
        tealbrand: {
          50: "#EEF5FF",
          500: "#1769E8",
          600: "#1358C7",
          700: "#0F47A6",
        },
      },
      boxShadow: {
        'saas-xs': '0 1px 2px rgba(15, 23, 42, 0.04)',
        'saas-sm': '0 1px 3px rgba(15, 23, 42, 0.06), 0 1px 2px rgba(15, 23, 42, 0.04)',
        'saas-md': '0 4px 12px -2px rgba(15, 23, 42, 0.07), 0 2px 4px -2px rgba(15, 23, 42, 0.04)',
        'saas-lg': '0 12px 28px -4px rgba(15, 23, 42, 0.10), 0 4px 10px -2px rgba(15, 23, 42, 0.05)',
        'primary-glow': '0 6px 18px -4px rgba(23, 105, 232, 0.35)',
      },
    },
  },
  plugins: [],
};

export default config;
