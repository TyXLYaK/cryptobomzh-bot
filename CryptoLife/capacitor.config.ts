import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.cryptobomzh.game',
  appName: 'CryptoHobo',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
