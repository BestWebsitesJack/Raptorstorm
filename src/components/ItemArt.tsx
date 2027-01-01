import type { ReactNode } from 'react'
import type { BrandKit } from '../lib/types'
import { fnt, hx, mono } from '../lib/brand'
import { mix, readable } from '../lib/color'

// A drawn picture of each catalog item, for items without a photo. Every one carries the client's
// own logo, name and colors, so "Yard signs" shows their yard sign. An uploaded photo always wins.

export type ArtKit = Pick<BrandKit, 'name' | 'logo_url' | 'primary_color' | 'accent_color' | 'head_font'>
interface Ink { P: string; A: string; L: string; kit: ArtKit }
type Scene = (k: Ink) => ReactNode

const W = 240, H = 150
const INK = '#C9CDD6'

/** Their logo, or their initials, centered on x,y and s tall. */
function Mark({ k, x, y, s }: { k: Ink; x: number; y: number; s: number }) {
  const { kit } = k
  if (/^(https:\/\/|http:\/\/127\.0\.0\.1)/.test(kit.logo_url)) {
    const w = s * 1.9
    return <g><rect x={x - w / 2} y={y - s / 2} width={w} height={s} rx={s * 0.14} fill="#fff" /><image href={kit.logo_url} x={x - w / 2 + s * 0.06} y={y - s * 0.44} width={w - s * 0.12} height={s * 0.88} /></g>
  }
  const m = mono(kit.name)
  return (
    <g>
      <rect x={x - s / 2} y={y - s / 2} width={s} height={s} rx={s * 0.2} fill={k.P} />
      <rect x={x - s * 0.42} y={y - s * 0.42} width={s * 0.84} height={s * 0.84} rx={s * 0.15} fill="none" stroke={k.A} strokeWidth={s * 0.04} />
      <text x={x} y={y + s * 0.13} textAnchor="middle" fontFamily={`'${fnt(kit.head_font)}',serif`} fontSize={s * (m.length > 2 ? 0.31 : 0.38)} fontWeight="600" fill="#fff">{m}</text>
    </g>
  )
}
/** Their business name, shrunk to fit in w. */
function Name({ k, x, y, w, max, fill, anchor = 'middle' }: { k: Ink; x: number; y: number; w: number; max: number; fill: string; anchor?: 'middle' | 'start' }) {
  const n = k.kit.name.length > 30 ? `${k.kit.name.slice(0, 29).trimEnd()}…` : k.kit.name
  return <text x={x} y={y} textAnchor={anchor} fontFamily={`'${fnt(k.kit.head_font)}',serif`} fontWeight="700" fontSize={Math.min(max, (w * 1.75) / Math.max(n.length, 1))} fill={fill}>{n}</text>
}
const Lines = ({ x, y, w, n, gap = 7, c = INK, h = 2.6 }: { x: number; y: number; w: number; n: number; gap?: number; c?: string; h?: number }) =>
  <>{Array.from({ length: n }, (_, i) => <rect key={i} x={x} y={y + i * gap} width={i === n - 1 && n > 1 ? w * 0.62 : w} height={h} rx={h / 2} fill={c} />)}</>
const Ground = ({ x = 120, y = 134, r = 74 }: { x?: number; y?: number; r?: number }) => <ellipse cx={x} cy={y} rx={r} ry="6" fill="#000" opacity=".13" />
/** A white sheet with a soft shadow. */
const Sheet = ({ x, y, w, h, r = 4, fill = '#fff' }: { x: number; y: number; w: number; h: number; r?: number; fill?: string }) =>
  <><rect x={x + 2} y={y + 4} width={w} height={h} rx={r} fill="#000" opacity=".14" /><rect x={x} y={y} width={w} height={h} rx={r} fill={fill} /></>
const Play = ({ x, y, r, c }: { x: number; y: number; r: number; c: string }) =>
  <><circle cx={x} cy={y} r={r} fill="#fff" /><path d={`M${x - r * 0.3} ${y - r * 0.45}v${r * 0.9}l${r * 0.8}-${r * 0.45}z`} fill={c} /></>
const star = (x: number, y: number, r: number) =>
  'M' + Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 - Math.PI / 2, q = i % 2 ? r * 0.45 : r; return `${(x + q * Math.cos(a)).toFixed(1)} ${(y + q * Math.sin(a)).toFixed(1)}` }).join('L') + 'z'

