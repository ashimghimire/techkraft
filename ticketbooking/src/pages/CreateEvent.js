import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import api from '../api';

function CreateEvent() {
  const [event, setEvent] = useState({
    title: '',
    description: '',
    location: '',
    startsAt: '',
    seatSections: [
      { name: 'VIP', capacity: '', price: '' },
      { name: 'Front Row', capacity: '', price: '' },
      { name: 'General', capacity: '', price: '' },
    ],
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const navigate = useNavigate();

  let user;
  try {
    user = JSON.parse(sessionStorage.getItem('user') || '{}');
  } catch {
    user = null;
  }

  if (user?.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  function handleChange(event) {
    const { name, value } = event.target;
    setEvent((currentEvent) => ({ ...currentEvent, [name]: value }));
    setErrorMessage('');
  }

  function handleSectionChange(index, field, value) {
    setEvent((currentEvent) => ({
      ...currentEvent,
      seatSections: currentEvent.seatSections.map((section, sectionIndex) =>
        sectionIndex === index ? { ...section, [field]: value } : section
      ),
    }));
    setErrorMessage('');
  }

  async function handleSubmit(submitEvent) {
    submitEvent.preventDefault();
    setIsSubmitting(true);
    setErrorMessage('');

    try {
      await api.post(
        '/events',
        {
          ...event,
          startsAt: new Date(event.startsAt).toISOString(),
          seatSections: event.seatSections.map((section) => ({
            ...section,
            capacity: Number(section.capacity),
            price: Number(section.price),
          })),
        }
      );
      navigate('/select-event', { replace: true });
    } catch (error) {
      setErrorMessage(
        error.response?.data?.message ||
          'Unable to create the event. Please check the details and try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-8 text-slate-900 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link to="/dashboard" className="text-xl font-bold tracking-tight">
          ticket<span className="text-indigo-600">ly</span>
        </Link>

        <div className="mt-10">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-600">
            Event management
          </p>
          <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Add an event</h1>
          <p className="mt-3 text-slate-600">
            Enter the event details so customers can select it for booking.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="mt-8 space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
        >
          <label className="block">
            <span className="mb-2 block text-sm font-medium text-slate-700">
              Event title
            </span>
            <input
              name="title"
              required
              value={event.title}
              onChange={handleChange}
              className="block w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-medium text-slate-700">
              Description
            </span>
            <textarea
              name="description"
              required
              rows="3"
              value={event.description}
              onChange={handleChange}
              className="block w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-medium text-slate-700">
              Location
            </span>
            <input
              name="location"
              required
              value={event.location}
              onChange={handleChange}
              className="block w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-medium text-slate-700">
              Date and time
            </span>
            <input
              name="startsAt"
              type="datetime-local"
              required
              value={event.startsAt}
              onChange={handleChange}
              className="block w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
            />
          </label>

          <fieldset className="space-y-4">
            <legend className="mb-3 text-sm font-semibold text-slate-800">
              Seat sections and prices
            </legend>
            {event.seatSections.map((section, index) => (
              <div
                key={section.name}
                className="grid gap-4 rounded-xl border border-slate-200 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
              >
                <p className="font-semibold text-slate-800">{section.name}</p>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-700">
                    Seat count
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={section.capacity}
                    onChange={(inputEvent) =>
                      handleSectionChange(index, 'capacity', inputEvent.target.value)
                    }
                    className="block w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-700">
                    Price per seat
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={section.price}
                    onChange={(inputEvent) =>
                      handleSectionChange(index, 'price', inputEvent.target.value)
                    }
                    className="block w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                  />
                </label>
              </div>
            ))}
          </fieldset>

          {errorMessage && (
            <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
              {errorMessage}
            </p>
          )}

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isSubmitting ? 'Adding event...' : 'Add event'}
            </button>
            <Link
              to="/dashboard"
              className="rounded-xl border border-slate-300 px-6 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </Link>
          </div>
        </form>
      </div>
    </main>
  );
}

export default CreateEvent;
