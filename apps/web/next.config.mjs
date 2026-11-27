const apiPort = process.env.PQERP_API_PORT ?? "4100";

export default {
  distDir: apiPort === "4100" ? ".next" : `.next-verify-${Number(apiPort)}`,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `http://127.0.0.1:${apiPort}/api/:path*`,
      },
    ];
  },
};
