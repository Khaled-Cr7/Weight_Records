/** @type {import('tailwindcss').Config} */
module.exports = {
  // NOTE: Update this to include the paths to all files that contain Nativewind classes.
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./components/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
        colors: {
          primary: '#dfe7ea',
          secondary: '#344c66',
          // Theme colours (light and dark): bg-th-card, text-th-muted... values come from lib/theme.ts
          th: Object.fromEntries(
            Object.keys(require('./constants/palette.json').tokens).map((name) => [name, `rgb(var(--th-${name}) / <alpha-value>)`])
          ),
        },
    },
  },
  plugins: [],
}