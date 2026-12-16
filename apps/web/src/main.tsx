import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import './index.css';
import { Layout } from './components/layout/Layout';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { RouteError } from './pages/RouteError';

// Las páginas secundarias se cargan bajo demanda para que el inicio cargue rápido.
const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) => async () => ({ Component: (await load())[name] });

const router = createBrowserRouter([
  {
    element: <Layout />,
    hydrateFallbackElement: null,
    errorElement: <RouteError />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/tours', lazy: page(() => import('./pages/ToursPage'), 'ToursPage') },
      { path: '/tours/:slug', lazy: page(() => import('./pages/TourDetailPage'), 'TourDetailPage') },
      { path: '/destinos', lazy: page(() => import('./pages/DestinationsPage'), 'DestinationsPage') },
      { path: '/nosotros', lazy: page(() => import('./pages/AboutPage'), 'AboutPage') },
      { path: '/galeria', lazy: page(() => import('./pages/GalleryPage'), 'GalleryPage') },
      { path: '/contacto', lazy: page(() => import('./pages/ContactPage'), 'ContactPage') },
      { path: '/reservar/:slug', lazy: page(() => import('./pages/BookingPage'), 'BookingPage') },
      { path: '/reserva/:code', lazy: page(() => import('./pages/ConfirmationPage'), 'ConfirmationPage') },
      { path: '/mi-reserva', lazy: page(() => import('./pages/LookupPage'), 'LookupPage') },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
