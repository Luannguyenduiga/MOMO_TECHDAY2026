/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Tokens taken from the Figma file
        lav: '#f0eaf8', // header / status bar background
        ink: '#30283e', // primary text, dark bars
        brand: '#69518f', // primary purple buttons
        mauve: '#8e7ab5', // secondary purple (balance card)
        muted: '#71697f', // secondary text
        soft: '#f8f6fb', // list item background
        line: '#ebe6f0', // borders
        blush: '#fbeaf2', // risk / warning background
        danger: '#b3424d', // risk text
        ok: '#28745d', // positive text
        amber: '#fff4de',
        'amber-ink': '#8c6428',
      },
      fontFamily: {
        app: ['"Be Vietnam Pro"', 'sans-serif'],
      },
      borderRadius: {
        phone: '25px',
      },
    },
  },
  plugins: [],
};
