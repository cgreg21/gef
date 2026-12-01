if (process.platform === 'linux') {
  await import('./package-appimage.mjs');
} else if (process.platform === 'win32') {
  await import('./package-windows.mjs');
} else if (process.platform === 'darwin') {
  await import('./package-macos.mjs');
} else {
  throw new Error(`Unsupported packaging platform: ${process.platform}`);
}