const cards: Scene = k => <>
  <g transform="rotate(9 140 62)"><Sheet x={88} y={24} w={112} h={66} fill={k.P} /><rect x="88" y="80" width="112" height="5" fill={k.A} /></g>
  <g transform="rotate(-6 104 90)">
    <Sheet x={42} y={54} w={126} h={74} />
    <rect x="42" y="54" width="6" height="74" rx="2" fill={k.A} />
    <Mark k={k} x={82} y={77} s={25} />
    <Name k={k} x={58} y={106} w={102} max={11} fill={k.P} anchor="start" />
    <Lines x={58} y={112} w={62} n={2} gap={6} />
  </g>
</>
const yardSign: Scene = k => <>
  <rect y="118" width={W} height="32" fill="#7FA66A" /><path d="M0 118q30-7 60 0t60 0 60 0 60 0v6H0z" fill="#93B97D" />
  <path d="M88 84v46M152 84v46M88 104h64" stroke="#7C828E" strokeWidth="3.4" fill="none" />
  <Sheet x={54} y={18} w={132} h={80} />
  <rect x="54" y="74" width="132" height="24" rx="4" fill={k.P} /><rect x="54" y="72" width="132" height="4" fill={k.A} />
  <Mark k={k} x={120} y={45} s={40} />
  <Name k={k} x={120} y={91} w={118} max={14} fill="#fff" />
</>
const deck: Scene = k => <>
  <Ground r={92} />
  <rect x="48" y="16" width="144" height="98" rx="7" fill="#23262F" /><rect x="53" y="21" width="134" height="88" rx="2" fill="#fff" />
  <rect x="53" y="21" width="62" height="88" fill={k.P} />
  <Mark k={k} x={84} y={50} s={28} />
  <Name k={k} x={84} y={80} w={54} max={10} fill="#fff" /><rect x="70" y="87" width="28" height="3" rx="1.5" fill={k.A} />
  <Lines x={125} y={31} w={52} n={2} />
  <path d="M125 98h52" stroke={INK} strokeWidth="1.5" />
  <rect x="129" y="80" width="9" height="18" fill={k.L} /><rect x="142" y="71" width="9" height="27" fill={k.A} /><rect x="155" y="62" width="9" height="36" fill={k.A} /><rect x="168" y="53" width="9" height="45" fill={k.P} />
  <path d="M32 116h176l-7 13a5 5 0 0 1-4 3H43a5 5 0 0 1-4-3z" fill="#D5D8DF" /><path d="M102 116h36l-3 5h-30z" fill="#AEB3BF" />
</>
const onePager: Scene = k => <>
  <g transform="rotate(5 120 75)">
    <Sheet x={73} y={9} w={98} h={130} />
    <rect x="73" y="9" width="98" height="44" rx="4" fill={k.P} /><rect x="73" y="50" width="98" height="4" fill={k.A} />
    <Mark k={k} x={122} y={25} s={20} /><Name k={k} x={122} y={45} w={84} max={9.5} fill="#fff" />
    {[88, 122, 156].map(x => <g key={x}><circle cx={x} cy="69" r="8" fill={k.L} /><path d={`M${x - 3.5} 69l2.5 3 4.5-5.5`} fill="none" stroke={k.P} strokeWidth="2" strokeLinecap="round" /></g>)}
    <Lines x={81} y={84} w={82} n={4} gap={6.5} />
    <rect x="81" y="115" width="82" height="15" rx="4" fill={k.A} /><rect x="100" y="121" width="44" height="3" rx="1.5" fill="#fff" />
  </g>
</>
const loyalty: Scene = k => <>
  <g transform="rotate(-5 120 75)">
    <Sheet x={36} y={26} w={168} h={100} r={10} fill={k.P} />
    <Mark k={k} x={66} y={47} s={26} /><Name k={k} x={98} y={45} w={94} max={12} fill="#fff" anchor="start" />
    <rect x="98" y="51" width="52" height="3" rx="1.5" fill="#fff" opacity=".5" />
    {Array.from({ length: 10 }, (_, i) => {
      const x = 58 + (i % 5) * 31, y = i < 5 ? 80 : 106
      return <g key={i}><circle cx={x} cy={y} r="10.5" fill={i < 7 ? '#fff' : 'none'} stroke="#fff" strokeOpacity={i < 7 ? 1 : 0.6} strokeWidth="1.5" strokeDasharray={i < 7 ? undefined : '3 2.5'} />{i < 7 && <path d={star(x, y, 7)} fill={k.A} />}</g>
    })}
  </g>
