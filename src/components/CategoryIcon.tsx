// A simple line icon per catalog group, for items without a photo.
const PATHS: Record<string, string> = {
  'Website and content add-ons': 'M3 5h18v12H3zM8 21h8M12 17v4M7 9h6M7 12h10',
  'Print essentials': 'M4 6h16v12H4zM7 10h6M7 13h10',
  Signage: 'M5 4h14v9H5zM12 13v7M8 20h8',
  'Vehicle and field': 'M3 15V9h11l3 3h4v3M6 18a2 2 0 1 0 0-.01M17 18a2 2 0 1 0 0-.01',
  'Promotional goods': 'M7 4h10l-1 16H8zM6 8h12',
  'Packaging and in-store': 'M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9',
}
export function CategoryIcon({ category }: { category: string }) {
  return (
    <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[category] ?? 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'} />
    </svg>
  )
}
