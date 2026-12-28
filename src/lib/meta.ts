import type { Metadata } from "next";

/** `image`: the picture chat apps show with the link (JPEG or PNG in /public). */
export function meta(title: string, description: string, path: string, image = "/brand/flameph-social-preview.png"): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title: `${title} · FLAME PH`, description, url: path, images: [image] },
  };
}
