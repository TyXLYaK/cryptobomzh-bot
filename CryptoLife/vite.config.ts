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
        name: 'offline-api-fallback',
        configureServer(server) {
          server.middlewares.use('/download/cryptobomzh-updated.zip', (_req, res, next) => {
            const zipPath = '/tmp/cryptobomzh-updated.zip';
            if (!fs.existsSync(zipPath)) {
              next();
              return;
            }
            const stat = fs.statSync(zipPath);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/zip');
            res.setHeader('Content-Length', String(stat.size));
            res.setHeader('Content-Disposition', 'attachment; filename="cryptobomzh-updated.zip"');
            fs.createReadStream(zipPath).pipe(res);
          });
          server.middlewares.use('/api', (_req, res) => {
            res.statusCode = 503;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('X-Offline-Preview', '1');
            res.end(JSON.stringify({ok: false, error: 'offline_preview'}));
          });
        },
      },
    ],
    // Pre-bundle pre-installed React hook & Capacitor libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'lucide-react',
        '@capacitor/core',
        '@capacitor/app',
        '@capacitor/browser',
        '@capacitor/local-notifications',
        '@capacitor/push-notifications',
      ],
    },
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
                test: /[\\/]src[\\/]data[\\/](gameData|stageArt|storyTriggers|catalogs[\\/][^\\/]+)\.ts$/,
                priority: 28,
              },
              {
                name: 'minigames-core',
                test: /[\\/]src[\\/]core[\\/](race|mafia|battleship)\.ts$/,
                priority: 26,
              },
              {
                name: 'stickers-core',
                test: /[\\/]src[\\/]core[\\/]stickers\.ts$/,
                priority: 26,
              },
              {
                name: 'admin-core',
                test: /[\\/]src[\\/]core[\\/]admin\.ts$/,
                priority: 26,
              },
              {
                name: 'p2p-core',
                test: /[\\/]src[\\/]core[\\/]p2pTrust\.ts$/,
                priority: 26,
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
      allowedHosts: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
