import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../services/api", () => ({
  fetchCities: vi.fn(),
  fetchRadarStations: vi.fn(),
  fetchWeather: vi.fn(),
}));

vi.mock("leaflet", () => ({
  default: {
    divIcon: vi.fn(() => ({})),
    icon: vi.fn(() => ({})),
  },
}));

vi.mock("react-leaflet", () => {
  const Passthrough = ({ children }) => <div>{children}</div>;
  return {
    MapContainer: Passthrough,
    TileLayer: () => null,
    Circle: () => null,
    Marker: () => null,
    ImageOverlay: () => null,
    useMap: () => ({ flyTo: vi.fn() }),
  };
});

vi.mock("../components/WeatherPanel", () => ({ default: () => null }));

// Visor simulado: publica overlays con una URL fija o nueva y muestra el
// aviso de error que recibe del mapa.
vi.mock("../components/RadarViewer", () => ({
  default: ({ onOverlayChange, overlayError }) => (
    <div>
      <span data-testid="viewer-error">{overlayError || ""}</span>
      <button
        onClick={() =>
          onOverlayChange({
            key: "k1",
            radarId: "guaviare",
            code: "GUA",
            url: "https://x/GUA-1.png",
            warning: null,
            visible: true,
            opacity: 0.65,
          })
        }
      >
        publicar 1
      </button>
      <button
        onClick={() =>
          onOverlayChange({
            key: "k1",
            radarId: "guaviare",
            code: "GUA",
            url: "https://x/GUA-1.png",
            warning: null,
            visible: true,
            opacity: 0.3,
          })
        }
      >
        cambiar opacidad
      </button>
      <button
        onClick={() =>
          onOverlayChange({
            key: "k2",
            radarId: "guaviare",
            code: "GUA",
            url: "https://x/GUA-2.png",
            warning: null,
            visible: true,
            opacity: 0.65,
          })
        }
      >
        publicar 2
      </button>
    </div>
  ),
}));

// Capa simulada: expone un boton que dispara el fallo de carga con su URL.
vi.mock("../components/RadarOverlayLayer", () => ({
  default: ({ url, onError }) => (
    <button onClick={() => onError(url)}>fallar capa</button>
  ),
}));

import {
  fetchCities,
  fetchRadarStations,
  fetchWeather,
} from "../../services/api";
import PublicMap from "./PublicMap";

const ERROR_TEXT = /No se pudo cargar la imagen del overlay del radar/;

function renderMap() {
  return render(
    <MemoryRouter>
      <PublicMap />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.mocked(fetchCities).mockReset();
  vi.mocked(fetchRadarStations).mockReset();
  vi.mocked(fetchWeather).mockReset();
  vi.mocked(fetchCities).mockResolvedValue({
    cities: [{ name: "Bogotá", lat: 4.6, lon: -74.1, default: true }],
  });
  vi.mocked(fetchRadarStations).mockResolvedValue({ stations: [] });
  vi.mocked(fetchWeather).mockResolvedValue({});
});

describe("PublicMap — error del overlay", () => {
  it("mantiene el aviso al cambiar la opacidad y lo limpia con una URL nueva", async () => {
    renderMap();

    fireEvent.click(await screen.findByRole("tab", { name: "Radar" }));
    fireEvent.click(screen.getByRole("button", { name: "publicar 1" }));

    fireEvent.click(await screen.findByRole("button", { name: "fallar capa" }));
    const badge = await screen.findByRole("status");
    expect(badge).toHaveTextContent(ERROR_TEXT);
    expect(screen.getByTestId("viewer-error").textContent).toMatch(ERROR_TEXT);

    // Misma URL: el aviso sigue siendo cierto y no se borra.
    fireEvent.click(screen.getByRole("button", { name: "cambiar opacidad" }));
    expect(screen.getByRole("status")).toHaveTextContent(ERROR_TEXT);

    // URL nueva: se habilita un intento limpio y el aviso desaparece.
    fireEvent.click(screen.getByRole("button", { name: "publicar 2" }));
    await waitFor(() =>
      expect(screen.queryByRole("status")).not.toBeInTheDocument()
    );
    expect(screen.getByTestId("viewer-error").textContent).toBe("");
  });
});
