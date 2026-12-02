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
        carbon: {
          canvas: "#05080B",
          panel: "#0B1116",
          inset: "#070C10",
          elevated: "#101820",
          hover: "#15202B",
        },
        mission: {
          bg: "#05080B",
          card: "#0B1116",
          elevated: "#101820",
          border: "#1E293B",
        },
      },
      fontFamily: {
        display: ["Space Grotesk", "Inter", "system-ui", "-apple-system", "sans-serif"],
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
