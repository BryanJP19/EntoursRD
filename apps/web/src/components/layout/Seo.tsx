/** Metadatos por página. React 19 los mueve al <head> automáticamente. */
export function Seo({ title, description, image, jsonLd }: { title: string; description?: string; image?: string; jsonLd?: object }) {
  const full = title.includes('EntoursRD') ? title : `${title} | EntoursRD`;
  return (
    <>
      <title>{full}</title>
      {description && <meta name="description" content={description} />}
      <meta property="og:title" content={full} />
      {description && <meta property="og:description" content={description} />}
      {image && <meta property="og:image" content={image} />}
      {jsonLd && <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>}
    </>
  );
}
