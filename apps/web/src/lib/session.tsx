'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, ApiError, setApiAuthAdapter, type PublicProfile } from './api';

/**
 * No modo real, a sessão vem exclusivamente do cookie HttpOnly emitido pelo
 * servidor. O identificador local só é permitido quando a API confirma o modo dev.
 *
 * Nenhum ecrã decide permissões a partir daqui. Quem decide é o servidor, a
 * cada pedido — isto serve só para saber em nome de quem perguntar.
 */
const CHAVE = 'nadm.dev-user';

/** A fresh document clears in-memory data and avoids the private-route guard
 * racing the logout redirect and restoring the previous page as `next`. */
export async function endSession() {
  await api('/auth/logout', { method: 'POST' });
  try { window.localStorage.removeItem(CHAVE); } catch { /* Reload also clears an in-memory-only session. */ }
  window.location.replace('/entrar');
}

export interface InstagramSessionUser {
  userId: string; displayName: string; instagramUsername: string | null; grantedScopes: string[];
}
interface SessionStatus { adapter:'dev'|'real'; instagramEnabled:boolean; user:InstagramSessionUser|null }
interface SessionValue {
  adapter:'dev'|'real'|null;
  instagramEnabled:boolean;
  instagramUser:InstagramSessionUser|null;
  userId: string | null;
  setUserId: (id: string | null) => void;
  ready: boolean;
  profile: PublicProfile | null;
  profileReady: boolean;
  profileError: string | null;
  refreshProfile: () => void;
  mode: 'buyer' | 'creator';
  setMode: (mode: 'buyer' | 'creator') => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [userId, setUserIdState] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [adapter,setAdapter] = useState<'dev'|'real'|null>(null);
  const [instagramEnabled,setInstagramEnabled] = useState(false);
  const [instagramUser,setInstagramUser] = useState<InstagramSessionUser|null>(null);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [mode, setModeState] = useState<'buyer' | 'creator'>('buyer');

  useEffect(() => {
    let live=true;
    void api<SessionStatus>('/auth/session').then(status=>{
      if(!live)return;
      setApiAuthAdapter(status.adapter);
      setAdapter(status.adapter);setInstagramEnabled(status.instagramEnabled);setInstagramUser(status.user);
      if(status.adapter==='real') {
        try{window.localStorage.removeItem(CHAVE);}catch{}
        setUserIdState(status.user?.userId??null);
      } else {
        try{setUserIdState(window.localStorage.getItem(CHAVE));}catch{}
      }
      try{setModeState(window.localStorage.getItem('nadm.mode')==='creator'?'creator':'buyer');}catch{}
    }).catch(()=>{
      if(live){setApiAuthAdapter(null);setUserIdState(null);setInstagramEnabled(false);}
    }).finally(()=>{if(live)setReady(true);});
    return ()=>{live=false;};
  }, []);

  const setUserId = useCallback((id: string | null) => {
    if(adapter!=='dev')return;
    try {
      if (id) window.localStorage.setItem(CHAVE, id);
      else window.localStorage.removeItem(CHAVE);
    } catch { /* The current in-memory session still works. */ }
    setProfile(null);
    setProfileReady(false);
    setProfileError(null);
    setUserIdState(id);
  }, [adapter]);

  const setMode = useCallback((value: 'buyer' | 'creator') => {
    setModeState(value);
    try { window.localStorage.setItem('nadm.mode', value); } catch { /* Optional preference. */ }
  }, []);
  const refreshProfile = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    setProfileReady(false);
    setProfileError(null);
    if (!userId) { setProfile(null); setProfileReady(true); return; }
    void api<PublicProfile>('/profiles/me', { actorUserId: userId }).then(value => {
      if (live) setProfile(value);
    }).catch(error => {
      if (!live) return;
      setProfile(null);
      if (!(error instanceof ApiError && error.status === 404)) {
        setProfileError(error instanceof Error ? error.message : 'Não foi possível carregar a conta.');
      }
    }).finally(() => { if (live) setProfileReady(true); });
    return () => { live = false; };
  }, [userId, ready, revision]);

  const value = useMemo(() => ({ adapter, instagramEnabled, instagramUser, userId, setUserId, ready, profile, profileReady, profileError, refreshProfile, mode, setMode }), [adapter, instagramEnabled, instagramUser, userId, setUserId, ready, profile, profileReady, profileError, refreshProfile, mode, setMode]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);

  if (!value) {
    throw new Error('useSession precisa de estar dentro de <SessionProvider>');
  }

  return value;
}
