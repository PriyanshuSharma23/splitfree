import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select'

type ChoiceProps = {
  label: string
  items: { value: string; label: string }[]
  name?: string
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
}

export function Choice({ label, items, name, value, defaultValue, onValueChange }: ChoiceProps) {
  return (
    <Select
      items={items}
      name={name}
      value={value}
      defaultValue={defaultValue}
      onValueChange={(next) => {
        if (next !== null) onValueChange?.(next)
      }}
    >
      <SelectTrigger aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
