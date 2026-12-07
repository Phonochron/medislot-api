import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, request } from '../api/client';
import type { LoginResult } from '../api/types';

type Session = LoginResult & { expiresAt: number };
type SessionContext = {
  session: Session | null;
  notice: string;
  signIn: (result: LoginResult) => void;
  signOut: () => void;
  api: typeof request;
};
const Context = createContext<SessionContext | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState('');
  const client = useQueryClient();
  const clear = useCallback(
    (message = '') => {
      client.clear();
      setSession(null);
      setNotice(message);
    },
    [client],
  );
  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(
      () =>
        clear('Sesi Anda berakhir. Silakan masuk kembali untuk melanjutkan.'),
      Math.max(0, session.expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [session, clear]);
  const api: typeof request = useCallback(
    async (path, options = {}) => {
      if (!session || session.expiresAt <= Date.now()) {
        clear('Silakan masuk kembali.');
        throw new ApiError(401, 'UNAUTHENTICATED');
      }
      try {
        return await request(path, { ...options, token: session.accessToken });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401)
          clear(
            'Sesi Anda berakhir atau akun sudah tidak aktif. Silakan masuk kembali.',
          );
        throw error;
      }
    },
    [session, clear],
  );
  return (
    <Context.Provider
      value={{
        session,
        notice,
        api,
        signOut: () => clear(),
        signIn: (result) => {
          client.clear();
          setNotice('');
          setSession({
            ...result,
            expiresAt: Date.now() + result.expiresIn * 1000,
          });
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useSession() {
  const context = useContext(Context);
  if (!context) throw new Error('SessionProvider missing');
  return context;
}
