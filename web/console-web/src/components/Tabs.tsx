import { useId, type ReactNode } from 'react'

interface TabItem<K extends string> {
  key: K
  label: ReactNode
}

interface TabsProps<K extends string> {
  items: TabItem<K>[]
  active: K
  onChange: (key: K) => void
  label: string
}

export function Tabs<K extends string>({ items, active, onChange, label }: TabsProps<K>) {
  const baseId = useId()
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.key}
          id={`${baseId}-${item.key}`}
          type="button"
          role="tab"
          aria-selected={item.key === active}
          tabIndex={item.key === active ? 0 : -1}
          onClick={() => onChange(item.key)}
          onKeyDown={(event) => {
            const index = items.findIndex((candidate) => candidate.key === active)
            if (event.key === 'ArrowRight') onChange(items[(index + 1) % items.length].key)
            if (event.key === 'ArrowLeft') onChange(items[(index - 1 + items.length) % items.length].key)
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
