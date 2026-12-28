/** Dessin SVG statique de `scenes.ts`. */
export default function Drawing({
  content,
  viewBox,
  className,
  label,
  reveal,
}: {
  content: string
  viewBox: string
  className?: string
  label?: string
  reveal?: boolean
}) {
  return (
    <svg
      viewBox={viewBox}
      className={className}
      {...(reveal ? { 'data-reveal': '' } : {})}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      dangerouslySetInnerHTML={{ __html: content }}
    />
  )
}
