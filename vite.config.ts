import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

const ZIP_NAME = 'bengaluru-rickshaw-simulator-android.zip'

export default defineConfig({
  plugins: [
    react(),
    tailwind(),
    {
      name: 'download-android-zip',
      configureServer(server) {
        server.middlewares.use(`/${ZIP_NAME}`, (req, res) => {
          const zipPath = path.resolve(process.cwd(), ZIP_NAME)
          if (!fs.existsSync(zipPath)) {
            res.statusCode = 404
            res.end('ZIP file not found')
            return
          }
          const stat = fs.statSync(zipPath)
          res.setHeader('Content-Type', 'application/zip')
          res.setHeader('Content-Length', stat.size)
          res.setHeader('Content-Disposition', `attachment; filename="${ZIP_NAME}"`)
          if (req.method === 'HEAD') {
            res.end()
            return
          }
          fs.createReadStream(zipPath).pipe(res)
        })
      },
    },
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          r3f: ['@react-three/fiber', '@react-three/drei'],
          react: ['react', 'react-dom'],
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    watch: {
      ignored: ['**/android/**', '**/dist/**', `**/${ZIP_NAME}`],
    },
  },
})
