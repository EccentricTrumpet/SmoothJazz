import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import TutorialPage from "./TutorialPage";

test("interactive tutorial validates scenario 1 answer", () => {
  render(
    <MemoryRouter>
      <TutorialPage />
    </MemoryRouter>
  );
  expect(screen.getByTestId("tutorial-scenario")).toBeInTheDocument();
  fireEvent.click(screen.getByTestId("tutorial-card-S2"));
  fireEvent.click(screen.getByTestId("tutorial-check-btn"));
  expect(screen.getByTestId("tutorial-feedback")).toHaveTextContent("Correct!");
});