</>
const letter: Scene = k => <>
  <g transform="rotate(-5 120 75)">
    <Sheet x={74} y={10} w={96} h={128} /><Mark k={k} x={100} y={28} s={20} />
    <rect x="84" y="43" width="76" height="2" fill={k.A} /><Lines x={84} y={54} w={76} n={5} gap={8} /><Lines x={84} y={102} w={76} n={2} gap={8} />
    <rect x="74" y="130" width="96" height="8" rx="3" fill={k.P} />
  </g>
</>
const flyer: Scene = k => <>
  <g transform="rotate(8 150 75)"><Sheet x={104} y={14} w={86} h={118} fill={k.A} /></g>
  <g transform="rotate(-4 100 75)">
    <Sheet x={60} y={12} w={92} h={126} /><path d="M60 16a4 4 0 0 1 4-4h84a4 4 0 0 1 4 4v50l-92 18z" fill={k.P} />
    <Mark k={k} x={106} y={34} s={28} /><Name k={k} x={106} y={62} w={80} max={10} fill="#fff" />
    <Lines x={70} y={94} w={72} n={3} /><rect x="70" y="119" width="40" height="11" rx="5.5" fill={k.A} />
  </g>
</>
const brochure: Scene = k => <>
  <Ground r={88} />
  <path d="M40 28l52-10v108l-52 10z" fill={k.P} /><path d="M92 18l56 10v108l-56-10z" fill="#fff" /><path d="M148 28l52-10v108l-52 10z" fill="#EEF0F4" />
  <Mark k={k} x={66} y={60} s={26} /><Name k={k} x={66} y={92} w={46} max={9} fill="#fff" />
  <rect x="100" y="36" width="40" height="30" rx="2" fill={k.L} /><Lines x={100} y={78} w={40} n={5} />
  <rect x="156" y="36" width="36" height="5" rx="2" fill={k.A} /><Lines x={156} y={50} w={36} n={5} /><rect x="156" y="96" width="36" height="20" rx="2" fill={k.A} />
</>
const hanger: Scene = k => <>
  <rect x="0" y="0" width={W} height={H} fill={k.P} opacity=".16" /><rect x="70" y="26" width="84" height="9" rx="4.5" fill="#8C929E" /><circle cx="74" cy="30" r="12" fill="#A9AEB9" />
  <Sheet x={98} y={12} w={56} h={128} r={6} /><circle cx="126" cy="31" r="12" fill={k.L} /><rect x="120" y="26" width="34" height="9" rx="4.5" fill="#8C929E" />
  <rect x="98" y="52" width="56" height="44" fill={k.P} /><Mark k={k} x={126} y={68} s={20} /><Name k={k} x={126} y={89} w={50} max={8} fill="#fff" />
  <Lines x={106} y={104} w={40} n={3} /><rect x="98" y="130" width="56" height="10" rx="4" fill={k.A} />
</>
const envelope: Scene = k => <>
  <g transform="rotate(5 150 60)"><Sheet x={78} y={22} w={130} h={80} fill={k.P} /><path d="M78 26l65 42 65-42" fill="none" stroke={k.A} strokeWidth="3" /></g>
  <g transform="rotate(-4 110 90)"><Sheet x={36} y={48} w={146} h={84} /><Mark k={k} x={60} y={66} s={20} /><Lines x={94} y={92} w={56} n={3} />
    <rect x="156" y="56" width="18" height="22" fill={k.A} /><rect x="36" y="127" width="146" height="5" rx="2" fill={k.P} /></g>
</>
const postcard: Scene = k => <>
  <g transform="rotate(7 150 60)"><Sheet x={82} y={20} w={124} h={80} /><Lines x={92} y={34} w={42} n={5} /><rect x="182" y="28" width="16" height="19" fill={k.A} /><Lines x={152} y={62} w={42} n={3} /></g>
  <g transform="rotate(-6 100 90)"><Sheet x={32} y={46} w={134} h={86} fill={k.P} /><path d="M32 112l38-28 26 18 24-16 46 30v12a4 4 0 0 1-4 4H36a4 4 0 0 1-4-4z" fill={k.A} /><circle cx="144" cy="64" r="8" fill={k.L} />
    <Mark k={k} x={62} y={68} s={26} /><Name k={k} x={42} y={124} w={112} max={12} fill="#fff" anchor="start" /></g>
