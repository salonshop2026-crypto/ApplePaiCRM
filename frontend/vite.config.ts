import { defineConfig, loadEnv } from "vite";
import apiHandler from './server-api/handler';
import react from "@vitejs/plugin-react";
import path from "path";

// https://vitejs.dev/config/
export default defineConfig({
  server: {
    host: true, // Listen on all network interfaces
    port: 3000,
    strictPort: true, // Don't try to find another port if 5173 is in use
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  plugins: [react(), {
    name: 'salon-local-api',
    configureServer(server) {
      const env=loadEnv(server.config.mode,server.config.root,'');
      const backendEnv=loadEnv(server.config.mode,path.resolve(server.config.root,'../backend'),'');
      for(const key of ['SUPABASE_URL','SUPABASE_ANON_KEY','SUPABASE_SERVICE_ROLE_KEY','SUPABASE_SECRET_KEY','VITE_SUPABASE_URL','VITE_SUPABASE_ANON_KEY','CLOUDINARY_CLOUD_NAME','CLOUDINARY_API_KEY','CLOUDINARY_API_SECRET','CLOUDINARY_BUSINESS_SLUG','CLOUDINARY_ENVIRONMENT','CLOUDINARY_STRUCTURED_UPLOADS_ENABLED','API_RATE_LIMITING_ENABLED','API_ALLOWED_ORIGINS']) {
        if(process.env[key]===undefined&&(env[key]||backendEnv[key]))process.env[key]=env[key]||backendEnv[key];
      }
      server.middlewares.use((req,res,next)=>{
        const path=(req.url||'').split('?')[0];
        if(['/api/health','/api/auth/me','/api/auth/mobile-login','/api/cloudinary/upload','/api/admin/crm-account','/api/accounts/provision','/api/accounts/staff-password'].includes(path))void apiHandler(req,res);
        else next();
      });
    },
  }],
  build: { manifest: true },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
