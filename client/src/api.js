import axios from 'axios';

export const api = axios.create({ baseURL: '/api' });

export function loadSession() {
  const raw = sessionStorage.getItem('vote_session');
  return raw ? JSON.parse(raw) : null;
}

export function saveSession(session) {
  if (!session) sessionStorage.removeItem('vote_session');
  else sessionStorage.setItem('vote_session', JSON.stringify(session));
}

export function authHeaders() {
  const session = loadSession();
  return session?.token ? { Authorization: `Bearer ${session.token}` } : {};
}

export function errorText(error) {
  return error?.response?.data?.error || 'The request could not be completed.';
}
