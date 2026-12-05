/** @type {import('next').NextConfig} */

const isDev = process.env.NODE_ENV !== 'production';

// Dev: talk to the FastAPI dev server directly. Static build: same origin, because
// the FastAPI app serves the exported UI at `/`.
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? (isDev ? 'http://localhost:8000' : '');

const nextConfig = {
  reactStrictMode: true,
  output: 'export',
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
  env: {
    NEXT_PUBLIC_API_URL: apiUrl,
  },
};

export default nextConfig;
