import { Route, Routes } from "react-router-dom";
import SettingsHome from "./SettingsHome";
import Profile from "./Profile";
import JobSearch from "./JobSearch";
import Signature from "./Signature";
import Voice from "./Voice";
import WorkSamples from "./WorkSamples";
import Services from "./Services";
import FitProfiles from "./FitProfiles";
import Suppressions from "./Suppressions";
import Google from "./Google";
import Usage from "./Usage";
import Footer from "./Footer";
import Scores from "./Scores";

/** Every /settings/* page, grouped so App lazy-loads them as one chunk instead of thirteen. */
export default function SettingsRoutes() {
  return (
    <Routes>
      <Route index element={<SettingsHome />} />
      <Route path="profile" element={<Profile />} />
      <Route path="job-search" element={<JobSearch />} />
      <Route path="signature" element={<Signature />} />
      <Route path="voice" element={<Voice />} />
      <Route path="work-samples" element={<WorkSamples />} />
      <Route path="services" element={<Services />} />
      <Route path="fit-profiles" element={<FitProfiles />} />
      <Route path="suppressions" element={<Suppressions />} />
      <Route path="google" element={<Google />} />
      <Route path="usage" element={<Usage />} />
      <Route path="footer" element={<Footer />} />
      <Route path="scores" element={<Scores />} />
    </Routes>
  );
}
