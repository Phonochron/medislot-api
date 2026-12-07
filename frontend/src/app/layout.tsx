import { useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  CalendarDays,
  HeartPulse,
  LogOut,
  Search,
  UserRound,
  House,
} from 'lucide-react';
import { useSession } from './session';
import { Button } from '../components/ui';

export function Layout() {
  const { session, signOut } = useSession();
  const location = useLocation();
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    main.current?.focus();
  }, [location.pathname]);
  return (
    <>
      <a className="skip-link" href="#main">
        Lewati ke konten
      </a>
      <header className="site-header">
        <div className="header-inner">
          <Link
            className="brand"
            to={session ? '/home' : '/'}
            aria-label={
              session ? 'MediSlot, beranda pasien' : 'MediSlot, cari dokter'
            }
          >
            <span className="brand-icon">
              <HeartPulse size={25} />
            </span>
            <span>
              Medi<span className="brand-accent">Slot</span>
            </span>
          </Link>
          <nav className="main-nav" aria-label="Navigasi utama">
            {session && (
              <NavLink to="/home">
                <House size={17} aria-hidden="true" />
                Beranda
              </NavLink>
            )}
            <NavLink to="/" end>
              <Search size={17} />
              Cari dokter
            </NavLink>
            <NavLink to="/appointments">
              <CalendarDays size={17} />
              Appointment saya
            </NavLink>
          </nav>
          <div className="account-nav">
            {session ? (
              <>
                <NavLink
                  to="/profile"
                  aria-label="Profil saya"
                  className="profile-link"
                >
                  <UserRound size={18} />
                  <span>Profil saya</span>
                </NavLink>
                <Button
                  variant="quiet"
                  onClick={signOut}
                  aria-label="Keluar dari sesi"
                >
                  <LogOut size={18} />
                </Button>
              </>
            ) : (
              <Link className="button button-secondary" to="/login">
                Masuk
              </Link>
            )}
          </div>
        </div>
      </header>
      <div className="demo-notice">
        Demo portofolio. Gunakan data sintetis, bukan data pribadi atau medis.
        Tidak ada layanan klinik atau notifikasi nyata.
      </div>
      <main id="main" className="main-content" tabIndex={-1} ref={main}>
        <div className="page-transition" key={location.pathname}>
          <Outlet />
        </div>
      </main>
      <footer className="site-footer">
        <span className="brand-small">MediSlot</span>
        <span>Demo portofolio · gunakan data sintetis</span>
        <Link to="/clinic">Informasi klinik demo</Link>
        <span>Semua waktu ditampilkan dalam WIB</span>
      </footer>
    </>
  );
}
