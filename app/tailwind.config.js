// Tailwind configuration for Subify.
//
// The app ships a frozen stylesheet (app/tailwind.css) instead of the Play CDN,
// so this file is not loaded at runtime — it is the source of truth for the
// regeneration step described in scripts/build-tailwind.md.
//
// To regenerate after adding new Tailwind classes:
//   1. In app/index.html, swap the tailwind.css <link> for
//        <script src="https://cdn.tailwindcss.com"></script>
//        <script>tailwind.config = { …contents of this file… }</script>
//   2. Load the app, open every modal/view so runtime markup is in the DOM,
//      then copy the generated <style> back into app/tailwind.css.
//   3. Restore the <link>.
window.tailwindConfig = {
  // theme.js toggles a .dark class on <html>. Without this, dark: utilities
  // compile against prefers-color-scheme and ignore the in-app theme switch.
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        // Plus Jakarta Sans is self-hosted (vendor/fonts) with font-display:swap,
        // so the fallbacks below are what people read for the first frame and for
        // the scripts the family does not cover (CJK). A bare `sans-serif` left
        // that to whatever the browser defaults to — usually Times.
        sans: [
          '"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui', '-apple-system',
          '"Segoe UI"', 'Roboto', '"Helvetica Neue"', 'Arial', '"Noto Sans"',
          'sans-serif',
        ],
      },
      colors: {
        brand: {
          purple: '#E5DEFF',
          yellow: '#FFF4C3',
          orange: '#FFDCC2',
          cyan: '#C6F6F6',
          dark: '#0f172a',
        },
      },
      boxShadow: {
        soft: '0 4px 20px -2px rgba(0, 0, 0, 0.05)',
        card: '0 0 0 1px rgba(0,0,0,0.03), 0 2px 8px rgba(0,0,0,0.04)',
        glow: '0 0 20px rgba(99, 102, 241, 0.5)',
      },
      animation: {
        'fade-in': 'fadeIn 0.3s ease-out forwards',
        'slide-up': 'slideUp 0.4s ease-out forwards',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(20px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
};
