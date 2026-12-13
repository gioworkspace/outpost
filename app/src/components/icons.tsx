// Line icons (stroke 1.6px) matching the reference row/category glyphs.
import type { Category } from '../../../shared/types';

type P = { className?: string; title?: string };
const S = ({ children, className = 'ico', title }: P & { children: React.ReactNode }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>{title ? <title>{title}</title> : null}{children}</svg>
);
export const Chevron = () => <svg className="chev" viewBox="0 0 9 15" aria-hidden="true"><path d="M1.5 1.5 7.5 7.5 1.5 13.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
export const CloudBolt = (p: P) => <S {...p}><path d="M7 17.5h-.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6-1.3A4 4 0 0 1 18 16.4" /><path d="m12.5 13-2 3.5h3l-2 3.5" /></S>;
export const Snow = (p: P) => <S {...p}><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5M3.6 10.4l3.4.9-.9 3.4M20.4 13.6l-3.4-.9.9-3.4M6.1 9.3 7 12.7l-3.4.9M17.9 14.7 17 11.3l3.4-.9" /></S>;
export const Antenna = (p: P) => <S {...p}><path d="M12 10v12M9 22l3-12 3 12M10 17h4" /><circle cx="12" cy="8" r="1.6" /><path d="M8.5 4.5a5 5 0 0 0 0 7M15.5 4.5a5 5 0 0 1 0 7M6 2a8.5 8.5 0 0 0 0 12M18 2a8.5 8.5 0 0 1 0 12" /></S>;
export const Box = (p: P) => <S {...p}><path d="M12 2.5 21 7v10l-9 4.5L3 17V7z" /><path d="M3 7l9 4.5L21 7M12 11.5v10" /></S>;
export const Globe = (p: P) => <S {...p}><circle cx="12" cy="12" r="9.5" /><path d="M2.5 12h19M12 2.5c3 3.2 3 15.8 0 19M12 2.5c-3 3.2-3 15.8 0 19" /></S>;
export const Fuel = (p: P) => <S {...p}><path d="M4 21V4.5A1.5 1.5 0 0 1 5.5 3h7A1.5 1.5 0 0 1 14 4.5V21M3 21h12M6.5 6h5v4h-5zM14 9h2.5a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 0 3 0V8l-3-3" /></S>;
export const Virus = (p: P) => <S {...p}><circle cx="12" cy="12" r="5" /><path d="M12 7V3.5M12 20.5V17M7 12H3.5M20.5 12H17M8.5 8.5 6 6M18 18l-2.5-2.5M8.5 15.5 6 18M18 6l-2.5 2.5" /><circle cx="10.5" cy="11" r=".6" /><circle cx="13.5" cy="13" r=".6" /></S>;
export const Bolt = (p: P) => <S {...p}><path d="M13.5 2 5 13.5h6L10 22l8.5-11.5h-6z" /></S>;
export const Water = (p: P) => <S {...p}><path d="M12 2.5S5.5 10 5.5 14.5a6.5 6.5 0 0 0 13 0C18.5 10 12 2.5 12 2.5z" /></S>;
export const Heat = (p: P) => <S {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" /></S>;
export const Wind = (p: P) => <S {...p}><path d="M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3M3 12h7" /></S>;
export const Quake = (p: P) => <S {...p}><path d="M2 12h4l2-5 3 10 3-12 2 7h6" /></S>;
export const Layers = (p: P) => <S {...p}><path d="M12 3 2.5 8 12 13l9.5-5z" /><path d="m2.5 12 9.5 5 9.5-5M2.5 16l9.5 5 9.5-5" /></S>;
export const Pulse = (p: P) => <S {...p}><path d="M2 12h4l2-4 3 9 3-12 2 7h6" /></S>;
export const Info = (p: P) => <S {...p}><circle cx="12" cy="12" r="9.5" /><path d="M12 11v6M12 7.5v.5" /></S>;
export const Alert = (p: P) => <S {...p}><path d="M12 3 2 20.5h20z" /><path d="M12 10v5M12 17.5v.5" /></S>;
export const Trend = (p: P) => <S {...p}><path d="m3 17 6-6 4 4 8-8M15 7h6v6" /></S>;
export const Calendar = (p: P) => <S {...p}><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></S>;
export const Plus = (p: P) => <S {...p}><path d="M12 5v14M5 12h14" /></S>;
export const Minus = (p: P) => <S {...p}><path d="M5 12h14" /></S>;
export const Locate = (p: P) => <S {...p}><circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="2" /><path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" /></S>;
export const Clock = (p: P) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></S>;

export function CategoryIcon({ category, className }: { category: Category; className?: string }) {
  switch (category) {
    case 'weather': return <CloudBolt className={className} />;
    case 'disaster': return <Quake className={className} />;
    case 'infrastructure': return <Antenna className={className} />;
    case 'supply': return <Box className={className} />;
    case 'fuel': return <Fuel className={className} />;
    case 'geopolitics': return <Globe className={className} />;
    case 'health': return <Virus className={className} />;
    default: return <Info className={className} />;
  }
}
export function AdviceIcon({ icon }: { icon: string }) {
  const m: Record<string, () => JSX.Element> = { snow: () => <Snow />, cold: () => <Snow />, fuel: () => <Fuel />, virus: () => <Virus />, bolt: () => <Bolt />, box: () => <Box />, water: () => <Water />, heat: () => <Heat />, wind: () => <Wind />, quake: () => <Quake /> };
  return (m[icon] ?? (() => <Info />))();
}
