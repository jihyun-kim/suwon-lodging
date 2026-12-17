import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// suwon-diocese(5173)와 동시에 띄울 수 있도록 5174 사용
export default defineConfig({
  plugins: [react()],
  server: { port: 5174 }
});
