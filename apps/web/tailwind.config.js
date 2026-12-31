/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'var(--bg-canvas)',
        surface: 'var(--bg-surface)',
        elevated: 'var(--bg-elevated)',
        border: 'var(--border-subtle)',
        primary: 'var(--text-primary)',
        secondary: 'var(--text-secondary)',
        accent: 'var(--accent-primary)',
        'accent-ink': 'var(--accent-ink)',
        answered: 'var(--status-answered)',
        warning: 'var(--status-warning)',
        danger: 'var(--status-danger)',
      },
      fontFamily: {
        sans: ['"Noto Sans"', '"Noto Sans Ethiopic"', 'system-ui', 'sans-serif'],
        serif: ['"Noto Serif"', '"Noto Serif Ethiopic"', 'Georgia', 'Cambria', 'serif'],
      },
    },
  },
  plugins: [],
};
