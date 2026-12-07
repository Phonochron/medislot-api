import { useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '../../app/session';
import type { PatientProfile } from '../../api/types';
import { errorMessage } from '../../api/client';
import { todayWib } from '../../lib/date';
import {
  Alert,
  Avatar,
  Button,
  Loading,
  QueryError,
} from '../../components/ui';

export function ProfilePage() {
  const { api, session } = useSession();
  const client = useQueryClient();
  const [notice, setNotice] = useState('');
  const profile = useQuery({
    queryKey: ['patient-profile', session?.user.id],
    queryFn: ({ signal }) => api<PatientProfile>('/patients/me', { signal }),
  });
  const mutation = useMutation({
    mutationFn: (body: Record<string, string>) =>
      api<PatientProfile>('/patients/me', { method: 'PATCH', body }),
    onSuccess: (result) => {
      client.setQueryData(['patient-profile', session?.user.id], result);
      void client.invalidateQueries({ queryKey: ['appointment'] });
      void client.invalidateQueries({ queryKey: ['appointments'] });
      setNotice('Profil berhasil diperbarui.');
    },
  });
  if (profile.isPending) return <Loading />;
  if (profile.isError)
    return (
      <QueryError error={profile.error} retry={() => void profile.refetch()} />
    );
  const patient = profile.data.data;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice('');
    const data = new FormData(event.currentTarget);
    const fullName = String(data.get('fullName')).trim();
    if (!fullName) {
      setNotice('Nama lengkap tidak boleh hanya spasi.');
      return;
    }
    const body: Record<string, string> = { fullName };
    for (const key of ['birthDate', 'phoneNumber'] as const) {
      const value = String(data.get(key)).trim();
      if (value) body[key] = value;
      else if (patient[key]) {
        setNotice(
          'Tanggal lahir dan nomor telepon yang tersimpan belum dapat dikosongkan.',
        );
        return;
      }
    }
    mutation.mutate(body);
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">AKUN PASIEN</span>
          <h1>Profil saya</h1>
          <p className="muted">
            Kelola informasi dasar untuk appointment Anda.
          </p>
        </div>
      </div>
      <div className="detail-layout">
        <aside className="panel profile-summary">
          <Avatar name={patient.fullName} large />
          <h2>{patient.fullName}</h2>
          <p className="muted break-word">{session?.user.email}</p>
          <span className="speciality-tag">Pasien</span>
        </aside>
        <section className="panel">
          <h2>Informasi pasien</h2>
          {notice && (
            <Alert
              success={
                mutation.isSuccess && notice === 'Profil berhasil diperbarui.'
              }
            >
              {notice}
            </Alert>
          )}
          {mutation.isError && <Alert>{errorMessage(mutation.error)}</Alert>}
          <form
            className="form-stack"
            onSubmit={submit}
            key={`${patient.fullName}-${patient.birthDate}-${patient.phoneNumber}`}
          >
            <label>
              Nama lengkap
              <input
                name="fullName"
                autoComplete="name"
                defaultValue={patient.fullName}
                required
                maxLength={200}
              />
            </label>
            <label>
              Tanggal lahir <span className="field-hint">Opsional</span>
              <input
                name="birthDate"
                type="date"
                max={todayWib()}
                defaultValue={patient.birthDate?.slice(0, 10) || ''}
              />
            </label>
            <label>
              Nomor telepon <span className="field-hint">Opsional</span>
              <input
                name="phoneNumber"
                type="tel"
                autoComplete="tel"
                maxLength={30}
                defaultValue={patient.phoneNumber || ''}
              />
            </label>
            <p className="small muted">
              Email dan kata sandi belum dapat diubah melalui portal ini.
              Gunakan data sintetis untuk demo.
            </p>
            <Button type="submit" busy={mutation.isPending}>
              Simpan perubahan
            </Button>
          </form>
        </section>
      </div>
    </>
  );
}
