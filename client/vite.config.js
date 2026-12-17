import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// suwon-diocese(5173)와 동시에 띄울 수 있도록 5174 사용
// .env 는 서버와 같이 프로젝트 최상위 폴더의 것을 쓴다 (화면에는 VITE_ 로 시작하는 값만 들어간다)
export default defineConfig({
  plugins: [react()],
  envDir: '..',
  server: { port: 5174 }
});
