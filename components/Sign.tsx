import type { Status } from '../lib/types.ts'

const SIGNS: Record<Status, string> = {
  missing: 'm5 5 6 6m0-6-6 6',
  look: 'M5.8 6.2a2.3 2.3 0 1 1 3.4 2C8.4 8.7 8 9.1 8 9.8M8 12v.1',
  unchecked: 'M5 8h6',
  found: 'm4.4 8.4 2.4 2.4 4.8-5.2',
}

/** Each result has its own sign as well as its own colour. */
export function Sign({ status }: { status: Status }) {
  return <svg viewBox="0 0 16 16" className={`sign ${status}`} aria-hidden="true"><path d={SIGNS[status]} /></svg>
}

const ICONS = {
  drop: 'M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 20h14',
  back: 'm14.5 6-6 6 6 6', next: 'm9.5 6 6 6-6 6',
  pages: 'M4.5 4.5h5v6.5h-5zM14.5 4.5h5v6.5h-5zM4.5 14.5h5V20h-5zM14.5 14.5h5V20h-5z',
  larger: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20M10.5 7.8v5.4M7.8 10.5h5.4',
  smaller: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20M7.8 10.5h5.4',
  out: 'M9.5 5H5v14h14v-4.5M13.5 5H19v5.5M19 5l-8.5 8.5',
  pencil: 'm5 19 .8-3.8L16.4 4.6l3 3L8.8 18.2z', tick: 'm5 12.5 4.5 4.5L19 7',
}

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return <svg viewBox="0 0 24 24" className="icon" aria-hidden="true"><path d={ICONS[name]} /></svg>
}
