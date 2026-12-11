/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        navy: "#0f1e36",
        gold: "#f4b41a",
        canvas: "#f4f6f9",
      },
      fontFamily: {
        sans: ["Inter", "Arial", "sans-serif"],
      },
      boxShadow: {
        card: "0 3px 12px rgba(21, 38, 67, 0.08)",
      },
    },
  },
  plugins: [],
};
