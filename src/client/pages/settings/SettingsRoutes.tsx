import { Route, Routes } from "react-router-dom";
import SettingsHome from "./SettingsHome";
import Profile from "./Profile";
import Signature from "./Signature";
import Voice from "./Voice";
import WorkSamples from "./WorkSamples";
import Services from "./Services";
import FitProfiles from "./FitProfiles";
import Suppressions from "./Suppressions";
import Mailboxes from "./Mailboxes";
import Google from "./Google";
import Usage from "./Usage";
import Security from "./Security";
import Footer from "./Footer";
import Helper from "./Helper";
import VoiceTest from "./VoiceTest";
import Scores from "./Scores";
import Packages from "./Packages";
import Booking from "./Booking";
import Documents from "./Documents";
import Billing from "./Billing";
import Sops from "./Sops";
import Work from "./Work";
import AutoApprove from "./AutoApprove";

/** Every /settings/* page, grouped so App lazy-loads them as one chunk instead of twenty-three. */
export default function SettingsRoutes() {
  return (
    <Routes>
      <Route index element={<SettingsHome />} />
      <Route path="profile" element={<Profile />} />
      <Route path="signature" element={<Signature />} />
      <Route path="voice" element={<Voice />} />
      <Route path="work-samples" element={<WorkSamples />} />
      <Route path="services" element={<Services />} />
      <Route path="fit-profiles" element={<FitProfiles />} />
      <Route path="suppressions" element={<Suppressions />} />
      <Route path="mailboxes" element={<Mailboxes />} />
      <Route path="google" element={<Google />} />
      <Route path="usage" element={<Usage />} />
      <Route path="security" element={<Security />} />
      <Route path="footer" element={<Footer />} />
      <Route path="helper" element={<Helper />} />
      <Route path="voice-test" element={<VoiceTest />} />
      <Route path="scores" element={<Scores />} />
      <Route path="packages" element={<Packages />} />
      <Route path="booking" element={<Booking />} />
      <Route path="documents" element={<Documents />} />
      <Route path="billing" element={<Billing />} />
      <Route path="sops" element={<Sops />} />
      <Route path="work" element={<Work />} />
      <Route path="auto-approve" element={<AutoApprove />} />
    </Routes>
  );
}
