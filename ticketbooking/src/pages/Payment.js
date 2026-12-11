import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import api from '../api';

function Payment({ selectedSeats, selectedEvent, onOrder }) {
  const [paymentMethod, setPaymentMethod] = useState('card');
  const [cardholder, setCardholder] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const idempotencyKeyRef = useRef(
    window.crypto?.randomUUID?.() ||
      `booking-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
  const navigate = useNavigate();

  if (!selectedSeats.length || !selectedEvent) {
    return <Navigate to="/book-now" replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage('');

    try {
      const { data } = await api.post('/bookings', {
        eventId: selectedEvent.id,
        seats: selectedSeats,
      }, {
        headers: { 'Idempotency-Key': idempotencyKeyRef.current },
      });
      onOrder({
        id: data.ticket.code,
        bookingId: data.booking.id,
        ticket: data.ticket,
        seats: selectedSeats,
        total: Number(data.booking.total_price),
        eventId: selectedEvent.id,
        eventTitle: selectedEvent.title,
        location: selectedEvent.location,
        startsAt: selectedEvent.starts_at,
        paymentMethod: paymentMethod === 'card' ? 'Card' : 'Pay on arrival',
        cardholder,
      });
      navigate('/order-success');
    } catch (error) {
      setErrorMessage(
        error.response?.data?.message ||
          'Unable to complete the booking. Please check your seat holds and try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-8 text-slate-900 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link to="/" className="text-xl font-bold tracking-tight">
          ticket<span className="text-indigo-600">ly</span>
        </Link>
        <p className="mt-9 text-sm font-semibold uppercase tracking-[0.18em] text-indigo-600">
          Step 3 of 3
        </p>
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Payment</h1>
        <p className="mt-2 text-slate-500">
          Choose how you would like to pay for your trip.
        </p>

        <form
          onSubmit={handleSubmit}
          className="mt-8 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
        >
          <fieldset>
            <legend className="text-lg font-bold">Payment method</legend>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label
                className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 ${
                  paymentMethod === 'card'
                    ? 'border-indigo-500 bg-indigo-50'
                    : 'border-slate-200'
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value="card"
                  checked={paymentMethod === 'card'}
                  onChange={() => setPaymentMethod('card')}
                  className="text-indigo-600 focus:ring-indigo-500"
                />
                <span className="font-medium">Credit or debit card</span>
              </label>
              <label
                className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 ${
                  paymentMethod === 'arrival'
                    ? 'border-indigo-500 bg-indigo-50'
                    : 'border-slate-200'
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value="arrival"
                  checked={paymentMethod === 'arrival'}
                  onChange={() => setPaymentMethod('arrival')}
                  className="text-indigo-600 focus:ring-indigo-500"
                />
                <span className="font-medium">Pay on arrival</span>
              </label>
            </div>
          </fieldset>

          {errorMessage && (
            <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">
              {errorMessage}
            </p>
          )}

          {paymentMethod === 'card' && (
            <div className="mt-6">
              <label
                htmlFor="cardholder"
                className="mb-2 block text-sm font-medium text-slate-700"
              >
                Cardholder name
              </label>
              <input
                id="cardholder"
                name="cardholder"
                type="text"
                autoComplete="cc-name"
                required
                value={cardholder}
                onChange={(event) => setCardholder(event.target.value)}
                placeholder="Name on card"
                className="block w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
              />
              <p className="mt-2 text-xs leading-5 text-slate-500">
                Demo checkout: no card number or payment details are collected.
              </p>
            </div>
          )}

          <div className="mt-7 flex items-center justify-between border-t border-slate-100 pt-5">
            <span className="font-semibold">Amount due</span>
            <span className="text-xl font-bold text-indigo-700">
              ${(selectedSeats.length * Number(selectedEvent.price)).toFixed(2)}
            </span>
          </div>
          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <Link
              to="/checkout"
              className="rounded-xl border border-slate-300 px-5 py-3 text-center text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Back to checkout
            </Link>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isSubmitting ? 'Processing...' : 'Complete booking'}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}

export default Payment;
