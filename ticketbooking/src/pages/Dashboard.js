import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';

function getSessionRole() {
  try {
    return JSON.parse(sessionStorage.getItem('user') || '{}').role;
  } catch {
    return null;
  }
}

function Dashboard() {
  const isAdmin = getSessionRole() === 'admin';
  const [tickets, setTickets] = useState([]);
  const [isLoadingTickets, setIsLoadingTickets] = useState(true);
  const [ticketsError, setTicketsError] = useState('');
  const [selectedTicket, setSelectedTicket] = useState(null);

  useEffect(() => {
    let active = true;

    api
      .get('/tickets')
      .then(({ data }) => {
        if (active) setTickets(data.tickets || []);
      })
      .catch((error) => {
        if (active) {
          setTicketsError(
            error.response?.data?.message || 'Unable to load your tickets.'
          );
        }
      })
      .finally(() => {
        if (active) setIsLoadingTickets(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedTicket) return undefined;

    function handleKeyDown(event) {
      if (event.key === 'Escape') setSelectedTicket(null);
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedTicket]);

  function formatTicketDate(date) {
    return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }

  function formatTicketTime(time) {
    return new Date(`1970-01-01T${time}`).toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
          <Link to="/" className="text-2xl font-bold tracking-tight">
            ticket<span className="text-indigo-600">ly</span>
          </Link>
          <div className="flex items-center gap-5">
            <Link
              to="/account"
              className="hidden text-sm font-semibold text-slate-600 hover:text-indigo-600 sm:inline"
            >
              My account
            </Link>
            <Link
              to="/login"
              onClick={() => {
                sessionStorage.removeItem('token');
                sessionStorage.removeItem('user');
              }}
              className="text-sm font-semibold text-slate-600 hover:text-indigo-600"
            >
              Sign out
            </Link>
          </div>
        </nav>
      </header>

      <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
        <section className="flex flex-col justify-between gap-6 rounded-3xl bg-indigo-700 p-7 text-white sm:flex-row sm:items-center sm:p-10">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-200">
              Your dashboard
            </p>
            <h1 className="mt-3 text-3xl font-bold sm:text-4xl">
              Your next trip is waiting.
            </h1>
            <p className="mt-3 max-w-xl leading-7 text-indigo-100">
              Keep track of your tickets and find your next destination.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-3">
            {isAdmin && (
              <Link
                to="/events/new"
                className="inline-flex items-center justify-center rounded-xl border border-white/30 px-6 py-3 font-semibold text-white transition hover:bg-white/10"
              >
                Add event
              </Link>
            )}
            <Link
              to="/select-event"
              className="inline-flex items-center justify-center rounded-xl bg-white px-6 py-3 font-semibold text-indigo-700 transition hover:bg-indigo-50"
            >
              Book now <span aria-hidden="true" className="ml-2">→</span>
            </Link>
          </div>
        </section>

        <section className="mt-10">
          <div className="mb-5 flex items-end justify-between">
            <div>
              <h2 className="text-xl font-bold sm:text-2xl">Your tickets</h2>
              <p className="mt-1 text-sm text-slate-500">
                Review the status of your bookings.
              </p>
            </div>
            <span className="rounded-full bg-slate-200 px-3 py-1 text-sm font-medium text-slate-600">
              {tickets.length} {tickets.length === 1 ? 'ticket' : 'tickets'}
            </span>
          </div>

          {ticketsError && (
            <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">
              {ticketsError}
            </p>
          )}

          {isLoadingTickets ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
              Loading tickets...
            </p>
          ) : !ticketsError && tickets.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <p className="text-slate-600">You don’t have any tickets yet.</p>
              <Link
                to="/select-event"
                className="mt-3 inline-block text-sm font-semibold text-indigo-600 hover:text-indigo-500"
              >
                Browse events
              </Link>
            </div>
          ) : (
            <div className="grid gap-4">
              {tickets.map((ticket) => (
              <article
                key={ticket.code}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-300 hover:shadow-md sm:p-6"
              >
                <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    onClick={() => setSelectedTicket(ticket)}
                    aria-label={`View ticket ${ticket.code} for ${ticket.title}`}
                    className="flex min-w-0 flex-1 items-start gap-4 text-left"
                  >
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-xl text-indigo-600">
                      ✦
                    </span>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-3">
                        <span className="font-bold">{ticket.title}</span>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${ticket.status_style}`}
                        >
                          {ticket.status}
                        </span>
                      </span>
                      <span className="mt-1 block text-sm text-slate-500">
                        {ticket.location}
                      </span>
                      <span className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
                        <span>{formatTicketDate(ticket.date)}</span>
                        <span>{formatTicketTime(ticket.time)}</span>
                        <span className="text-slate-400">{ticket.code}</span>
                      </span>
                      <span className="mt-3 block text-sm font-semibold text-indigo-600">
                        View ticket details
                      </span>
                    </span>
                  </button>
                  <Link
                    to="/select-event"
                    className="shrink-0 text-sm font-semibold text-indigo-600 hover:text-indigo-500"
                  >
                    Book another trip <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {selectedTicket && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedTicket(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="ticket-dialog-title"
            className="ticket-print-area w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl sm:p-8"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-600">
                  Ticket details
                </p>
                <h2
                  id="ticket-dialog-title"
                  className="mt-2 text-2xl font-bold text-slate-900"
                >
                  {selectedTicket.title}
                </h2>
              </div>
              <button
                type="button"
                autoFocus
                onClick={() => setSelectedTicket(null)}
                aria-label="Close ticket details"
                className="no-print rounded-lg px-3 py-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                ✕
              </button>
            </div>

            <div className="mt-6 rounded-2xl bg-slate-50 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Ticket code
              </p>
              <p className="mt-1 text-xl font-bold tracking-wide text-indigo-700">
                {selectedTicket.code}
              </p>
            </div>

            <dl className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-slate-500">Status</dt>
                <dd className="mt-1">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${selectedTicket.status_style}`}
                  >
                    {selectedTicket.status}
                  </span>
                </dd>
              </div>
              {isAdmin && (
                <div>
                  <dt className="text-sm text-slate-500">Ticket owner</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {selectedTicket.username}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-sm text-slate-500">Location</dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {selectedTicket.location}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">Date</dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {formatTicketDate(selectedTicket.date)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">Time</dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {formatTicketTime(selectedTicket.time)}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-sm text-slate-500">Seats</dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {selectedTicket.seat_details?.length
                    ? selectedTicket.seat_details
                        .map((seat) => `#${seat.seatNumber} ${seat.section}`)
                        .join(', ')
                    : selectedTicket.seats?.length
                      ? selectedTicket.seats.map((seat) => `#${seat}`).join(', ')
                    : 'Not available'}
                </dd>
              </div>
            </dl>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print mt-7 w-full rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700"
            >
              Print ticket
            </button>
          </section>
        </div>
      )}
    </main>
  );
}

export default Dashboard;
