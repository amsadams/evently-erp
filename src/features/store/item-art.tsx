import * as React from "react";

/** Built-in drawings of hire stock, used until a photo is uploaded. Every drawing stands on y=120 so items sit on the shelf. */
type Art = (c: { a: string; d: string; l: string }) => React.ReactNode;
const METAL = "#8d979c", DARK = "#2b3336", PALE = "#f4f1ea";

const ART: Record<string, Art> = {
  chair: ({ a, d }) => <><path d="M52 118 56 72M108 118l-4-46M62 118l3-46M98 118l-3-46" stroke="#c39a45" strokeWidth="4.5" strokeLinecap="round" /><path d="M56 70V26c0-8 6-12 24-12s24 4 24 12v44" fill="none" stroke="#c39a45" strokeWidth="5" /><path d="M63 30c0-5 5-8 17-8s17 3 17 8v28H63z" fill={a} /><rect x="50" y="64" width="60" height="13" rx="6" fill={d} /></>,
  table: ({ l }) => <><path d="M24 58h112l8 61H16z" fill={PALE} /><path d="M40 60l-6 59M62 60l-3 59M98 60l3 59M120 60l6 59" stroke="#d9d3c5" strokeWidth="2.5" /><ellipse cx="80" cy="57" rx="58" ry="13" fill="#fff" /><ellipse cx="80" cy="56" rx="46" ry="8.5" fill={l} opacity=".5" /></>,
  sofa: ({ a, d, l }) => <><path d="M30 112v7M130 112v7" stroke={DARK} strokeWidth="5" strokeLinecap="round" /><rect x="26" y="48" width="108" height="52" rx="12" fill={a} /><rect x="36" y="74" width="43" height="24" rx="6" fill={l} /><rect x="81" y="74" width="43" height="24" rx="6" fill={l} /><rect x="14" y="66" width="22" height="48" rx="10" fill={d} /><rect x="124" y="66" width="22" height="48" rx="10" fill={d} /><rect x="30" y="96" width="100" height="18" rx="4" fill={d} /></>,
  parcan: ({ a }) => <><path d="M48 118 80 92l32 26" fill="none" stroke={METAL} strokeWidth="5" strokeLinecap="round" /><path d="M52 40c-6 34 8 54 28 54s34-20 28-54" fill="none" stroke={METAL} strokeWidth="5" /><path d="M58 34h44l6 42H52z" fill={DARK} /><ellipse cx="80" cy="76" rx="28" ry="9" fill={a} /><circle cx="70" cy="75" r="3.5" fill="#fff" opacity=".85" /><circle cx="80" cy="78" r="3.5" fill="#fff" opacity=".85" /><circle cx="90" cy="75" r="3.5" fill="#fff" opacity=".85" /></>,
  mover: ({ a }) => <><rect x="48" y="98" width="64" height="21" rx="4" fill={DARK} /><rect x="56" y="104" width="22" height="8" rx="2" fill={a} /><path d="M52 98V60M108 98V60" stroke={DARK} strokeWidth="11" strokeLinecap="round" /><g transform="rotate(-24 80 58)"><rect x="60" y="28" width="40" height="56" rx="14" fill="#444e52" /><ellipse cx="80" cy="29" rx="18" ry="7" fill={a} /></g></>,
  mic: ({ a }) => <><ellipse cx="80" cy="117" rx="26" ry="4" fill={DARK} /><path d="M80 116V74" stroke={METAL} strokeWidth="4" /><g transform="rotate(32 80 62)"><path d="M73 46h14l-3 50h-8z" fill={DARK} /><rect x="75" y="60" width="10" height="6" fill={a} /><circle cx="80" cy="35" r="15" fill={METAL} /><path d="M67 30h26M65 37h30M72 23v24M80 20v30M88 23v24" stroke="#5f696d" strokeWidth="1.5" /></g></>,
  arch: ({ a, l }) => <><path d="M40 119V56a40 40 0 0 1 80 0v63" fill="none" stroke="#c39a45" strokeWidth="5" /><path d="M32 119h18M110 119h18" stroke="#c39a45" strokeWidth="5" strokeLinecap="round" />{[[40, 64, 9], [42, 46, 11], [52, 30, 12], [68, 19, 11], [84, 16, 9], [33, 54, 7], [60, 40, 7], [44, 78, 7]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={["#e7a5a0", "#f6e3d8", a, l][i % 4]} />)}</>,
  fabric: ({ l }) => <><path d="M34 104h92v15H34z" fill="#e6dfcf" /><rect x="28" y="84" width="104" height="22" rx="11" fill={PALE} /><circle cx="121" cy="95" r="11" fill="#d8cfb9" /><circle cx="121" cy="95" r="4" fill={METAL} /><rect x="36" y="62" width="88" height="22" rx="11" fill={l} /><circle cx="113" cy="73" r="11" fill="#fff" opacity=".55" /><circle cx="113" cy="73" r="4" fill={METAL} /></>,
  truss: () => <g fill="none" stroke={METAL} strokeWidth="5" strokeLinejoin="round"><path d="M10 84h140M10 116h140" /><path d="M14 116l19-32 19 32 19-32 19 32 19-32 19 32 19-32" strokeWidth="3" /><path d="M12 80v40M148 80v40" strokeWidth="6" /></g>,
  generator: ({ a, d }) => <><rect x="14" y="44" width="132" height="66" rx="5" fill={a} /><rect x="14" y="44" width="132" height="12" rx="5" fill={d} /><path d="M24 68h38M24 76h38M24 84h38M24 92h38" stroke={d} strokeWidth="4" /><rect x="76" y="66" width="28" height="32" rx="2" fill={DARK} /><circle cx="84" cy="75" r="3.5" fill="#ffc65c" /><circle cx="95" cy="75" r="3.5" fill="#fff" /><rect x="112" y="66" width="24" height="38" rx="2" fill={d} /><path d="M120 44V30h12" fill="none" stroke={METAL} strokeWidth="6" /><path d="M10 113h140" stroke={DARK} strokeWidth="9" strokeLinecap="round" /></>,
  screen: ({ a, l }) => <><path d="M40 118h26M94 118h26M53 118V98M107 118V98" stroke={DARK} strokeWidth="5" strokeLinecap="round" /><rect x="16" y="22" width="128" height="78" fill={DARK} /><path d="M20 26h120v70H20z" fill={a} /><path d="M20 96l34-40 24 25 20-19 42 34z" fill={l} opacity=".8" /><circle cx="116" cy="45" r="8" fill="#ffc65c" /><path d="M60 26v70M100 26v70M20 61h120" stroke={DARK} strokeWidth="1.2" /></>,
  candle: ({ l }) => <>{[[46, 62], [80, 38], [114, 72]].map(([x, y]) => <g key={x}><path d={`M${x} ${y}V116`} stroke="#c39a45" strokeWidth="5" /><ellipse cx={x} cy="116" rx="14" ry="4" fill="#c39a45" /><rect x={x - 11} y={y - 3} width="22" height="5" rx="2.5" fill="#c39a45" /><rect x={x - 7} y={y - 23} width="14" height="20" rx="1.5" fill={PALE} stroke={l} /><path d={`M${x} ${y - 36}c5 6 4 11 0 11s-5-5 0-11Z`} fill="#ffb03a" /></g>)}</>,
  speaker: ({ a }) => <><rect x="48" y="16" width="64" height="103" rx="5" fill={DARK} /><circle cx="80" cy="84" r="24" fill="#465054" /><circle cx="80" cy="84" r="9" fill={a} /><circle cx="80" cy="40" r="12" fill="#465054" /><circle cx="80" cy="40" r="4" fill={a} /></>,
  tent: ({ a }) => <><path d="M24 60v59M136 60v59" stroke={METAL} strokeWidth="5" /><path d="M80 14 146 60H14z" fill="#fff" /><path d="M80 14 104 60H56z" fill={a} opacity=".85" /><path d="M14 60h132v11l-11-5-11 5-11-5-11 5-11-5-11 5-11-5-11 5-11-5-11 5-11-5-11 5z" fill={PALE} /></>,
  crate: ({ a, d }) => <><rect x="26" y="42" width="108" height="77" rx="5" fill={DARK} /><path d="M26 64h108" stroke={METAL} strokeWidth="4" /><rect x="50" y="78" width="60" height="24" rx="2" fill={a} /><path d="M58 87h44M58 94h28" stroke={d} strokeWidth="3" /><path d="M66 42v-9h28v9" fill="none" stroke={METAL} strokeWidth="5" /></>,
};
const RULES: [RegExp, keyof typeof ART][] = [
  [/chair|stool|seat/i, "chair"], [/sofa|lounge|couch|settee/i, "sofa"], [/table|desk|counter|buffet/i, "table"], [/moving|beam|spot/i, "mover"], [/par\b|light|lamp|wash/i, "parcan"],
  [/mic/i, "mic"], [/speaker|sub\b|audio|sound/i, "speaker"], [/screen|led|display|projector|visual/i, "screen"], [/generator|power|ups/i, "generator"], [/truss|stag|riser|platform/i, "truss"],
  [/arch|flor|flower|backdrop/i, "arch"], [/drap|fabric|linen|cloth|carpet/i, "fabric"], [/candle|stand|lantern|decor/i, "candle"], [/tent|canopy|marquee|umbrella/i, "tent"], [/furniture/i, "chair"],
];

export function ItemArt({ name, category, className }: { name: string; category: string; className?: string }) {
  const kind = (RULES.find(([r]) => r.test(name)) ?? RULES.find(([r]) => r.test(category)))?.[1] ?? "crate";
  const a = "var(--store, #0f5c4d)";
  return <svg viewBox="0 0 160 120" className={className} role="img" aria-label={`Drawing of ${name}`}>{ART[kind]({ a, d: `color-mix(in oklab, ${a} 72%, #10201c)`, l: `color-mix(in oklab, ${a} 45%, #fff)` })}</svg>;
}

/** Photo when there is one, otherwise the drawing. Only inline raster images are ever rendered. */
export function ItemPicture({ item, className }: { item: { name: string; category: string; image?: string }; className?: string }) {
  if (item.image && /^data:image\/(webp|jpeg|png);base64,/.test(item.image)) {
    // eslint-disable-next-line @next/next/no-img-element -- data URL: nothing for the image optimiser to fetch
    return <img src={item.image} alt={item.name} className={className} style={{ objectFit: "contain", objectPosition: "bottom" }} />;
  }
  return <ItemArt name={item.name} category={item.category} className={className} />;
}
