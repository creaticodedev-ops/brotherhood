import { useMemo, useState } from 'react'
import { AdmSelect, AdmToggle, CmdField } from './FormControls'
import {
  COLOR_PRESETS,
  emptyAttribute,
  emptyOption,
  labelForCombination,
  slugify,
  syncVariantsFromAttributes,
} from './merchVariants'

export const MerchVariantEditor = ({ product, onChange, copy, onUpload, compact = false }) => {
  const [bulkPrice, setBulkPrice] = useState('')
  const [bulkStock, setBulkStock] = useState('')

  const attributes = product.attributes || []
  const variants = product.variants || []

  const patch = (next) => onChange(typeof next === 'function' ? next(product) : { ...product, ...next })

  const setAttributes = (nextAttrs) => {
    patch((prev) => {
      const attributesNext = typeof nextAttrs === 'function' ? nextAttrs(prev.attributes || []) : nextAttrs
      const draft = { ...prev, attributes: attributesNext }
      return { ...draft, variants: syncVariantsFromAttributes(draft) }
    })
  }

  const updateVariant = (id, patchFields) => {
    patch((prev) => ({
      ...prev,
      variants: (prev.variants || []).map((variant) => (variant.id === id ? { ...variant, ...patchFields } : variant)),
    }))
  }

  const applyBulk = (field, value) => {
    const num = Number(value)
    if (!Number.isFinite(num) || num < 0) return
    patch((prev) => ({
      ...prev,
      variants: (prev.variants || []).map((variant) => ({ ...variant, [field]: num })),
    }))
  }

  const kindOptions = [
    { value: 'color', label: copy.kindColor },
    { value: 'size', label: copy.kindSize },
    { value: 'text', label: copy.kindCustom },
  ]

  const matrixHint = useMemo(() => {
    if (!attributes.length) return copy.variantSimple
    return copy.variantMatrixHint.replace('{{n}}', String(variants.length))
  }, [attributes.length, variants.length, copy])

  return (
    <div className={`mh-editor${compact ? ' is-compact' : ''}`}>
      <div className="mh-editor-tools">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAttributes((list) => [...list, emptyAttribute('color')])}>
          + {copy.kindColor}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAttributes((list) => [...list, emptyAttribute('size')])}>
          + {copy.kindSize}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAttributes((list) => [...list, emptyAttribute('text')])}>
          + {copy.kindCustom}
        </button>
      </div>

      {!attributes.length ? <p className="adm-muted">{copy.noAttributes}</p> : null}

      <div className="mh-attr-list">
        {attributes.map((attr, attrIndex) => (
          <article key={attr.id} className="mh-attr-card">
            <div className="mh-attr-top">
              <CmdField label={copy.attrName}>
                <input
                  value={attr.name}
                  onChange={(e) => setAttributes((list) => list.map((item, i) => (i === attrIndex ? { ...item, name: e.target.value } : item)))}
                />
              </CmdField>
              <CmdField label={copy.attrKind}>
                <AdmSelect
                  value={attr.kind || 'text'}
                  options={kindOptions}
                  clearable={false}
                  onChange={(value) =>
                    setAttributes((list) => list.map((item, i) => (i === attrIndex ? { ...item, kind: value || 'text' } : item)))
                  }
                />
              </CmdField>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAttributes((list) => list.filter((_, i) => i !== attrIndex))}>
                {copy.delete}
              </button>
            </div>

            <div className="mh-option-row">
              {(attr.options || []).map((opt, optIndex) => (
                <div key={opt.id} className="mh-option-chip">
                  {attr.kind === 'color' ? (
                    <label className="mh-swatch-input" title={opt.label}>
                      <input
                        type="color"
                        value={opt.hex || '#111111'}
                        onChange={(e) =>
                          setAttributes((list) =>
                            list.map((item, i) =>
                              i === attrIndex
                                ? {
                                    ...item,
                                    options: item.options.map((row, j) => (j === optIndex ? { ...row, hex: e.target.value } : row)),
                                  }
                                : item,
                            ),
                          )
                        }
                      />
                      <i style={{ background: opt.hex || '#111' }} />
                    </label>
                  ) : null}
                  <input
                    value={opt.label}
                    aria-label={copy.optionLabel}
                    onChange={(e) =>
                      setAttributes((list) =>
                        list.map((item, i) =>
                          i === attrIndex
                            ? {
                                ...item,
                                options: item.options.map((row, j) =>
                                  j === optIndex
                                    ? { ...row, label: e.target.value, value: slugify(e.target.value) || row.value, id: row.id }
                                    : row,
                                ),
                              }
                            : item,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="mh-chip-x"
                    aria-label={copy.delete}
                    onClick={() =>
                      setAttributes((list) =>
                        list.map((item, i) => (i === attrIndex ? { ...item, options: item.options.filter((_, j) => j !== optIndex) } : item)),
                      )
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  setAttributes((list) =>
                    list.map((item, i) =>
                      i === attrIndex
                        ? {
                            ...item,
                            options: [
                              ...(item.options || []),
                              emptyOption(
                                attr.kind === 'size'
                                  ? ['S', 'M', 'L', 'XL'][item.options?.length] || `Opt ${item.options.length + 1}`
                                  : `Option ${item.options.length + 1}`,
                              ),
                            ],
                          }
                        : item,
                    ),
                  )
                }
              >
                + {copy.addOption}
              </button>
            </div>

            {attr.kind === 'color' ? (
              <div className="mh-presets">
                {COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset.hex}
                    type="button"
                    className="mh-preset"
                    style={{ '--swatch': preset.hex }}
                    title={preset.label}
                    onClick={() =>
                      setAttributes((list) =>
                        list.map((item, i) =>
                          i === attrIndex
                            ? {
                                ...item,
                                options: item.options.some((opt) => opt.hex === preset.hex)
                                  ? item.options
                                  : [...(item.options || []), emptyOption(preset.label, preset.hex)],
                              }
                            : item,
                        ),
                      )
                    }
                  >
                    <i />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </article>
        ))}
      </div>

      <div className="mh-matrix-head">
        <div>
          <strong>{copy.variants}</strong>
          <p className="adm-muted">{matrixHint}</p>
        </div>
        <div className="mh-bulk">
          <input type="number" min="0" placeholder={copy.bulkPrice} value={bulkPrice} onChange={(e) => setBulkPrice(e.target.value)} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => applyBulk('price', bulkPrice)}>
            {copy.applyPrice}
          </button>
          <input type="number" min="0" placeholder={copy.bulkStock} value={bulkStock} onChange={(e) => setBulkStock(e.target.value)} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => applyBulk('stock', bulkStock)}>
            {copy.applyStock}
          </button>
        </div>
      </div>

      <div className="mh-matrix-wrap">
        <table className="mh-matrix">
          <thead>
            <tr>
              <th>{copy.combination}</th>
              <th>{copy.sku}</th>
              <th>{copy.price}</th>
              <th>{copy.stock}</th>
              <th>{copy.available}</th>
              <th>{copy.variantImages}</th>
            </tr>
          </thead>
          <tbody>
            {variants.map((variant) => (
              <tr key={variant.id} className={variant.available === false ? 'is-off' : ''}>
                <td>
                  <strong>{labelForCombination(variant.attributes || {}, attributes) || copy.defaultVariant}</strong>
                  {variant.reserved ? (
                    <small className="adm-muted">
                      {copy.reserved}: {variant.reserved}
                    </small>
                  ) : null}
                </td>
                <td>
                  <input value={variant.sku || ''} onChange={(e) => updateVariant(variant.id, { sku: e.target.value })} />
                </td>
                <td>
                  <input type="number" min="0" value={variant.price ?? 0} onChange={(e) => updateVariant(variant.id, { price: Number(e.target.value) })} />
                </td>
                <td>
                  <input type="number" min="0" value={variant.stock ?? 0} onChange={(e) => updateVariant(variant.id, { stock: Number(e.target.value) })} />
                </td>
                <td>
                  <AdmToggle
                    checked={variant.available !== false}
                    onChange={(value) => updateVariant(variant.id, { available: value })}
                    label=""
                  />
                </td>
                <td>
                  <div className="mh-variant-media">
                    {(variant.images || []).map((image, index) => (
                      <button
                        key={`${image.src}-${index}`}
                        type="button"
                        className="mh-variant-thumb"
                        onClick={() => updateVariant(variant.id, { images: (variant.images || []).filter((_, i) => i !== index) })}
                        title={copy.delete}
                      >
                        <img src={image.src} alt="" />
                      </button>
                    ))}
                    <label className="mh-variant-add">
                      +
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        hidden
                        onChange={async (event) => {
                          const file = event.target.files?.[0]
                          event.target.value = ''
                          const src = await onUpload(file)
                          if (src) updateVariant(variant.id, { images: [...(variant.images || []), { src, alt: product.title }] })
                        }}
                      />
                    </label>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
