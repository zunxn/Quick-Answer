import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // 답지 사진 업로드용. Vercel 함수 요청 한도(4.5MB)보다 작게 둔다.
    serverActions: { bodySizeLimit: "4mb" },
  },
};

export default nextConfig;
