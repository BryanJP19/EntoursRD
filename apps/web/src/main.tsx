import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Outlet, RouterProvider } from "react-router";
import "./index.css";
import { Layout } from "./components/layout/Layout";
import { HomePage } from "./pages/HomePage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { RouteError } from "./pages/RouteError";
import { AuthProvider } from "./lib/auth";

// Las páginas secundarias se cargan bajo demanda para que el inicio cargue rápido.
const page =
  <K extends string>(
    load: () => Promise<Record<K, React.ComponentType>>,
    name: K,
  ) =>
  async () => ({ Component: (await load())[name] });

const admin = <K extends string>(
  name: K,
  load: () => Promise<Record<K, React.ComponentType>>,
) => page(load, name);

const router = createBrowserRouter([
  // Panel interno (ERP): sin el layout público, protegido por sesión y permisos.
  // La sesión solo se consulta aquí, así el sitio público no hace peticiones de autenticación.
  {
    element: (
      <AuthProvider>
        <Outlet />
      </AuthProvider>
    ),
    errorElement: <RouteError />,
    children: [
      {
        path: "/admin/login",
        lazy: admin("AdminLoginPage", () => import("./admin/LoginPage")),
      },
      {
        path: "/admin",
        lazy: admin("AdminLayout", () => import("./admin/AdminLayout")),
        hydrateFallbackElement: null,
        errorElement: <RouteError />,
        children: [
          {
            index: true,
            lazy: admin(
              "DashboardPage",
              () => import("./admin/pages/DashboardPage"),
            ),
          },
          {
            path: "reservas",
            lazy: admin(
              "BookingsPage",
              () => import("./admin/pages/BookingsPage"),
            ),
          },
          {
            path: "tours",
            lazy: admin("ToursPage", () => import("./admin/pages/ToursPage")),
          },
          {
            path: "tours/:id",
            lazy: admin(
              "TourEditorPage",
              () => import("./admin/pages/TourEditorPage"),
            ),
          },
          {
            path: "operacion",
            lazy: admin(
              "OperationsPage",
              () => import("./admin/pages/OperationsPage"),
            ),
          },
          {
            path: "finanzas",
            lazy: admin(
              "FinancePage",
              () => import("./admin/pages/FinancePage"),
            ),
          },
          {
            path: "proveedores",
            lazy: admin(
              "SuppliersPage",
              () => import("./admin/pages/CatalogPages"),
            ),
          },
          {
            path: "vehiculos",
            lazy: admin(
              "VehiclesPage",
              () => import("./admin/pages/CatalogPages"),
            ),
          },
          {
            path: "personal",
            lazy: admin(
              "EmployeesPage",
              () => import("./admin/pages/CatalogPages"),
            ),
          },
          {
            path: "documentos",
            lazy: admin(
              "DocumentsPage",
              () => import("./admin/pages/SystemPages"),
            ),
          },
          {
            path: "usuarios",
            lazy: admin("UsersPage", () => import("./admin/pages/SystemPages")),
          },
          {
            path: "bitacora",
            lazy: admin("AuditPage", () => import("./admin/pages/SystemPages")),
          },
          {
            path: "clientes",
            lazy: admin(
              "CustomersPage",
              () => import("./admin/pages/CustomersPage"),
            ),
          },
          {
            path: "clientes/:id",
            lazy: admin(
              "CustomerDetailPage",
              () => import("./admin/pages/CustomersPage"),
            ),
          },
          {
            path: "crm",
            lazy: admin("CrmPage", () => import("./admin/pages/CrmPage")),
          },
          {
            path: "campanas",
            lazy: admin(
              "CampaignsPage",
              () => import("./admin/pages/CampaignsPage"),
            ),
          },
        ],
      },
    ],
  },
  {
    element: <Layout />,
    hydrateFallbackElement: null,
    errorElement: <RouteError />,
    children: [
      { path: "/", element: <HomePage /> },
      {
        path: "/tours",
        lazy: page(() => import("./pages/ToursPage"), "ToursPage"),
      },
      {
        path: "/tours/:slug",
        lazy: page(() => import("./pages/TourDetailPage"), "TourDetailPage"),
      },
      {
        path: "/baja",
        lazy: page(() => import("./pages/UnsubscribePage"), "UnsubscribePage"),
      },
      {
        path: "/destinos",
        lazy: page(
          () => import("./pages/DestinationsPage"),
          "DestinationsPage",
        ),
      },
      {
        path: "/nosotros",
        lazy: page(() => import("./pages/AboutPage"), "AboutPage"),
      },
      {
        path: "/galeria",
        lazy: page(() => import("./pages/GalleryPage"), "GalleryPage"),
      },
      {
        path: "/contacto",
        lazy: page(() => import("./pages/ContactPage"), "ContactPage"),
      },
      {
        path: "/reservar/:slug",
        lazy: page(() => import("./pages/BookingPage"), "BookingPage"),
      },
      {
        path: "/reserva/:code",
        lazy: page(
          () => import("./pages/ConfirmationPage"),
          "ConfirmationPage",
        ),
      },
      {
        path: "/mi-reserva",
        lazy: page(() => import("./pages/LookupPage"), "LookupPage"),
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
