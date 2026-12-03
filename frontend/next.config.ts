import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Las rutas de la API de Django llevan barra final; el proxy de app/api las recibe tal cual.
  skipTrailingSlashRedirect: true,
  experimental: {
    cpus: 1,
    workerThreads: false,
  },
};

export default nextConfig;
