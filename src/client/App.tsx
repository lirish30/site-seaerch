import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import Login from "./pages/Login";
import Shell from "./components/Shell";

// Route-level code splitting: each page is fetched when first visited, so the entry bundle stays small.
// Login and Shell stay eager so the sign-in screen and sidebar never wait on a network round trip.
const NewSearch = lazy(() => import("./pages/NewSearch"));
const SearchDetail = lazy(() => import("./pages/SearchDetail"));
const LeadDetail = lazy(() => import("./pages/LeadDetail"));
const AllLeads = lazy(() => import("./pages/AllLeads"));
const Report = lazy(() => import("./pages/Report"));
const Radar = lazy(() => import("./pages/Radar"));
const Promising = lazy(() => import("./pages/Promising"));
const Import = lazy(() => import("./pages/Import"));
const Today = lazy(() => import("./pages/Today"));
const Outreach = lazy(() => import("./pages/Outreach"));
const SearchHistory = lazy(() => import("./pages/SearchHistory"));
const SettingsRoutes = lazy(() => import("./pages/settings/SettingsRoutes"));

// Every page draws its own header and `.page-body` inside the panel.
export default function App() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/r/*" element={<Report />} />
        <Route path="*" element={
          <Shell>
            <Suspense fallback={null}>
              <Routes>
                <Route path="/" element={<NewSearch />} />
                <Route path="/searches" element={<SearchHistory />} />
                <Route path="/searches/:id" element={<SearchDetail />} />
                <Route path="/today" element={<Today />} />
                <Route path="/leads" element={<AllLeads />} />
                <Route path="/leads/:id" element={<LeadDetail />} />
                <Route path="/promising" element={<Promising />} />
                <Route path="/import" element={<Import />} />
                <Route path="/outreach" element={<Outreach />} />
                <Route path="/radar" element={<Radar />} />
                <Route path="/settings/*" element={<SettingsRoutes />} />
              </Routes>
            </Suspense>
          </Shell>
        } />
      </Routes>
    </Suspense>
  );
}
