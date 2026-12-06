import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import Login from "./pages/Login";
import Shell from "./components/Shell";

// Route-level code splitting: each page is fetched when first visited, so the entry bundle stays small.
// Login and Shell stay eager so the sign-in screen and sidebar never wait on a network round trip.
// Public client pages (/r, /p, /o, ...) are split too, so a visitor never downloads the admin app.
const Report = lazy(() => import("./pages/Report"));
const Proposal = lazy(() => import("./pages/Proposal"));
const Onboard = lazy(() => import("./pages/Onboard"));
const ChangeOrder = lazy(() => import("./pages/ChangeOrder"));
const Subscribe = lazy(() => import("./pages/Subscribe"));
const CareReportPage = lazy(() => import("./pages/CareReportPage"));
const SeoReportPage = lazy(() => import("./pages/SeoReportPage"));
const StrategyMemoPage = lazy(() => import("./pages/StrategyMemoPage"));

const NewSearch = lazy(() => import("./pages/NewSearch"));
const SearchHistory = lazy(() => import("./pages/SearchHistory"));
const SearchDetail = lazy(() => import("./pages/SearchDetail"));
const Today = lazy(() => import("./pages/Today"));
const Approvals = lazy(() => import("./pages/Approvals"));
const AllLeads = lazy(() => import("./pages/AllLeads"));
const LeadDetail = lazy(() => import("./pages/LeadDetail"));
const VideoEditor = lazy(() => import("./pages/VideoEditor"));
const Promising = lazy(() => import("./pages/Promising"));
const Import = lazy(() => import("./pages/Import"));
const Outreach = lazy(() => import("./pages/Outreach"));
const Campaigns = lazy(() => import("./pages/Campaigns"));
const Pipeline = lazy(() => import("./pages/Pipeline"));
const DealPage = lazy(() => import("./pages/Deal"));
const DeckPage = lazy(() => import("./pages/Deck"));
const Projects = lazy(() => import("./pages/Projects"));
const ProjectPage = lazy(() => import("./pages/Project"));
const Timesheet = lazy(() => import("./pages/Timesheet"));
const Billing = lazy(() => import("./pages/Billing"));
const Money = lazy(() => import("./pages/Money"));
const Batches = lazy(() => import("./pages/Batches"));
const Studio = lazy(() => import("./pages/Studio"));
const Care = lazy(() => import("./pages/Care"));
const CareUpdates = lazy(() => import("./pages/CareUpdates"));
const CareRunPage = lazy(() => import("./pages/CareUpdates").then((m) => ({ default: m.CareRunPage })));
const CareReports = lazy(() => import("./pages/CareReports"));
const SeoBoard = lazy(() => import("./pages/SeoBoard"));
const Clients = lazy(() => import("./pages/Clients"));
const ClientPage = lazy(() => import("./pages/Client"));
const TaskRedirect = lazy(() => import("./pages/TaskRedirect"));
const Radar = lazy(() => import("./pages/Radar"));
const NicheTest = lazy(() => import("./pages/NicheTest"));
// All /settings/* pages ship as one chunk.
const SettingsRoutes = lazy(() => import("./pages/settings/SettingsRoutes"));

// Every page draws its own header and `.page-body` inside the panel.
export default function App() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/r/*" element={<Report />} />
        <Route path="/p/*" element={<Proposal />} />
        <Route path="/o/*" element={<Onboard />} />
        <Route path="/c/*" element={<ChangeOrder />} />
        <Route path="/s/*" element={<Subscribe />} />
        <Route path="/m/*" element={<CareReportPage />} />
        <Route path="/l/*" element={<SeoReportPage />} />
        <Route path="/y/*" element={<StrategyMemoPage />} />
        <Route path="*" element={
          <Shell>
            <Suspense fallback={null}>
              <Routes>
                <Route path="/" element={<NewSearch />} />
                <Route path="/searches" element={<SearchHistory />} />
                <Route path="/searches/:id" element={<SearchDetail />} />
                <Route path="/today" element={<Today />} />
                <Route path="/approvals" element={<Approvals />} />
                <Route path="/leads" element={<AllLeads />} />
                <Route path="/leads/:id" element={<LeadDetail />} />
                <Route path="/leads/:id/video" element={<VideoEditor />} />
                <Route path="/promising" element={<Promising />} />
                <Route path="/import" element={<Import />} />
                <Route path="/outreach" element={<Outreach />} />
                <Route path="/campaigns" element={<Campaigns />} />
                <Route path="/pipeline" element={<Pipeline />} />
                <Route path="/deals/:id" element={<DealPage />} />
                <Route path="/deals/:id/deck" element={<DeckPage />} />
                <Route path="/projects" element={<Projects />} />
                <Route path="/projects/:id" element={<ProjectPage />} />
                <Route path="/timesheet" element={<Timesheet />} />
                <Route path="/billing" element={<Billing />} />
                <Route path="/money" element={<Money />} />
                <Route path="/batches" element={<Batches />} />
                <Route path="/studio" element={<Studio />} />
                <Route path="/care" element={<Care />} />
                <Route path="/care/updates" element={<CareUpdates />} />
                <Route path="/care/reports" element={<CareReports />} />
                <Route path="/care/runs/:id" element={<CareRunPage />} />
                <Route path="/seo" element={<SeoBoard />} />
                <Route path="/clients" element={<Clients />} />
                <Route path="/clients/:id" element={<ClientPage />} />
                <Route path="/tasks/:id" element={<TaskRedirect />} />
                <Route path="/radar" element={<Radar />} />
                <Route path="/niche-test" element={<NicheTest />} />
                <Route path="/settings/*" element={<SettingsRoutes />} />
              </Routes>
            </Suspense>
          </Shell>
        } />
      </Routes>
    </Suspense>
  );
}
