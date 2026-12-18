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
      // Copies only unbundled root-relative image URLs ("/src/assets/images/avatar_*.webp")
      // referenced as string literals in src/core/donate.ts so Vite-bundled images are not duplicated in dist/APK.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcImages = path.resolve(import.meta.dirname, 'src/assets/images');
          const distImages = path.resolve(distDir, 'src/assets/images');
          if (fs.existsSync(distDir) && fs.existsSync(srcImages)) {
            fs.mkdirSync(distImages, {recursive: true});
            for (const file of fs.readdirSync(srcImages)) {
              if (file.startsWith('avatar_') && file.endsWith('.webp')) {
                fs.copyFileSync(path.join(srcImages, file), path.join(distImages, file));
              }
            }
          }
          const distDownloads = path.resolve(distDir, 'downloads');
          if (fs.existsSync(distDownloads)) {
            fs.rmSync(distDownloads, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'downloads-utf8-headers',
        configureServer(server) {
          server.middlewares.use('/downloads', (req, res, next) => {
            if (req.method === 'OPTIONS') {
              res.statusCode = 204;
              res.setHeader('Access-Control-Allow-Origin', '*');
              res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
              res.end();
              return;
            }
            if (req.method !== 'GET' && req.method !== 'HEAD') {
              next();
              return;
            }
            const urlPath = (req.url || '').split('?')[0];
            const downloadsRoot = path.resolve(import.meta.dirname, 'public/downloads');
            const filePath = path.resolve(downloadsRoot, urlPath.replace(/^\/+/, ''));
            if (!filePath.startsWith(downloadsRoot + path.sep) && filePath !== downloadsRoot) {
              next();
              return;
            }
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
              const stat = fs.statSync(filePath);
              if (urlPath.endsWith('.txt') || urlPath.endsWith('.html') || urlPath.endsWith('.sql')) {
                res.setHeader('Content-Type', urlPath.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8');
                res.setHeader('Content-Length', String(stat.size));
                if (req.method === 'HEAD') {
                  res.end();
                  return;
                }
                res.end(fs.readFileSync(filePath));
                return;
              } else if (urlPath.endsWith('.zip')) {
                const filename = path.basename(filePath);
                res.setHeader('Content-Type', 'application/zip');
                res.setHeader('Content-Length', String(stat.size));
                res.setHeader('Accept-Ranges', 'none');
                res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
                if (req.method === 'HEAD') {
                  res.end();
                  return;
                }
                const stream = fs.createReadStream(filePath);
                stream.on('error', () => {
                  if (!res.headersSent) res.statusCode = 500;
                  res.end();
                });
                stream.pipe(res);
                return;
              } else if (urlPath.endsWith('.xml')) {
                const filename = path.basename(filePath);
                res.setHeader('Content-Type', 'application/xml; charset=utf-8');
                res.setHeader('Content-Length', String(stat.size));
                res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
                if (req.method === 'HEAD') {
                  res.end();
                  return;
                }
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
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      chunkSizeWarningLimit: 600,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react-vendor',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 40,
              },
              {
                name: 'icons-vendor',
                test: /node_modules[\\/]lucide-react[\\/]/,
                priority: 35,
              },
              {
                name: 'capacitor-vendor',
                test: /node_modules[\\/]@capacitor[\\/]/,
                priority: 30,
              },
              {
                name: 'game-data',
                test: /[\\/]src[\\/]data[\\/](gameData|stageArt|storyTriggers)\.ts$/,
                priority: 28,
              },
              {
                name: 'story-data',
                test: /[\\/]src[\\/]data[\\/](storyData|storySceneArt|storyPortraits)\.ts$/,
                priority: 24,
              },
              {
                name: 'tour-data',
                test: /[\\/]src[\\/]data[\\/](tourData|glossaryData)\.ts$/,
                priority: 24,
              },
              {
                name: 'game-core',
                test: /[\\/]src[\\/](core[\\/]|utils[\\/]gameEngine\.ts$)/,
                priority: 20,
              },
              {
                name: 'api-client',
                test: /[\\/]src[\\/]utils[\\/]api[\\/]/,
                priority: 18,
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
