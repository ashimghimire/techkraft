import { Link, Navigate } from 'react-router-dom';

function OrderSuccess({ order }) {
  if (!order) return <Navigate to="/" replace />;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-5 py-12 text-slate-900">
      <section className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-sm sm:p-10">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl text-emerald-700">
          ✓
        </div>
        <p className="mt-6 text-sm font-semibold uppercase tracking-[0.18em] text-emerald-700">
          Booking confirmed
        </p>
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">
          Your order is successful!
        </h1>
        <p className="mt-3 leading-7 text-slate-500">
          You’re all set for {order.eventTitle}. Your trip details are below.
        </p>

        <div className="mt-8 rounded-2xl bg-slate-50 p-5 text-left">
          <div className="flex justify-between gap-4 border-b border-slate-200 pb-4">
            <span className="text-sm text-slate-500">Booking reference</span>
            <span className="font-semibold">{order.id}</span>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 py-4">
            <span className="text-sm text-slate-500">Event</span>
            <span className="text-right font-semibold">{order.eventTitle}</span>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 py-4">
            <span className="text-sm text-slate-500">Location</span>
            <span className="text-right font-semibold">{order.location}</span>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 py-4">
            <span className="text-sm text-slate-500">Date</span>
            <span className="text-right font-semibold">
              {new Date(order.startsAt).toLocaleString()}
            </span>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 py-4">
            <span className="text-sm text-slate-500">Seats</span>
            <span className="text-right font-semibold">
              {order.seats.map((seat) => `#${seat}`).join(', ')}
            </span>
          </div>
          <div className="flex justify-between gap-4 border-b border-slate-200 py-4">
            <span className="text-sm text-slate-500">Payment</span>
            <span className="font-semibold">{order.paymentMethod}</span>
          </div>
          <div className="flex justify-between gap-4 pt-4">
            <span className="text-sm text-slate-500">Total</span>
            <span className="font-bold">${order.total.toFixed(2)}</span>
          </div>
        </div>

        <Link
          to="/"
          className="mt-7 inline-flex w-full items-center justify-center rounded-xl bg-indigo-600 px-5 py-3 font-semibold text-white transition hover:bg-indigo-700"
        >
          Back to dashboard
        </Link>
      </section>
    </main>
  );
}

export default OrderSuccess;
