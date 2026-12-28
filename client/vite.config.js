import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// 개발용 화면 서버: suwon-diocese(5173)와 동시에 띄울 수 있도록 5174 사용. /api 는 서버(8080)로 넘긴다
// 배포할 때는 `npm run build` 결과(dist)를 서버가 같은 포트(8080)로 내보낸다
// .env 는 서버와 같이 프로젝트 최상위 폴더의 것을 쓴다 (화면에는 VITE_ 로 시작하는 값만 들어간다)
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '..', ''); // 최상위 .env 의 PORT 를 서버와 같이 쓴다
  return {
    plugins: [react()],
    envDir: '..',
    server: {
      port: 5174,
      proxy: { '/api': `http://localhost:${env.PORT || 8080}` }
    }
  };
});
