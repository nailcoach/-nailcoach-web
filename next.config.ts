import type { NextConfig } from "next";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath,
  env: { NEXT_PUBLIC_STUDY_BUILD: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? "" },
  images: {
    unoptimized: true
  }
};

export default nextConfig;
