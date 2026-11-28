import Head from "next/head";
import type { GetServerSideProps } from "next";
import { Admin } from "@bridal-demo/ui/admin";

export const getServerSideProps: GetServerSideProps = async () =>
  process.env.NEXT_PUBLIC_BRIDAL_PUBLIC === "1" ? { notFound: true } : { props: {} };

export default function Studio() {
  return <><Head><title>The Bridal Edit | Content studio</title><meta name="robots" content="noindex" /><meta name="viewport" content="width=device-width, initial-scale=1" /></Head><Admin /></>;
}