</>
const notepad: Scene = k => <>
  <g transform="rotate(-5 110 75)"><Sheet x={62} y={12} w={92} h={124} /><Sheet x={60} y={9} w={92} h={124} /><rect x="60" y="9" width="92" height="12" rx="3" fill={k.P} />
    <Mark k={k} x={106} y={36} s={20} />{[56, 68, 80, 92, 104, 116].map(y => <path key={y} d={`M70 ${y}h72`} stroke={INK} strokeWidth="1.4" />)}</g>
  <g transform="rotate(24 176 80)"><rect x="171" y="28" width="9" height="84" rx="2" fill={k.A} /><path d="M171 112h9l-4.5 12z" fill="#FFF3DC" /><path d="M173.6 119h3.8l-1.9 5z" fill="#23262F" /></g>
</>
const aFrame: Scene = k => <>
  <Ground r={60} /><path d="M146 24l26 108h-9L138 30z" fill="#4A4F5C" />
  <path d="M82 16h66l14 118h-9l-2-12H79l-2 12h-9z" fill="#2F333D" /><path d="M87 23h56l10 90H77z" fill="#fff" />
  <path d="M79.5 91h71.200l2.3 22H77z" fill={k.P} /><Mark k={k} x={115} y={50} s={32} /><Name k={k} x={115} y={82} w={60} max={10} fill={k.P} /><rect x="92" y="100" width="46" height="4" rx="2" fill={k.A} />
</>
const banner: Scene = k => <>
  <path d="M22 10v130M218 10v130" stroke="#7C828E" strokeWidth="5" strokeLinecap="round" /><path d="M22 34l14 6M22 110l14-6M218 34l-14 6M218 110l-14-6" stroke="#9AA0AC" strokeWidth="2" />
  <Sheet x={34} y={36} w={172} h={70} fill={k.P} /><rect x="34" y="96" width="172" height="10" rx="3" fill={k.A} />
  {[[40, 42], [200, 42], [40, 90], [200, 90]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="2.2" fill={INK} />)}
  <Mark k={k} x={72} y={66} s={34} /><Name k={k} x={108} y={71} w={88} max={17} fill="#fff" anchor="start" />
</>
const standBanner: Scene = k => <>
  <Ground r={50} /><Sheet x={88} y={8} w={64} h={120} r={2} fill={k.P} /><path d="M88 92l64-22v58H88z" fill={k.A} />
  <Mark k={k} x={120} y={34} s={30} /><Name k={k} x={120} y={64} w={56} max={10} fill="#fff" /><Lines x={98} y={102} w={44} n={3} c="#fff" /><rect x="80" y="126" width="80" height="8" rx="4" fill="#4A4F5C" />
</>
const table: Scene = k => <>
  <Ground r={96} /><path d="M40 50h160l12 82H28z" fill={k.P} /><path d="M34 42h172l4 10H30z" fill={k.L} /><path d="M28 132l2-9h180l2 9z" fill={k.A} />
  <path d="M62 52l-8 71M178 52l8 71" stroke="#000" strokeOpacity=".18" strokeWidth="2" />
  <Mark k={k} x={120} y={77} s={34} /><Name k={k} x={120} y={112} w={110} max={13} fill="#fff" />
  <rect x="62" y="26" width="26" height="16" rx="2" fill="#fff" /><rect x="156" y="20" width="16" height="22" rx="2" fill={k.A} />
</>
const storefront: Scene = k => <>
  <rect x="26" y="14" width="188" height="124" fill={k.L} /><rect x="26" y="14" width="188" height="26" fill={k.P} /><Name k={k} x={120} y={32} w={160} max={15} fill="#fff" />
  <path d="M26 40h188l8 14H18z" fill={k.A} />{[1, 3, 5].map(i => <path key={i} d={`M${26 + i * 26.9} 40h26.9L${47.1 + i * 29.1} 54h-29.1z`} fill="#fff" opacity=".85" />)}
  <rect x="36" y="62" width="108" height="66" fill="#DCEBF3" stroke="#4A4F5C" strokeWidth="3" /><path d="M46 122l34-56h16l-34 56z" fill="#fff" opacity=".6" /><Mark k={k} x={90} y={94} s={34} />
  <rect x="158" y="62" width="42" height="76" fill={k.P} /><rect x="164" y="68" width="30" height="42" fill="#DCEBF3" /><circle cx="193" cy="118" r="2.5" fill={k.A} /><rect y="137" width={W} height="13" fill="#B9BDC7" />
