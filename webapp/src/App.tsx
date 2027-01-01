import { BrowserRouter, Route, Routes } from "react-router-dom";
import HomePage from "./pages/HomePage";
import JoinMatchPage from './pages/JoinMatchPage';
import MatchPage from './pages/MatchPage';
import NewMatchPage from './pages/NewMatchPage';
import TutorialPage from './pages/TutorialPage';
import { getBasePath } from "./utils/basePath";
import { UIOptionsProvider } from "./utils/UIOptionsContext";

function App() {
  return (
    <UIOptionsProvider>
      <BrowserRouter basename={getBasePath()}>
        <Routes>
          <Route path="/">
            <Route index element={<HomePage />} />
            <Route path=":id" element={<MatchPage />} />
            <Route path="newMatch" element={<NewMatchPage />} />
            <Route path="joinMatch" element={<JoinMatchPage />} />
            <Route path="tutorial" element={<TutorialPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </UIOptionsProvider>
  );
}

export default App;
