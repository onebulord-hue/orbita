// Ícones do Órbita: traço fino (Lucide), sem emoji. Use sempre <Ico name="..." />.
import {
  AlertTriangle, AppWindow, ArrowLeftRight, Banknote, Bell, Bike, BookOpen, Briefcase, CalendarDays, Car, ChartPie, Check, ChevronLeft,
  ChevronRight, CircleHelp, Clock, Cloud, CreditCard, Droplet, Dumbbell, FileText, Flame, Gamepad2, Gift, GraduationCap, HeartPulse, House,
  Info, Landmark, Laptop, Layers, Lightbulb, Link2, LogOut, Music, Package, Pencil, Percent, Pill, Plus, Receipt, ReceiptText, Repeat2,
  Scale, Settings, ShieldCheck, ShoppingBag, ShoppingCart, Smartphone, Sparkles, Store, Tag, Target, TrendingDown, TrendingUp, Tv, Undo2,
  User, UserRound, Utensils, Wallet, Wifi, X, Zap, Minus, Search, SlidersHorizontal, ScrollText, ArrowDownWideNarrow,
  Folder, FolderOpen, Upload, Download, Camera, ExternalLink, Paperclip, ShieldAlert, ChartColumn, ChartLine, type LucideIcon,
} from 'lucide-react'

const MAP: Record<string, LucideIcon> = {
  'alert': AlertTriangle, app: AppWindow, transfer: ArrowLeftRight, cash: Banknote, bell: Bell, bike: Bike, book: BookOpen, briefcase: Briefcase,
  calendar: CalendarDays, car: Car, pie: ChartPie, bars: ChartColumn, lines: ChartLine, check: Check, back: ChevronLeft, chevron: ChevronRight, help: CircleHelp, clock: Clock,
  cloud: Cloud, card: CreditCard, droplet: Droplet, dumbbell: Dumbbell, file: FileText, flame: Flame, game: Gamepad2, gift: Gift,
  education: GraduationCap, health: HeartPulse, house: House, info: Info, bank: Landmark, laptop: Laptop, layers: Layers, bulb: Lightbulb,
  link: Link2, logout: LogOut, music: Music, package: Package, pencil: Pencil, percent: Percent, pill: Pill, plus: Plus, minus: Minus,
  receipt: Receipt, bill: ReceiptText, repeat: Repeat2, scale: Scale, settings: Settings, shield: ShieldCheck, bag: ShoppingBag,
  cart: ShoppingCart, phone: Smartphone, claude: Sparkles, store: Store, tag: Tag, target: Target, down: TrendingDown, up: TrendingUp,
  tv: Tv, undo: Undo2, user: User, person: UserRound, food: Utensils, wallet: Wallet, wifi: Wifi, close: X, zap: Zap,
  search: Search, filter: SlidersHorizontal, list: ScrollText, sort: ArrowDownWideNarrow,
  folder: Folder, folderOpen: FolderOpen, upload: Upload, download: Download, camera: Camera, external: ExternalLink, clip: Paperclip, shieldAlert: ShieldAlert,
}

export function Ico({ name, size = 20, stroke = 1.8, className }: { name: string; size?: number; stroke?: number; className?: string }) {
  const C = MAP[name] || Package
  return <C size={size} strokeWidth={stroke} className={className} aria-hidden />
}

/** Ícone dentro de um quadrado (linhas de lista). */
export function IconBox({ name, size = 38, tone }: { name: string; size?: number; tone?: 'pos' | 'neg' | 'warn' | 'accent' }) {
  return (
    <span className={`ibox ${tone || ''}`} style={{ width: size, height: size }}>
      <Ico name={name} size={Math.round(size * 0.5)} />
    </span>
  )
}

/** Categoria de Finanças → ícone */
export const CAT_ICON: Record<string, string> = {
  Alimentação: 'food', Mercado: 'cart', Transporte: 'car', Moradia: 'house', Contas: 'bulb', Saúde: 'health', Lazer: 'game', Compras: 'bag',
  Educação: 'education', Assinaturas: 'tv', 'Juros e tarifas': 'percent', Outros: 'package', Salário: 'briefcase', Freela: 'laptop',
  Vendas: 'tag', Investimentos: 'up', Presente: 'gift', Reembolso: 'undo',
}
export const catIcon = (c?: string) => CAT_ICON[c || ''] || 'package'

/** Assinaturas conhecidas ganham a cor da marca (quadrado com a inicial). */
const BRANDS: [RegExp, string][] = [
  [/netflix/i, '#E50914'], [/spotify/i, '#1DB954'], [/youtube/i, '#FF0000'], [/prime|amazon/i, '#00A8E1'], [/disney/i, '#113CCF'],
  [/max\b|hbo/i, '#5822B4'], [/globo/i, '#F15A24'], [/apple|icloud/i, '#555555'], [/google/i, '#4285F4'], [/microsoft|xbox|office/i, '#107C10'],
  [/tim\b/i, '#004691'], [/vivo/i, '#660099'], [/claro/i, '#DA291C'], [/oi\b/i, '#F6A800'], [/ifood/i, '#EA1D2C'], [/uber/i, '#222222'],
  [/chatgpt|openai/i, '#10A37F'], [/claude|anthropic/i, '#D97757'], [/playstation|psn/i, '#003791'], [/deezer/i, '#A238FF'], [/canva/i, '#00C4CC'],
  [/smart ?fit/i, '#FFB800'], [/mercado/i, '#00A6E6'], [/nubank/i, '#820AD1'],
]
export const brandColor = (name?: string | null) => BRANDS.find(([r]) => r.test(name || ''))?.[1]

export function BrandBox({ name, icon, size = 38 }: { name?: string | null; icon: string; size?: number }) {
  const c = brandColor(name)
  if (!c) return <IconBox name={icon} size={size} />
  return <span className="ibox logo" style={{ width: size, height: size, background: c, fontSize: size * 0.42 }}>{(name || '?').trim()[0].toUpperCase()}</span>
}
