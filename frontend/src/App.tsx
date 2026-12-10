import { Route, Routes } from "react-router-dom";
import AppShell from "./components/AppShell";
import { TourProvider } from "./components/Tour";
import Home from "./pages/Home";
import Lobby from "./pages/Lobby";
import Deploy from "./pages/Deploy";
import Battle from "./pages/Battle";
import Rewards from "./pages/Rewards";
import Leaderboard from "./pages/Leaderboard";
import Profile from "./pages/Profile";

export default function App() {
  return (
    <TourProvider>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          <Route path="lobby" element={<Lobby />} />
          <Route path="match/:id/deploy" element={<Deploy />} />
          <Route path="match/:id" element={<Battle />} />
          <Route path="rewards" element={<Rewards />} />
          <Route path="leaderboard" element={<Leaderboard />} />
          <Route path="profile" element={<Profile />} />
          <Route path="*" element={<Home />} />
        </Route>
      </Routes>
    </TourProvider>
  );
}
