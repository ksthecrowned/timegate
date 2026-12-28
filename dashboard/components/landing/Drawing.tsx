/** Dessin SVG statique de `scenes.ts`. */
export default function Drawing({
  content,
  viewBox,
  className,
  label,
}: {
  content: string
  viewBox: string
  className?: string
  label?: string
}) {
  return (
    <svg
      viewBox={viewBox}
      className={className}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      dangerouslySetInnerHTML={{ __html: content }}
    />
  )
}
