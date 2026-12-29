import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  output: "standalone",
  async redirects() {
    // Keep the dev site on the origin the API allows for credentialed requests.
    const localApi = "http://localhost:4000";
    const api = process.env.NEXT_PUBLIC_API_URL ?? localApi;
    if (process.env.NODE_ENV !== "development" || api !== localApi) return [];

    return [
      {
        source: "/:path*",
        has: [{ type: "header", key: "host", value: "127\\.0\\.0\\.1:3000" }],
        destination: "http://localhost:3000/:path*",
        permanent: false,
      },
    ];
  },
};
export default config;
