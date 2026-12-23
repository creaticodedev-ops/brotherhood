import { isOptimizableMerchSrc, merchImageUrl, merchSrcSet } from './merchImage.js'

export const MerchImage = ({
  src,
  alt = '',
  widths,
  sizes = '100vw',
  width,
  height,
  priority = false,
  lazy = true,
  className,
  onLoad,
}) => {
  if (!src) return null
  const optimizable = isOptimizableMerchSrc(src)
  const fallback = optimizable ? merchImageUrl(src, widths[widths.length - 1], 'webp') : src
  return (
    <picture className={className ? `${className}-picture` : undefined}>
      {optimizable ? <source type="image/avif" srcSet={merchSrcSet(src, widths, 'avif')} sizes={sizes} /> : null}
      {optimizable ? <source type="image/webp" srcSet={merchSrcSet(src, widths, 'webp')} sizes={sizes} /> : null}
      <img
        className={className}
        src={fallback}
        alt={alt}
        width={width}
        height={height}
        sizes={sizes}
        loading={priority ? 'eager' : lazy ? 'lazy' : 'eager'}
        fetchPriority={priority ? 'high' : 'low'}
        decoding="async"
        onLoad={onLoad}
      />
    </picture>
  )
}