</>
const wallSign: Scene = k => <>
  <rect width={W} height="116" fill={k.L} /><rect y="116" width={W} height="34" fill="#C9B79F" /><Sheet x={58} y={16} w={124} h={66} r={6} />
  <Mark k={k} x={120} y={40} s={32} /><Name k={k} x={120} y={73} w={110} max={12} fill={k.P} />
  <rect x="44" y="100" width="152" height="38" rx="3" fill={k.P} /><rect x="38" y="95" width="164" height="7" rx="3" fill={k.A} />
</>
const van: Scene = k => <>
  <rect y="124" width={W} height="26" fill="#A9AEB9" /><Ground y={131} r={96} />
  <path d="M26 42a8 8 0 0 1 8-8h118c20 0 30 10 40 30l20 9a8 8 0 0 1 5 7v34a6 6 0 0 1-6 6H32a6 6 0 0 1-6-6z" fill="#fff" />
  <path d="M26 92l126-14h65v36a6 6 0 0 1-6 6H32a6 6 0 0 1-6-6z" fill={k.P} /><path d="M26 88l126-14h64l1 5h-65L26 93z" fill={k.A} />
  <path d="M152 42c16 0 24 8 31 24h-31z" fill="#BCD3DF" />
  <Mark k={k} x={59} y={61} s={28} /><Name k={k} x={89} y={65} w={60} max={12} fill={k.P} anchor="start" />
  {[64, 182].map(x => <g key={x}><circle cx={x} cy="120" r="15" fill="#23262F" /><circle cx={x} cy="120" r="7" fill="#C9CDD6" /></g>)}
</>
const shirt = (vest: boolean): Scene => k => {
  const c = vest ? '#F2C230' : k.P
  return <>
    {!vest && <path d="M84 22L46 44l12 34 22-9zM156 22l38 22-12 34-22-9z" fill={mix(k.P, '#000000', 0.18)} />}
    <path d="M84 22l22-8q14 10 28 0l22 8 6 30-4 86H82l-4-86z" fill={c} />
    {vest ? <><path d="M94 18v120M146 18v120M81 104h78" stroke="#E9ECF0" strokeWidth="9" /><path d="M120 20v118" stroke="#8A6D10" strokeWidth="1.5" /></>
      : <><path d="M106 14q14 10 28 0l4 9-12 10-6-8-6 8-12-10z" fill={k.A} /><path d="M120 26v26" stroke="#fff" strokeOpacity=".5" strokeWidth="2" /></>}
    <Mark k={k} x={vest ? 120 : 138} y={vest ? 72 : 58} s={vest ? 30 : 18} />
  </>
}
const hat: Scene = k => <>
  <Ground y={124} r={80} /><path d="M58 98c-4-46 24-70 62-70s66 24 62 70z" fill={k.P} /><path d="M120 28c-22 14-32 38-32 70M120 28c22 14 32 38 32 70" stroke="#fff" strokeOpacity=".2" strokeWidth="1.6" fill="none" />
  <circle cx="120" cy="28" r="4.5" fill={k.A} /><path d="M52 96q68-18 136 0 16 12 14 22-82-20-164 0-2-10 14-22z" fill={k.A} /><Mark k={k} x={120} y={65} s={34} />
</>
const badge: Scene = k => <>
  <path d="M84 0l32 46h8L156 0" fill="none" stroke={k.P} strokeWidth="9" /><rect x="113" y="40" width="14" height="14" rx="3" fill="#9AA0AC" />
  <Sheet x={78} y={52} w={84} h={90} r={7} /><path d="M78 59a7 7 0 0 1 7-7h70a7 7 0 0 1 7 7v32H78z" fill={k.P} /><Mark k={k} x={120} y={72} s={26} />
  <Name k={k} x={120} y={107} w={74} max={10} fill={k.P} /><Lines x={98} y={115} w={44} n={1} /><rect x="78" y="130" width="84" height="6" fill={k.A} />
