import { Link, Navigate } from 'react-router-dom';

function Checkout({ selectedSeats, selectedEvent }) {
  if (!selectedSeats.length || !selectedEvent) {
    return <Navigate to="/book-now" replace />;
  }
  const sections = selectedEvent.seat_sections || [];
  function getSeatSection(seat) {
    let firstSeat = 1;
    for (const section of sections) {
      const lastSeat = firstSeat + Number(section.capacity) - 1;
      if (seat >= firstSeat && seat <= lastSeat) return section;
      firstSeat = lastSeat + 1;
    }
    return { name: 'General', price: Number(selectedEvent.price) };
  }
  const total = selectedSeats.reduce(
    (sum, seat) => sum + Number(getSeatSection(seat).price),
    0
  );

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-8 text-slate-900 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link to="/" className="text-xl font-bold tracking-tight">
          ticket<span className="text-indigo-600">ly</span>
        </Link>
        <p className="mt-9 text-sm font-semibold uppercase tracking-[0.18em] text-indigo-600">
          Step 2 of 3
        </p>
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Review your trip</h1>
        <p className="mt-2 text-slate-500">
          Check your booking details before continuing to payment.
        </p>

        <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-indigo-600">Your journey</p>
              <h2 className="mt-2 text-xl font-bold">{selectedEvent.title}</h2>
              <p className="mt-1 text-slate-500">
                {selectedEvent.location}
              </p>
            </div>
            <span className="rounded-full bg-indigo-50 px-3 py-1.5 text-sm font-semibold text-indigo-700">
              {new Date(selectedEvent.starts_at).toLocaleString()}
            </span>
          </div>
          <div className="my-6 border-t border-dashed border-slate-200" />
          <div className="flex justify-between gap-4">
            <div>
              <p className="text-sm text-slate-500">Seats</p>
              <p className="mt-1 font-semibold">
                {selectedSeats
                  .map((seat) => `#${seat} ${getSeatSection(seat).name}`)
                  .join(', ')}
              </p>
            </div>
            <div className="text-right">
              <p className="text-sm text-slate-500">
                {selectedSeats.map((seat) => (
                  <span key={seat} className="block">
                    Seat #{seat} · {getSeatSection(seat).name} · $
                    {Number(getSeatSection(seat).price).toFixed(2)}
                  </span>
                ))}
              </p>
              <p className="mt-1 text-xl font-bold">${total.toFixed(2)}</p>
            </div>
          </div>
          <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <Link
              to="/book-now"
              className="rounded-xl border border-slate-300 px-5 py-3 text-center text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Change seats
            </Link>
            <Link
              to="/payment"
              className="rounded-xl bg-indigo-600 px-5 py-3 text-center text-sm font-semibold text-white transition hover:bg-indigo-700"
            >
              Continue to payment · ${total.toFixed(2)}
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}

export default Checkout;
