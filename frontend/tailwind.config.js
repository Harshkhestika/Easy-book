/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          primary: '#2563EB',
          dark: '#1D4ED8',
          navy: '#0F1F3D'
        },
        erp: {
          navy: '#101827',
          deep: '#17243A',
          teal: '#12B8A6',
          gold: '#D6B46A',
          ivory: '#F7F8FA',
          slate: '#64748B'
        }
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Manrope', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif']
      }
    }
  },
  plugins: []
};
