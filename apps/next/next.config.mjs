export default {
  basePath: process.env.BRIDAL_PUBLIC === "1" ? "/bridal/next" : "",
  trailingSlash: process.env.BRIDAL_PUBLIC === "1",
  env: { NEXT_PUBLIC_BRIDAL_PUBLIC: process.env.BRIDAL_PUBLIC || "0" },
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["@bridal-demo/core", "@bridal-demo/ui"]
};
