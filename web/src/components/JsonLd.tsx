/**
 * Structured data for search engines. Names come from the data sources: "<" is escaped so that
 * no name could ever close the script tag.
 */
export default function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />
}
