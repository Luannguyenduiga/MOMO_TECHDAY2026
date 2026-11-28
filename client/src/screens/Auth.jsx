import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthShell, { ErrorText, Field, inputClass, primaryButtonClass } from '../components/AuthShell.jsx';
import { getDemoSession, login, register } from '../api.js';

export function LoginScreen() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
      navigate('/home');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function useDemo() {
    setBusy(true);
    setError(null);
    try {
      await getDemoSession();
      navigate('/home');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Đăng nhập" subtitle="Chào mừng bạn quay lại KHOANDA.">
      <form onSubmit={submit} className="flex flex-col gap-3.5">
        <Field label="Email">
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Mật khẩu">
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </Field>
        <ErrorText>{error}</ErrorText>
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
        </button>
      </form>

      <button
        type="button"
        onClick={useDemo}
        disabled={busy}
        className="w-full rounded-xl bg-lav p-[13px] text-center text-[14px] font-bold text-brand disabled:opacity-50"
      >
        Dùng thử không cần tài khoản
      </button>

      <p className="text-center text-[12px] text-muted">
        Chưa có tài khoản?{' '}
        <Link to="/register" className="font-bold text-brand">
          Đăng ký
        </Link>
      </p>
    </AuthShell>
  );
}

export function RegisterScreen() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await register(name.trim(), email.trim(), password);
      navigate('/home');
    } catch (err) {
      // EMAIL_TAKEN (409) đã có thông báo từ backend
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Tạo tài khoản" subtitle="Chỉ mất một phút." onBack={() => navigate('/login')}>
      <form onSubmit={submit} className="flex flex-col gap-3.5">
        <Field label="Họ tên">
          <input
            required
            maxLength={50}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Email">
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Mật khẩu (tối thiểu 6 ký tự)">
          <input
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </Field>
        <ErrorText>{error}</ErrorText>
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          {busy ? 'Đang tạo tài khoản…' : 'Đăng ký'}
        </button>
      </form>

      <p className="text-center text-[12px] text-muted">
        Đã có tài khoản?{' '}
        <Link to="/login" className="font-bold text-brand">
          Đăng nhập
        </Link>
      </p>
    </AuthShell>
  );
}
