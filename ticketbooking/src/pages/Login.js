import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';

function Login() {
  const navigate = useNavigate();
  const [credentials, setCredentials] = useState({ username: '', password: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  function handleChange(event) {
    const { name, value } = event.target;
    setCredentials((currentCredentials) => ({
      ...currentCredentials,
      [name]: value,
    }));
    setErrorMessage('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage('');

    try {
      const response = await api.post('/login', credentials);
      const token = response.data?.token;
      if (typeof token !== 'string' || !token) {
        setErrorMessage('Sign-in response did not include an authentication token.');
        return;
      }

      sessionStorage.setItem('token', token);
      sessionStorage.setItem('user', JSON.stringify(response.data?.user || {}));
      navigate('/dashboard', { replace: true });
    } catch (error) {
      setErrorMessage(
        error.response?.data?.message ||
          'Unable to sign in. Please check your details and try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-12 sm:px-6">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl bg-white shadow-2xl shadow-slate-950/30 lg:grid-cols-2">
        <section className="relative hidden min-h-[620px] flex-col justify-between overflow-hidden bg-indigo-700 p-12 text-white lg:flex">
          <div
            aria-hidden="true"
            className="absolute -right-24 -top-24 h-80 w-80 rounded-full border-[40px] border-white/10"
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-36 -left-24 h-96 w-96 rounded-full border-[48px] border-white/10"
          />

          <a href="/login" className="relative text-2xl font-bold tracking-tight">
            ticket<span className="text-indigo-200">ly</span>
          </a>

          <div className="relative max-w-md">
            <p className="mb-4 text-sm font-semibold uppercase tracking-[0.2em] text-indigo-200">
              Your next adventure
            </p>
            <h1 className="text-4xl font-bold leading-tight">
              The journey starts with a ticket.
            </h1>
            <p className="mt-5 text-lg leading-8 text-indigo-100">
              Sign in to pick up where you left off and get back to planning
              something unforgettable.
            </p>
          </div>

          <p className="relative text-sm text-indigo-200">
            Find your way to what matters.
          </p>
        </section>

        <section className="flex items-center justify-center px-6 py-12 sm:px-12 lg:px-14">
          <div className="w-full max-w-md">
            <a
              href="/login"
              className="mb-12 inline-block text-xl font-bold tracking-tight text-slate-900 lg:hidden"
            >
              ticket<span className="text-indigo-600">ly</span>
            </a>

            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-600">
                Welcome back
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
                Sign in to your account
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Enter your details below to continue.
              </p>
            </div>

            <form className="mt-9 space-y-6" onSubmit={handleSubmit}>
              <div>
                <label
                  htmlFor="username"
                  className="mb-2 block text-sm font-medium text-slate-700"
                >
                  Username
                </label>
                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  required
                  placeholder="Enter your username"
                  value={credentials.username}
                  onChange={handleChange}
                  className="block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label
                    htmlFor="password"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Password
                  </label>
                  <a
                    href="/login"
                    className="text-sm font-semibold text-indigo-600 hover:text-indigo-500"
                  >
                    Forgot password?
                  </a>
                </div>
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  placeholder="Enter your password"
                  value={credentials.password}
                  onChange={handleChange}
                  className="block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>

              <div className="flex items-center">
                <input
                  id="remember"
                  name="remember"
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <label
                  htmlFor="remember"
                  className="ml-3 text-sm text-slate-600"
                >
                  Remember me
                </label>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/20 transition hover:bg-indigo-700 focus:outline-none focus:ring-4 focus:ring-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {isSubmitting ? 'Signing in...' : 'Sign in'}
              </button>
              <div aria-live="polite" className="text-sm">
                {errorMessage && (
                  <p role="alert" className="text-red-600">
                    {errorMessage}
                  </p>
                )}
              </div>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}

export default Login;
