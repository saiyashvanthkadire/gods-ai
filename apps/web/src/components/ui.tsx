import { type ButtonHTMLAttributes, type PropsWithChildren, type ReactNode } from 'react';
import { ArrowRight, Check, CircleAlert, LoaderCircle, Plus } from 'lucide-react';
import { Volume2 } from 'lucide-react';

export function PageHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return <div className="page-header"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>;
}

export function Card({ children, className = '' }: PropsWithChildren<{ className?: string }>) { return <section className={`panel ${className}`}>{children}</section>; }

export function AmmaCard({ children, tone = 'Gentle', onPlay }: PropsWithChildren<{ tone?: string;onPlay?:()=>void }>) {
  return <section className="amma-card" aria-live="polite"><div className="amma-card-top"><span className="avatar-medium">A</span><div><b>Amma</b><small>{tone}</small></div><span className="tone-pill">A little reminder</span>{onPlay&&<button className="message-play" onClick={onPlay} aria-label="Play Amma voice message"><Volume2 size={16}/></button>}</div><p>{children}</p></section>;
}

export function Stat({ icon, value, label, color = 'terracotta', sub }: { icon: ReactNode; value: string; label: string; color?: string; sub?: string }) {
  return <div className="stat-card"><span className={`stat-icon ${color}`}>{icon}</span><div><b>{value}</b><span>{label}</span>{sub && <small>{sub}</small>}</div></div>;
}

export function Badge({ children, tone = 'neutral' }: PropsWithChildren<{ tone?: 'neutral'|'success'|'warning'|'soft' }>) { return <span className={`badge ${tone}`}>{children}</span>; }

export function Button({ children, variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary'|'secondary'|'ghost'|'danger' }) {
  return <button className={`button ${variant} ${className}`} {...props}>{children}</button>;
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return <div className="empty-state"><span className="empty-icon"><CircleAlert size={21}/></span><b>{title}</b><p>{body}</p>{action}</div>;
}

export function Skeleton({ width = '100%', height = 20 }: { width?: string; height?: number }) { return <span className="skeleton" style={{ width, height }} aria-hidden="true"/>; }

export function SectionTitle({ title, action }: { title: string; action?: ReactNode }) { return <div className="section-title"><h2>{title}</h2>{action}</div>; }

export function CheckButton({ checked, onClick, children }: PropsWithChildren<{ checked: boolean; onClick: () => void }>) {
  return <button className={`check-row ${checked?'checked':''}`} aria-pressed={checked} onClick={onClick}><span className="check-box">{checked && <Check size={14}/>}</span><span>{children}</span></button>;
}

export function AddButton({ children = 'Add', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) { return <Button {...props}><Plus size={17}/>{children}<ArrowRight size={15}/></Button>; }

export function LoadingMark() { return <LoaderCircle className="spin" size={18} aria-label="Loading"/>; }