</>
const bag = (tote: boolean): Scene => k => <>
  <Ground r={58} /><path d={tote ? 'M98 50V34a22 22 0 0 1 44 0v16' : 'M102 44V32a18 18 0 0 1 36 0v12'} fill="none" stroke={tote ? k.A : k.P} strokeWidth={tote ? 7 : 3.5} />
  <path d="M74 42h92l6 94H68z" fill={tote ? '#F4EFE3' : k.P} />{!tote && <path d="M166 42l6 94h-14l-4-94z" fill="#000" opacity=".18" />}<path d="M69 122h102l1 14H68z" fill={k.A} />
  <Mark k={k} x={118} y={78} s={36} /><Name k={k} x={118} y={112} w={80} max={10} fill={tote ? k.P : '#fff'} />
</>
const box = (gift: boolean): Scene => k => <>
  <Ground r={76} />
  {!gift && <path d="M66 56l10-28 16 14 14-24 18 20 18-18 12 22 18-12 4 26z" fill={k.L} stroke={k.A} strokeWidth="1.5" />}
  <rect x="58" y="56" width="124" height="78" rx="3" fill={k.P} /><rect x="50" y="48" width="140" height="18" rx="3" fill={gift ? mix(k.P, '#FFFFFF', 0.14) : mix(k.P, '#000000', 0.18)} />
  {gift && <><rect x="74" y="48" width="14" height="86" fill={k.A} /><path d="M81 48c-26-2-28-26-12-26 10 0 12 14 12 26 0-12 4-26 13-26 16 0 12 24-13 26z" fill="none" stroke={k.A} strokeWidth="6" /></>}
  <Mark k={k} x={gift ? 134 : 120} y={90} s={32} /><Name k={k} x={gift ? 134 : 120} y={123} w={gift ? 86 : 112} max={10} fill="#fff" />
</>
const stickers: Scene = k => <>
  <g transform="rotate(10 168 62)"><rect x="134" y="26" width="72" height="54" rx="12" fill="#fff" /><rect x="138" y="30" width="64" height="46" rx="9" fill={k.P} /><Name k={k} x={170} y={57} w={56} max={11} fill="#fff" /></g>
  <circle cx="82" cy="72" r="46" fill="#000" opacity=".12" /><circle cx="80" cy="68" r="46" fill="#fff" /><circle cx="80" cy="68" r="41" fill={k.A} /><circle cx="80" cy="68" r="34" fill="#fff" /><Mark k={k} x={80} y={68} s={34} />
  <circle cx="160" cy="112" r="27" fill="#fff" /><circle cx="160" cy="112" r="23" fill={k.P} /><path d={star(160, 112, 14)} fill={k.A} />
</>
const mug: Scene = k => <>
  <Ground r={62} /><path d="M158 56h14a20 20 0 0 1 0 46h-14" fill="none" stroke={k.P} strokeWidth="10" /><path d="M76 36h86v84a14 14 0 0 1-14 14H90a14 14 0 0 1-14-14z" fill="#fff" />
  <ellipse cx="119" cy="36" rx="43" ry="8" fill={k.P} /><path d="M76 116h86v4a14 14 0 0 1-14 14H90a14 14 0 0 1-14-14z" fill={k.A} /><Mark k={k} x={119} y={77} s={40} />
</>
const bottle = (tumbler: boolean): Scene => k => <>
  <Ground r={42} />
  {tumbler ? <><path d="M132 2l-8 24" stroke={k.A} strokeWidth="5" strokeLinecap="round" /><path d="M86 30h68l-8 104H94z" fill={k.P} /><rect x="82" y="22" width="76" height="11" rx="4" fill={k.A} /></>
    : <><rect x="106" y="6" width="28" height="18" rx="4" fill={k.A} /><path d="M104 24h32c0 12 14 14 14 30v72a8 8 0 0 1-8 8H98a8 8 0 0 1-8-8V54c0-16 14-18 14-30z" fill={k.P} /></>}
  <path d={tumbler ? 'M95 40l5 84' : 'M98 58v64'} stroke="#fff" strokeOpacity=".3" strokeWidth="4" strokeLinecap="round" /><Mark k={k} x={120} y={82} s={30} />
