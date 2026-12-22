import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: './',
  build: {
    rolldownOptions: {
      output: { codeSplitting: { groups: [
        { name:'react', test:/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
        { name:'foods', test:/foods-cn\.json/ }] } },
    },
  },
  plugins: [react(), tailwindcss()],
})
