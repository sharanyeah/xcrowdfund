/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './index.html',
    './*.{tsx,ts,jsx,js}',
    './pages/**/*.{tsx,ts,jsx,js}',
    './components/**/*.{tsx,ts,jsx,js}',
    './services/**/*.{tsx,ts,jsx,js}',
  ],
  theme: {
    extend: {
      colors: {
        cobalt: '#0047FF',
        accent: '#FF3D00',
        surface: '#FBFBFD',
        border: '#E2E2E7',
        ink: '#1D1D1F',
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        serif: ['Playfair Display', 'serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      spacing: {
        '18': '4.5rem',
        '22': '5.5rem',
      },
    },
  },
  plugins: [],
};
