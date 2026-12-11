import { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import BookNow from './BookNow';
import Checkout from './Checkout';
import Account from './Account';
import Dashboard from './Dashboard';
import CreateEvent from './CreateEvent';
import EventSelection from './EventSelection';
import Login from './Login';
import OrderSuccess from './OrderSuccess';
import Payment from './Payment';

function ProtectedRoute({ children }) {
  return sessionStorage.getItem('token') ? children : <Navigate to="/login" replace />;
}

function AppRoutes() {
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [order, setOrder] = useState(null);

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/account"
        element={
          <ProtectedRoute>
            <Account />
          </ProtectedRoute>
        }
      />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Dashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <Dashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/select-event"
        element={
          <ProtectedRoute>
            <EventSelection
              onEventSelected={(event) => {
                setSelectedEvent(event);
                setSelectedSeats([]);
              }}
            />
          </ProtectedRoute>
        }
      />
      <Route
        path="/events/new"
        element={
          <ProtectedRoute>
            <CreateEvent />
          </ProtectedRoute>
        }
      />
      <Route
        path="/book-now"
        element={
          <ProtectedRoute>
            {selectedEvent ? (
              <BookNow
                selectedSeats={selectedSeats}
                onSelectedSeatsChange={setSelectedSeats}
                selectedEvent={selectedEvent}
              />
            ) : (
              <Navigate to="/select-event" replace />
            )}
          </ProtectedRoute>
        }
      />
      <Route
        path="/checkout"
        element={
          <ProtectedRoute>
            <Checkout selectedSeats={selectedSeats} selectedEvent={selectedEvent} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/payment"
        element={
          <ProtectedRoute>
            <Payment
              selectedSeats={selectedSeats}
              selectedEvent={selectedEvent}
              onOrder={setOrder}
            />
          </ProtectedRoute>
        }
      />
      <Route
        path="/order-success"
        element={
          <ProtectedRoute>
            <OrderSuccess order={order} />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default AppRoutes;
