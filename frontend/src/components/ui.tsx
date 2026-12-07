import type { ButtonHTMLAttributes, ReactNode } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  LoaderCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { errorMessage } from '../api/client';
import type { PageMeta, AppointmentStatus } from '../api/types';
import { initials } from '../lib/date';

export function Button({
  children,
  busy,
  variant = 'primary',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  busy?: boolean;
  variant?: 'primary' | 'secondary' | 'danger' | 'quiet';
}) {
  return (
    <button
      {...props}
      disabled={props.disabled || busy}
      className={`button button-${variant} ${props.className || ''}`}
      aria-busy={busy}
    >
      {busy && <LoaderCircle size={17} className="spin" aria-hidden="true" />}
      {children}
    </button>
  );
}
export function Alert({
  children,
  success = false,
}: {
  children: ReactNode;
  success?: boolean;
}) {
  const Icon = success ? CheckCircle2 : AlertCircle;
  return (
    <div
      className={`alert ${success ? 'alert-success' : ''}`}
      role={success ? 'status' : 'alert'}
    >
      <Icon size={20} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}
export function QueryError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <Alert>
      <p>{errorMessage(error)}</p>
      <Button variant="secondary" onClick={retry}>
        Coba lagi
      </Button>
    </Alert>
  );
}
export function Loading({ label = 'Memuat data…' }: { label?: string }) {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" size={22} aria-hidden="true" />
      {label}
    </div>
  );
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-symbol" aria-hidden="true">
        ＋
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
export function Avatar({
  name,
  large = false,
}: {
  name: string;
  large?: boolean;
}) {
  return (
    <div className={`avatar ${large ? 'avatar-large' : ''}`} aria-hidden="true">
      {initials(name)}
    </div>
  );
}
export const statusLabels: Record<AppointmentStatus, string> = {
  CONFIRMED: 'Terkonfirmasi',
  CANCELLED: 'Dibatalkan',
  COMPLETED: 'Selesai',
  NO_SHOW: 'Tidak hadir',
};
export function Status({ status }: { status: AppointmentStatus }) {
  return (
    <span className={`status status-${status.toLowerCase()}`}>
      {statusLabels[status]}
    </span>
  );
}
export function BackLink({
  to,
  children,
}: {
  to: string;
  children: ReactNode;
}) {
  return (
    <Link className="back-link" to={to}>
      <ArrowLeft size={16} />
      {children}
    </Link>
  );
}
export function Pagination({
  meta,
  page,
  onPage,
}: {
  meta?: PageMeta;
  page: number;
  onPage: (value: number) => void;
}) {
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <nav className="pagination" aria-label="Halaman hasil">
      <Button
        variant="secondary"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        <ArrowLeft size={16} />
        Sebelumnya
      </Button>
      <span>
        Halaman {page} dari {meta.totalPages}
      </span>
      <Button
        variant="secondary"
        disabled={page >= meta.totalPages}
        onClick={() => onPage(page + 1)}
      >
        Berikutnya
        <ArrowRight size={16} />
      </Button>
    </nav>
  );
}
