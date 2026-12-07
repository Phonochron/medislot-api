import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { useSession } from './session';
import { Layout } from './layout';
import { DirectoryPage } from '../features/doctors/directory-page';
import { DoctorPage } from '../features/doctors/doctor-page';
import { AuthPage } from '../features/auth/auth-page';
import { AppointmentsPage } from '../features/appointments/appointments-page';
import { AppointmentPage } from '../features/appointments/appointment-page';
import { ProfilePage } from '../features/profile/profile-page';
import { HomePage } from '../features/home/home-page';
import { ClinicPage } from '../features/clinic/clinic-page';
import { Empty, BackLink } from '../components/ui';
import type { ReactNode } from 'react';

function PatientOnly({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const location = useLocation();
  return session ? (
    children
  ) : (
    <Navigate to="/login" replace state={{ from: location.pathname }} />
  );
}
export function Router() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<DirectoryPage />} />
          <Route path="clinic" element={<ClinicPage />} />
          <Route
            path="home"
            element={
              <PatientOnly>
                <HomePage />
              </PatientOnly>
            }
          />
          <Route path="doctors/:doctorId" element={<DoctorPage />} />
          <Route path="login" element={<AuthPage key="login" />} />
          <Route
            path="register"
            element={<AuthPage key="register" register />}
          />
          <Route
            path="appointments"
            element={
              <PatientOnly>
                <AppointmentsPage />
              </PatientOnly>
            }
          />
          <Route
            path="appointments/:appointmentId"
            element={
              <PatientOnly>
                <AppointmentPage />
              </PatientOnly>
            }
          />
          <Route
            path="profile"
            element={
              <PatientOnly>
                <ProfilePage />
              </PatientOnly>
            }
          />
          <Route
            path="*"
            element={
              <>
                <BackLink to="/">Ke pencarian dokter</BackLink>
                <Empty title="Halaman tidak ditemukan">
                  Alamat halaman ini tidak tersedia. Silakan kembali ke
                  pencarian dokter.
                </Empty>
              </>
            }
          />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
