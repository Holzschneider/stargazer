import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// HTTPS (self-signed) is required: camera, geolocation and device
// orientation are only available in secure contexts on phones.
export default defineConfig({
  plugins: [basicSsl()],
  server: { host: true },
  preview: { host: true },
  build: { target: 'es2022' },
});
