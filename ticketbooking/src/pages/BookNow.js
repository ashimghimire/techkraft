import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { Link, useNavigate } from 'react-router-dom';

const apiBaseUrl = process.env.REACT_APP_API_BASE_URL;
const socketUrl =
  process.env.REACT_APP_SOCKET_URL ||
  (apiBaseUrl ? apiBaseUrl.replace(/\/api\/?$/, '') : '');

function BookNow({
  selectedSeats,
  onSelectedSeatsChange,
  selectedEvent,
}) {
  const [availability, setAvailability] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingSeats, setPendingSeats] = useState([]);
  const selectedSeatsRef = useRef(selectedSeats);
  const socketRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    selectedSeatsRef.current = selectedSeats;
  }, [selectedSeats]);

  useEffect(() => {
    if (!selectedEvent?.id) return undefined;

    const socket = io(socketUrl, {
      autoConnect: false,
      auth: { token: sessionStorage.getItem('token') },
    });
    const eventId = Number(selectedEvent.id);
    socketRef.current = socket;

    function joinEvent() {
      setConnectionStatus('connecting');
      socket.emit('join-event', eventId);
    }

    function handleSeatUpdate(update) {
      if (Number(update.eventId) !== eventId) return;
      setAvailability(update);
      setConnectionStatus('connected');
      const currentSeats = selectedSeatsRef.current;
      const myHeldSeats = update.myHeldSeats || [];
      if (currentSeats.some((seat) => !myHeldSeats.includes(seat))) {
        setNotice('A seat hold expired or was released. Please select it again.');
      }
      selectedSeatsRef.current = myHeldSeats;
      onSelectedSeatsChange(myHeldSeats);
    }

    function handleSeatError(error) {
      setErrorMessage(error.message || 'Unable to load seat availability.');
    }

    function handleEventDeleted() {
      setAvailability(null);
      setErrorMessage('This event is no longer available.');
    }

    socket.on('connect', joinEvent);
    socket.on('disconnect', () => setConnectionStatus('disconnected'));
    socket.on('connect_error', (error) => {
      setConnectionStatus('disconnected');
      setErrorMessage(error.message || 'Unable to connect to seat booking.');
    });
    socket.on('seats:update', handleSeatUpdate);
    socket.on('seats:error', handleSeatError);
    socket.on('event:deleted', handleEventDeleted);
    socket.connect();

    return () => {
      socket.emit('leave-event', eventId);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [selectedEvent?.id, onSelectedSeatsChange]);

  function toggleSeat(seat) {
    const socket = socketRef.current;
    if (!socket?.connected || pendingSeats.includes(seat)) return;
    setNotice('');
    setErrorMessage('');
    setPendingSeats((currentSeats) => [...currentSeats, seat]);
    const isSelected = selectedSeatsRef.current.includes(seat);
    socket.emit(
      isSelected ? 'seat-released' : 'seat-booked',
      { eventId: Number(selectedEvent.id), seatNumber: seat },
      (result) => {
        setPendingSeats((currentSeats) =>
          currentSeats.filter((pendingSeat) => pendingSeat !== seat)
        );
        if (result?.availability) {
          setAvailability(result.availability);
          const myHeldSeats = result.availability.myHeldSeats || [];
          selectedSeatsRef.current = myHeldSeats;
          onSelectedSeatsChange(myHeldSeats);
        }
        if (!result?.ok) {
          setErrorMessage(result?.message || 'Unable to update this seat.');
          return;
        }
      }
    );
  }

  function proceedToCheckout() {
    if (selectedSeats.length > 0) navigate('/checkout');
  }

  const seatSections = availability?.seatSections || selectedEvent?.seat_sections || [];
  const sectionForSeat = (seat) => {
    let firstSeat = 1;
    for (const section of seatSections) {
      const lastSeat = firstSeat + Number(section.capacity) - 1;
      if (seat >= firstSeat && seat <= lastSeat) {
        return { ...section, startSeat: firstSeat, endSeat: lastSeat };
      }
      firstSeat = lastSeat + 1;
    }
    return {
      name: 'General',
      price: Number(selectedEvent?.price || 0),
      startSeat: 1,
      endSeat: Number(availability?.capacity || selectedEvent?.capacity || 0),
    };
  };
  const selectedTotal = selectedSeats.reduce(
    (total, seat) => total + Number(sectionForSeat(seat).price),
    0
  );

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-8 text-slate-900 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <Link to="/" className="text-xl font-bold tracking-tight">
          ticket<span className="text-indigo-600">ly</span>
        </Link>
        <div className="mt-9">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-600">
            Choose your seats
          </p>
          <h1 className="mt-2 text-3xl font-bold sm:text-4xl">
            Make this trip yours.
          </h1>
        </div>

        {selectedEvent && (
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
            <p>
              <span className="font-medium text-slate-800">Event:</span>{' '}
              {selectedEvent.title}
            </p>
            <p>
              <span className="font-medium text-slate-800">Location:</span>{' '}
              {selectedEvent.location}
            </p>
            <p>
              <span className="font-medium text-slate-800">Date:</span>{' '}
              {new Date(selectedEvent.starts_at).toLocaleDateString()}
            </p>
            <p>
              <span className="font-medium text-slate-800">Time:</span>{' '}
              {new Date(selectedEvent.starts_at).toLocaleTimeString([], {
                hour: 'numeric',
                minute: '2-digit',
              })}
            </p>
          </div>
        )}
        <p
          className="mt-2 text-xs text-slate-500"
          aria-live="polite"
        >
          Seat updates: {connectionStatus}
        </p>

        {errorMessage && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">
            {errorMessage}
          </p>
        )}
        {notice && (
          <p role="status" className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
            {notice}
          </p>
        )}

        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_320px]">
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
            <div className="mx-auto mb-8 max-w-sm rounded-t-[50%] border-t-4 border-indigo-200 pt-4 text-center text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
              Front of the coach
            </div>
            {availability ? (
              <div className="mx-auto max-w-lg space-y-5">
                {seatSections.filter((section) => Number(section.capacity) > 0).map((section) => {
                  let firstSeat = 1;
                  for (const currentSection of seatSections) {
                    if (currentSection.name === section.name) break;
                    firstSeat += Number(currentSection.capacity);
                  }
                  const sectionSeats = Array.from(
                    { length: Number(section.capacity) },
                    (_unused, index) => firstSeat + index
                  );

                  return (
                    <div
                      key={section.name}
                      className="rounded-2xl border border-slate-200 p-4"
                    >
                      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                        <h2 className="font-bold text-slate-800">{section.name}</h2>
                        <p className="text-sm text-slate-500">
                          ${Number(section.price).toFixed(2)} per seat
                        </p>
                      </div>
                      <div className="grid grid-cols-3 gap-3 sm:gap-4">
                        {sectionSeats.map((seat) => {
                  const booked = availability.bookedSeats.includes(seat);
                  const held = availability.heldSeats.includes(seat);
                  const unavailable =
                    booked ||
                    (held && !selectedSeats.includes(seat)) ||
                    connectionStatus !== 'connected' ||
                    pendingSeats.includes(seat);
                  const selected = selectedSeats.includes(seat);

                  return (
                    <button
                      key={seat}
                      type="button"
                      disabled={unavailable}
                      aria-pressed={selected}
                      aria-label={`${section.name}, seat ${seat}${booked ? ', booked' : selected ? ', held for you' : held ? ', held by another customer' : unavailable ? ', availability connection lost' : ', available'}`}
                      onClick={() => toggleSeat(seat)}
                      className={`flex aspect-square items-center justify-center rounded-xl border text-sm font-semibold transition ${
                        booked
                          ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                          : held && !selected
                            ? 'cursor-not-allowed border-amber-200 bg-amber-50 text-amber-500'
                            : connectionStatus !== 'connected' || pendingSeats.includes(seat)
                              ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                          : selected
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-400 hover:bg-indigo-50'
                      }`}
                    >
                      {String(seat).padStart(2, '0')}
                    </button>
                  );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="py-12 text-center text-sm text-slate-500">
                {selectedEvent
                  ? 'Connecting to live seat availability...'
                  : 'Choose an event to see available seats.'}
              </p>
            )}
            <div className="mt-8 flex flex-wrap justify-center gap-5 text-sm text-slate-500">
              <span className="flex items-center gap-2">
                <span className="h-4 w-4 rounded border border-slate-300 bg-white" />
                Available
              </span>
              <span className="flex items-center gap-2">
                <span className="h-4 w-4 rounded bg-indigo-600" />
                Held for you
              </span>
              <span className="flex items-center gap-2">
                <span className="h-4 w-4 rounded border border-amber-200 bg-amber-50" />
                Held by another customer
              </span>
              <span className="flex items-center gap-2">
                <span className="h-4 w-4 rounded bg-slate-200" />
                Booked
              </span>
            </div>
          </section>

          <aside className="h-fit rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold">Your selection</h2>
            <p className="mt-1 text-sm text-slate-500">Seat prices vary by section</p>
            <div className="my-5 border-t border-slate-100" />
            <p className="text-sm text-slate-500">Selected seats</p>
            <p className="mt-1 min-h-6 font-semibold">
              {selectedSeats.length
                ? selectedSeats
                    .map((seat) => `#${seat} ${sectionForSeat(seat).name}`)
                    .join(', ')
                : 'No seats selected'}
            </p>
            {selectedSeats.length > 0 && (
              <p className="mt-2 text-xs text-amber-700">
                Seats are held for 10 minutes. Complete your booking before the hold expires.
              </p>
            )}
            <div className="mt-5 flex justify-between border-t border-slate-100 pt-4">
              <span className="font-semibold">Total</span>
              <span className="font-bold text-indigo-700">
                ${selectedTotal.toFixed(2)}
              </span>
            </div>
            <button
              type="button"
              onClick={proceedToCheckout}
              disabled={!selectedSeats.length || !availability}
              className="mt-6 w-full rounded-xl bg-indigo-600 px-4 py-3 font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              Proceed to checkout
            </button>
            <Link
              to="/"
              className="mt-4 block text-center text-sm font-medium text-slate-500 hover:text-slate-700"
            >
              Back to dashboard
            </Link>
          </aside>
        </div>
      </div>
    </main>
  );
}

export default BookNow;
