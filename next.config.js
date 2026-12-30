/** @type {import('next').NextConfig} */
const nextConfig = {
  // better-sqlite3 ships a native .node binding; keep it external to the server bundle.
  serverExternalPackages: ["better-sqlite3"],
};

export default nextConfig;