</>
const pens: Scene = k => <>
  {[[-14, k.A, 46], [0, k.P, 75]].map(([r, c, y]) => <g key={y} transform={`rotate(${-12 + Number(r) / 3} 120 75)`}>
    <rect x="42" y={Number(y) + 4} width="142" height="17" rx="8" fill="#000" opacity=".12" /><path d={`M184 ${y}l24 8.5-24 8.500z`} fill="#C9CDD6" /><rect x="36" y={y} width="150" height="17" rx="5" fill={String(c)} />
    <rect x="28" y={Number(y) + 4} width="10" height="9" rx="2" fill="#9AA0AC" /><rect x="40" y={Number(y) - 4} width="44" height="4" rx="2" fill="#9AA0AC" />
    <Name k={k} x={132} y={Number(y) + 12} w={86} max={9.5} fill="#fff" /></g>)}
</>
const browser: Scene = k => <>
  <Sheet x={30} y={16} w={180} h={118} r={8} /><path d="M30 24a8 8 0 0 1 8-8h164a8 8 0 0 1 8 8v8H30z" fill="#DFE2E8" />{[40, 48, 56].map(x => <circle key={x} cx={x} cy="24" r="2.6" fill="#9AA0AC" />)}
  <Mark k={k} x={52} y={44} s={17} /><Lines x={146} y={43} w={54} n={1} />
  <rect x="30" y="56" width="180" height="46" fill={k.P} /><Name k={k} x={42} y={77} w={110} max={13} fill="#fff" anchor="start" /><rect x="42" y="84" width="40" height="11" rx="4" fill={k.A} />
  {[42, 97, 152].map(x => <rect key={x} x={x} y="109" width="46" height="18" rx="3" fill={k.L} />)}
</>
const video: Scene = k => <>
  <Sheet x={32} y={16} w={176} h={112} r={8} fill={k.P} /><path d="M32 112l48-40 32 24 34-32 62 48v8a8 8 0 0 1-8 8H40a8 8 0 0 1-8-8z" fill={k.A} opacity=".75" />
  <Mark k={k} x={60} y={36} s={24} /><Play x={120} y={70} r={20} c={k.P} /><rect x="44" y="116" width="152" height="4" rx="2" fill="#fff" opacity=".5" /><rect x="44" y="116" width="58" height="4" rx="2" fill="#fff" />
</>
const reel: Scene = k => <>
  {[[56, -10], [184, 10]].map(([x, r]) => <g key={x} transform={`rotate(${r} ${x} 80)`}><Sheet x={x - 26} y={34} w={52} h={92} r={7} fill={k.A} /><Play x={x} y={80} r={10} c={k.A} /></g>)}
  <rect x="86" y="6" width="68" height="138" rx="12" fill="#23262F" /><rect x="91" y="11" width="58" height="128" rx="8" fill={k.P} /><Mark k={k} x={120} y={36} s={24} /><Play x={120} y={76} r={14} c={k.P} />
  <Name k={k} x={120} y={118} w={52} max={8} fill="#fff" /><rect x="98" y="127" width="44" height="3" rx="1.5" fill={k.A} />
</>
const logo: Scene = k => <>
  <Sheet x={44} y={14} w={152} h={122} r={8} />{[40, 70, 100].map(y => <path key={y} d={`M44 ${y}h152`} stroke={k.L} strokeWidth="1.5" />)}{[82, 120, 158].map(x => <path key={x} d={`M${x} 14v122`} stroke={k.L} strokeWidth="1.5" />)}
  <Mark k={k} x={120} y={64} s={56} /><Name k={k} x={120} y={110} w={130} max={13} fill={k.P} /><circle cx="110" cy="124" r="5" fill={k.P} /><circle cx="124" cy="124" r="5" fill={k.A} />
</>
const photo: Scene = k => <>
  <g transform="rotate(-4 120 75)"><Sheet x={42} y={18} w={156} h={112} /><rect x="50" y="26" width="140" height="96" fill={k.L} /><rect x="120" y="26" width="70" height="96" fill={mix(k.A, '#FFFFFF', 0.35)} />
    <circle cx="160" cy="48" r="9" fill="#fff" /><path d="M50 122V100l34-28 30 26 26-20 50 32v12z" fill={k.P} /><path d="M50 26h70v96H50z" fill="#8A8F9B" opacity=".5" /><path d="M120 22v104" stroke="#fff" strokeWidth="3" /><circle cx="120" cy="74" r="9" fill="#fff" /><path d="M117 70l-4 4 4 4M123 70l4 4-4 4" stroke={k.P} strokeWidth="1.8" fill="none" /></g>
