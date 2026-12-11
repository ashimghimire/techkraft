import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api';

function isAdmin() {
  try {
    return JSON.parse(sessionStorage.getItem('user') || '{}').role === 'admin';
  } catch {
    return false;
  }
}

function EventSelection({ onEventSelected }) {
  const [events, setEvents] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;

    api
      .get('/events')
      .then(({ data }) => {
        if (active) setEvents(data.events || []);
      })
      .catch((error) => {
        if (!active) return;
        setErrorMessage(
          error.response?.data?.message ||
            'Unable to load events. Please try again later.'
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  function chooseEvent(event) {
    onEventSelected(event);
    navigate('/book-now');
  }

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-8 text-slate-900 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link to="/" className="text-xl font-bold tracking-tight">
            ticket<span className="text-indigo-600">ly</span>
          </Link>
          {isAdmin() && (
            <Link
              to="/events/new"
              className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700"
            >
              Add event
            </Link>
          )}
        </div>

        <div className="mt-10">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-600">
            Choose an event
          </p>
          <h1 className="mt-2 text-3xl font-bold sm:text-4xl">
            Where would you like to go?
          </h1>
          <p className="mt-3 text-slate-600">
            Select an event to continue to seat booking.
          </p>
        </div>

        {errorMessage && (
          <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">
            {errorMessage}
          </p>
        )}

        {isLoading ? (
          <p className="mt-8 text-sm text-slate-500">Loading events...</p>
        ) : events.length ? (
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {events.map((event) => (
              <article
                key={event.id}
                className="flex flex-col justify-between gap-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div>
                  <h2 className="text-xl font-bold">{event.title}</h2>
                  <p className="mt-2 text-sm text-slate-600">{event.location}</p>
                  <p className="mt-1 text-sm text-slate-500">
                    {new Date(event.starts_at).toLocaleString()}
                  </p>
                  {event.description && (
                    <p className="mt-3 text-sm leading-6 text-slate-600">
                      {event.description}
                    </p>
                  )}
                  <div className="mt-4 space-y-1">
                    {(event.seat_sections || []).map((section) => (
                      <p
                        key={section.name}
                        className="text-sm text-slate-700"
                      >
                        <span className="font-semibold">{section.name}:</span>{' '}
                        {section.capacity} seats · ${Number(section.price).toFixed(2)} each
                      </p>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => chooseEvent(event)}
                  className="w-full rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700"
                >
                  Select event
                </button>
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
            <p className="text-slate-600">No events are available yet.</p>
            {isAdmin() && (
              <Link
                to="/events/new"
                className="mt-4 inline-block font-semibold text-indigo-600 hover:text-indigo-500"
              >
                Add the first event
              </Link>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

export default EventSelection;
