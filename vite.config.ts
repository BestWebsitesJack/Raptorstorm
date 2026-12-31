import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// about, privacy and terms are plain pages so anyone, including Google, can read them without signing in or running the app.
export default defineConfig({
  plugins: [react()],
  build: { rolldownOptions: { input: ['index.html', 'about.html', 'privacy.html', 'terms.html'] } },
})
