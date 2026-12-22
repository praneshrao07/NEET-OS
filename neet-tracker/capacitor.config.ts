import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.neetos.app',
  appName: 'NEET OS',
  webDir: 'dist',
  backgroundColor: '#05070B',
  android: {
    backgroundColor: '#05070B',
    allowMixedContent: false,
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#080B11',
      overlaysWebView: true,
    },
    SystemBars: {
      insetsHandling: 'css',
      style: 'DARK',
    },
  },
};

export default config;
