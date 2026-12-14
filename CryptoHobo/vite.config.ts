import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          const publicDownloads = path.resolve(import.meta.dirname, 'public/downloads');
          const distDownloads = path.resolve(distDir, 'downloads');
          if (fs.existsSync(distDir) && fs.existsSync(publicDownloads)) {
            fs.cpSync(publicDownloads, distDownloads, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'downloads-utf8-headers',
        configureServer(server) {
          server.middlewares.use('/downloads', (req, res, next) => {
            const urlPath = (req.url || '').split('?')[0];
            const filePath = path.resolve(import.meta.dirname, 'public/downloads', urlPath.replace(/^\/+/, ''));
            res.setHeader('Access-Control-Allow-Origin', '*');
            if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
              if (urlPath.endsWith('.txt') || urlPath.endsWith('.html')) {
                res.setHeader('Content-Type', urlPath.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8');
                res.end(fs.readFileSync(filePath));
                return;
              } else if (urlPath.endsWith('.zip')) {
                const filename = path.basename(filePath);
                const stat = fs.statSync(filePath);
                res.setHeader('Content-Type', 'application/zip');
                res.setHeader('Content-Length', String(stat.size));
                res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
                fs.createReadStream(filePath).pipe(res);
                return;
              } else if (urlPath.endsWith('.xml')) {
                const filename = path.basename(filePath);
                res.setHeader('Content-Type', 'application/xml; charset=utf-8');
                res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
                res.end(fs.readFileSync(filePath));
                return;
              }
            }
            next();
          });
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react-vendor',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 20,
              },
              {
                name: 'icons-vendor',
                test: /node_modules[\\/]lucide-react[\\/]/,
                priority: 10,
              },
              {
                name: 'motion-vendor',
                test: /node_modules[\\/](motion|framer-motion)[\\/]/,
                priority: 15,
              },
            ],
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
