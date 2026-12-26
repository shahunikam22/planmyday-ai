import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "./lib/theme";
import { AuthProvider } from "./lib/auth";
import { AppShell } from "./components/AppShell";
import { LandingPage } from "./pages/LandingPage";
import { DashboardPage } from "./pages/DashboardPage";
import { PlannerPage } from "./pages/PlannerPage";
import { PlanViewPage } from "./pages/PlanViewPage";
import { ChatPage } from "./pages/ChatPage";
import { ExplorePage } from "./pages/ExplorePage";
import { SavedPage } from "./pages/SavedPage";
import { GenAILabPage } from "./pages/GenAILabPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SharedPlanPage } from "./pages/SharedPlanPage";

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <AppShell>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/planner" element={<PlannerPage />} />
              <Route path="/plans/:planId" element={<PlanViewPage />} />
              <Route path="/chat" element={<ChatPage />} />
              <Route path="/explore" element={<ExplorePage />} />
              <Route path="/saved" element={<SavedPage />} />
              <Route path="/genai-lab" element={<GenAILabPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/share/:token" element={<SharedPlanPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AppShell>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
