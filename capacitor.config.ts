// Capacitor configuration for OURSELL Android & iOS native packaging
// Requires @capacitor/core, @capacitor/android, @capacitor/ios when building native projects.
const config = {
  appId: 'com.oursell.pos',
  appName: 'OURSELL',
  webDir: 'out',
  server: {
    url: process.env.OURSELL_APP_URL || 'https://oursell.app',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    contentInset: 'automatic',
    limitsNavigationsToAppBoundDomains: true,
  },
};

export default config;
