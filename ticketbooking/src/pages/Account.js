import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';

function formatDate(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function formatTime(time) {
  return new Date(`1970-01-01T${time}`).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function Account() {
  const [user, setUser] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    let active = true;

    Promise.all([api.get('/auth/me'), api.get('/tickets')])
      .then(([userResponse, ticketsResponse]) => {
        if (!active) return;

        const account = userResponse.data.user;
        setUser(account);
        setTickets(
          (ticketsResponse.data.tickets || []).filter(
            (ticket) => String(ticket.user_id) === String(account.id)
          )
        );
      })
      .catch((error) => {
        if (active) {
          setErrorMessage(
            error.response?.data?.message ||
              'Unable to load your account details. Please try again.'
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-8 text-slate-900 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link to="/dashboard" className="text-2xl font-bold tracking-tight">
            ticket<span className="text-indigo-600">ly</span>
          </Link>
          <Link
            to="/dashboard"
            className="text-sm font-semibold text-indigo-600 hover:text-indigo-500"
          >
            Back to dashboard
          </Link>
        </header>

        <div className="mt-10">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-600">
            My account
          </p>
          <h1 className="mt-2 text-3xl font-bold sm:text-4xl">
            Account and event details
          </h1>
        </div>

        {errorMessage && (
          <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">
            {errorMessage}
          </p>
        )}

        {isLoading ? (
          <p className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
            Loading account details...
          </p>
        ) : !errorMessage && user ? (
          <>
            <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <h2 className="text-xl font-bold">Profile</h2>
              <dl className="mt-5 grid gap-5 sm:grid-cols-2">
                <div>
                  <dt className="text-sm text-slate-500">Username</dt>
                  <dd className="mt-1 font-semibold">{user.username}</dd>
                </div>
                <div>
                  <dt className="text-sm text-slate-500">Account type</dt>
                  <dd className="mt-1 font-semibold capitalize">{user.role}</dd>
                </div>
                <div>
                  <dt className="text-sm text-slate-500">Member since</dt>
                  <dd className="mt-1 font-semibold">
                    {new Date(user.created_at).toLocaleDateString(undefined, {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                    })}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="mt-10">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold sm:text-2xl">Your events</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Event details for your tickets.
                  </p>
                </div>
                <span className="rounded-full bg-slate-200 px-3 py-1 text-sm font-medium text-slate-600">
                  {tickets.length} {tickets.length === 1 ? 'ticket' : 'tickets'}
                </span>
              </div>

              {tickets.length ? (
                <div className="grid gap-4">
                  {tickets.map((ticket) => (
                    <article
                      key={ticket.code}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <h3 className="text-lg font-bold">{ticket.title}</h3>
                          <p className="mt-1 text-sm text-slate-600">
                            {ticket.location}
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${ticket.status_style}`}
                        >
                          {ticket.status}
                        </span>
                      </div>
                      <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <dt className="text-slate-500">Date</dt>
                          <dd className="mt-1 font-medium">{formatDate(ticket.date)}</dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Time</dt>
                          <dd className="mt-1 font-medium">{formatTime(ticket.time)}</dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Seats</dt>
                          <dd className="mt-1 font-medium">
                            {ticket.seat_details?.length
                              ? ticket.seat_details
                                  .map((seat) => `#${seat.seatNumber} ${seat.section}`)
                                  .join(', ')
                              : ticket.seats?.length
                                ? ticket.seats.map((seat) => `#${seat}`).join(', ')
                              : 'Not available'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Ticket code</dt>
                          <dd className="mt-1 font-medium">{ticket.code}</dd>
                        </div>
                      </dl>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-white p-6">
                  <p className="text-slate-600">You don’t have any event tickets yet.</p>
                  <Link
                    to="/select-event"
                    className="mt-3 inline-block text-sm font-semibold text-indigo-600 hover:text-indigo-500"
                  >
                    Browse events
                  </Link>
                </div>
              )}
            </section>
          </>
        ) : null}
      </div>
    </main>
  );
}

export default Account;
