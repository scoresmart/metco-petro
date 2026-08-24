import type { Config } from 'tailwindcss';

export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      spacing: { '4.5': '1.125rem' },
      colors: {
        ink: {
          950: '#0a0c10',
          900: '#11141b',
          850: '#171b24',
          800: '#1e2430',
          700: '#2b3342',
          600: '#3d485c',
          400: '#7b8798',
          300: '#a4aebd',
        },
        flame: {
          400: '#ffb547',
          500: '#f59120',
          600: '#d97406',
        },
      },
      fontFamily: {
        sans: ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
} satisfies Config;