</>
const mail: Scene = k => <>
  <Sheet x={48} y={34} w={144} h={96} r={8} /><path d="M50 38l70 54 70-54" fill={k.L} stroke={k.P} strokeWidth="4" strokeLinejoin="round" /><Mark k={k} x={120} y={54} s={28} />
  <Name k={k} x={120} y={120} w={124} max={11} fill={k.P} /><circle cx="190" cy="34" r="14" fill={k.A} /><path d="M184 34l4 5 8-9" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" />
</>
const clock: Scene = k => <>
  <Ground r={56} /><circle cx="120" cy="74" r="58" fill={k.P} /><circle cx="120" cy="74" r="48" fill="#fff" /><path d="M120 74V26a48 48 0 0 1 41.6 72z" fill={k.L} />
  {Array.from({ length: 12 }, (_, i) => <path key={i} d="M120 30v6" stroke={k.P} strokeWidth="2.5" transform={`rotate(${i * 30} 120 74)`} />)}<path d="M120 74V42M120 74l24 14" stroke={k.A} strokeWidth="5" strokeLinecap="round" /><circle cx="120" cy="74" r="5" fill={k.P} />
</>
const promo: Scene = k => <>
  {[[40, 30], [204, 40], [34, 108], [210, 112]].map(([x, y], i) => <path key={x} d={star(x, y, i % 2 ? 9 : 12)} fill={k.A} />)}
  <g transform="rotate(-4 120 75)"><Sheet x={58} y={20} w={124} h={108} r={8} fill={k.P} /><rect x="65" y="27" width="110" height="94" rx="5" fill="none" stroke={k.A} strokeWidth="2" strokeDasharray="5 4" />
    <Mark k={k} x={120} y={56} s={38} /><Name k={k} x={120} y={95} w={98} max={12} fill="#fff" /><rect x="92" y="103" width="56" height="10" rx="5" fill={k.A} /></g>
</>

const ART: Record<string, Scene> = {
  'business-cards': cards, 'appointment-cards': cards, 'thank-you-cards': postcard, postcards: postcard, letterhead: letter, flyers: flyer, 'rack-cards': flyer, menus: flyer, 'print-design': flyer,
  'one-pager': onePager, brochures: brochure, 'door-hangers': hanger, envelopes: envelope, notepads: notepad,
  'yard-signs': yardSign, 'job-site-sign': yardSign, 'a-frame': aFrame, 'vinyl-banner': banner, 'trade-show-banner': standBanner, 'table-throw': table, 'window-lettering': storefront, 'lobby-sign': wallSign,
  'truck-wrap': van, 'vehicle-magnets': van, polos: shirt(false), 'safety-vests': shirt(true), hats: hat, 'name-badges': badge, lanyards: badge,
  'shopping-bags': bag(false), 'tote-bags': bag(true), 'boxes-tissue': box(false), 'gift-boxes': box(true), stickers, magnets: stickers, 'equipment-decals': stickers,
  mugs: mug, 'water-bottles': bottle(false), tumblers: bottle(true), pens,
  'sales-deck': deck, 'loyalty-program': loyalty, 'new-site': browser, widget: browser, 'hero-video': video, explainer: video, reel, 'reels-monthly': reel,
  'logo-design': logo, 'animated-logo': logo, 'photo-cleanup': photo, mailbox: mail, 'extra-hours': clock, 'seasonal-promo': promo,
}
/** For items added to the catalog later: a picture that suits their group. */
const BY_CATEGORY: Record<string, Scene> = {
  'Website and content add-ons': browser, 'Print essentials': letter, Signage: yardSign, 'Vehicle and field': van, 'Promotional goods': mug, 'Packaging and in-store': bag(false),
}

export function ItemArt({ id, category, kit }: { id: string; category: string; kit: ArtKit }) {
  // Keep both colors visible on white paper, whatever the client picked.
  const P = readable(hx(kit.primary_color, '#1A2744'), '#FFFFFF', 4.5)
  const A = readable(hx(kit.accent_color, '#B8860B'), '#FFFFFF', 1.8)
  const draw = (Object.hasOwn(ART, id) ? ART[id] : undefined) ?? BY_CATEGORY[category] ?? promo
  return (
    <svg className="art" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width={W} height={H} fill={mix(A, '#FFFFFF', 0.72)} />
      {draw({ P, A, L: mix(A, '#FFFFFF', 0.82), kit })}
    </svg>
  )
}
