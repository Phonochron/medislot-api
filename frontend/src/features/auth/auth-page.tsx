import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { HeartPulse, Eye, EyeOff } from 'lucide-react';
import { ApiError, errorMessage, request } from '../../api/client';
import type { LoginResult } from '../../api/types';
import { useSession } from '../../app/session';
import { Alert, Button } from '../../components/ui';
import { passwordValid } from '../../lib/date';

export function AuthPage({ register = false }: { register?: boolean }) {
  const [showPassword, setShowPassword] = useState(false);
  const [validation, setValidation] = useState('');
  const [createdEmail, setCreatedEmail] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn, notice } = useSession();
  const candidate = (location.state as { from?: string } | null)?.from;
  const destination =
    candidate &&
    /^\/(home|appointments(?:\/[^/]+)?|doctors\/[^/]+|profile)$/.test(candidate)
      ? candidate
      : '/home';
  const mutation = useMutation({
    mutationFn: async (data: {
      email: string;
      password: string;
      fullName?: string;
    }) => {
      if (register && createdEmail !== data.email) {
        await request('/auth/register', { method: 'POST', body: data });
        setCreatedEmail(data.email);
      }
      try {
        return (
          await request<LoginResult>('/auth/login', {
            method: 'POST',
            body: { email: data.email, password: data.password },
          })
        ).data;
      } catch (error) {
        if (register) throw new ApiError(0, 'ACCOUNT_CREATED_LOGIN_FAILED');
        throw error;
      }
    },
    onSuccess: (result) => {
      if (result.user.role !== 'PATIENT') {
        setValidation(
          'Portal ini khusus pasien. Dashboard dokter dan admin belum tersedia.',
        );
        return;
      }
      signIn(result);
      navigate(destination, { replace: true });
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidation('');
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get('email')).trim();
    const password = String(fields.get('password'));
    if (register && !passwordValid(password)) {
      setValidation(
        'Gunakan minimal 12 karakter, maksimal 72 byte untuk kata sandi.',
      );
      return;
    }
    if (register && password !== fields.get('confirm')) {
      setValidation('Konfirmasi kata sandi belum sama.');
      return;
    }
    mutation.mutate({
      email,
      password,
      ...(register ? { fullName: String(fields.get('fullName')).trim() } : {}),
    });
  }
  return (
    <div className="auth-layout">
      <section className="auth-intro">
        <span className="eyebrow">LEBIH MUDAH, LEBIH TERATUR</span>
        <h1>
          Waktu untuk
          <br />
          kesehatan Anda.
        </h1>
        <p>
          Satu tempat untuk menemukan dokter, memilih jadwal, dan mengelola
          appointment.
        </p>
        <div className="auth-illustration" aria-hidden="true">
          <HeartPulse size={64} strokeWidth={1.4} />
          <span>Rencanakan. Konfirmasi. Kelola.</span>
        </div>
        <p className="small">
          Demo ini menggunakan data sintetis. Jangan masukkan informasi medis
          atau identitas nyata.
        </p>
      </section>
      <section className="panel auth-panel">
        <h2>{register ? 'Buat akun pasien' : 'Selamat datang kembali'}</h2>
        <p className="muted">
          {register
            ? 'Mulai atur jadwal konsultasi Anda.'
            : 'Masuk untuk melihat dan mengelola appointment.'}
        </p>
        {notice && <Alert>{notice}</Alert>}
        {validation && <Alert>{validation}</Alert>}
        {mutation.isError && <Alert>{errorMessage(mutation.error)}</Alert>}
        <form
          onSubmit={submit}
          className="form-stack"
          key={register ? 'register' : 'login'}
        >
          {register && (
            <label>
              Nama lengkap
              <input
                name="fullName"
                autoComplete="name"
                required
                maxLength={200}
                placeholder="Nama pasien demo"
              />
            </label>
          )}
          <label>
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              placeholder="pasien@example.invalid"
            />
          </label>
          <div className="form-field">
            <label htmlFor="password">Kata sandi</label>
            <div className="password-field">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={register ? 'new-password' : 'current-password'}
                required
                minLength={register ? 12 : undefined}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={
                  showPassword
                    ? 'Sembunyikan kata sandi'
                    : 'Tampilkan kata sandi'
                }
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {register && (
              <span className="field-hint">
                Minimal 12 karakter. Hindari kata sandi yang dipakai di layanan
                lain.
              </span>
            )}
          </div>
          {register && (
            <label>
              Konfirmasi kata sandi
              <input
                name="confirm"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
              />
            </label>
          )}
          <Button type="submit" busy={mutation.isPending}>
            {register ? 'Buat akun dan masuk' : 'Masuk'}
          </Button>
        </form>
        <p className="auth-switch">
          {register ? 'Sudah punya akun?' : 'Belum punya akun?'}{' '}
          <Link
            to={register ? '/login' : '/register'}
            state={{ from: destination }}
          >
            {register ? 'Masuk' : 'Daftar pasien'}
          </Link>
        </p>
        <p className="small muted">
          Sesi berakhir setelah waktu yang diberikan server. Memuat ulang
          halaman memerlukan login kembali.
        </p>
      </section>
    </div>
  );
}
