/** Metadatos por página. React 19 los mueve al <head> automáticamente. */
export function Seo({ title, description, image, jsonLd, noindex }: { title: string; description?: string; image?: string; jsonLd?: object; noindex?: boolean }) {
  const full = title.includes('EntoursRD') ? title : `${title} | EntoursRD`;
  return (
    <>
      <title>{full}</title>
      {noindex && <meta name="robots" content="noindex, nofollow" />}
      {description && <meta name="description" content={description} />}
      <meta property="og:title" content={full} />
      {description && <meta property="og:description" content={description} />}
      {image && <meta property="og:image" content={image} />}
      {jsonLd && <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>}
    </>
  );
}
