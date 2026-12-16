import type { AppProps } from "next/app";
import Head from "next/head";
import "@bridal-demo/ui/styles.css";
import "../styles/purchasing.css";

export default function App({ Component, pageProps }: AppProps) {
  const base = process.env.NEXT_PUBLIC_BRIDAL_PUBLIC === "1" ? "/bridal/next" : "";
  return <><Head><link rel="icon" type="image/svg+xml" href={`${base}/favicon.svg`} /></Head><Component {...pageProps} /></>;
}
