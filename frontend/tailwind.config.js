/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: {
          green: '#00C853',
          blue: '#0A84FF',
          dark: '#090d16',
          panel: '#111827',
          border: '#1f2937',
        },
      },
    },
  },
  plugins: [],
}
