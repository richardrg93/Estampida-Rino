import type {CapacitorConfig} from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.richard.rhinostampede',
  appName: 'Estampida Rino',
  webDir: 'dist',
  android: {
    backgroundColor: '#2e180c',
    allowMixedContent: true,
    webContentsDebuggingEnabled: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
