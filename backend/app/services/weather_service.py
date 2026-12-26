"""Weather lookup using Open-Meteo (free, no API key) with honest sample fallback."""

from __future__ import annotations

import httpx

from app.config import get_settings

CITY_COORDS: dict[str, tuple[float, float]] = {
    "Pune": (18.5204, 73.8567),
    "Mumbai": (19.0760, 72.8777),
    "Bengaluru": (12.9716, 77.5946),
    "Delhi": (28.6139, 77.2090),
    "Jaipur": (26.9124, 75.7873),
    "Hyderabad": (17.3850, 78.4867),
    "Goa": (15.4909, 73.8278),
}

WMO_DESCRIPTIONS: dict[int, tuple[str, bool]] = {
    0: ("Clear sky", False),
    1: ("Mainly clear", False),
    2: ("Partly cloudy", False),
    3: ("Overcast", False),
    45: ("Foggy", False),
    48: ("Depositing rime fog", False),
    51: ("Light drizzle", True),
    53: ("Moderate drizzle", True),
    55: ("Dense drizzle", True),
    61: ("Slight rain", True),
    63: ("Moderate rain", True),
    65: ("Heavy rain", True),
    80: ("Slight rain showers", True),
    81: ("Moderate rain showers", True),
    82: ("Violent rain showers", True),
    95: ("Thunderstorm", True),
}


def get_city_weather(city: str) -> dict:
    """Fetch live weather from Open-Meteo, or return a clearly labelled sample status."""
    settings = get_settings()
    coords = CITY_COORDS.get(city, CITY_COORDS["Pune"])
    lat, lon = coords

    if settings.enable_live_weather:
        try:
            url = (
                "https://api.open-meteo.com/v1/forecast"
                f"?latitude={lat}&longitude={lon}"
                "&current=temperature_2m,precipitation,weather_code,wind_speed_10m"
                "&timezone=auto"
            )
            with httpx.Client(timeout=settings.weather_timeout_seconds) as client:
                resp = client.get(url)
                resp.raise_for_status()
                current = resp.json().get("current", {})
                code = int(current.get("weather_code", 0))
                precip = float(current.get("precipitation", 0.0) or 0.0)
                desc, rainy_code = WMO_DESCRIPTIONS.get(code, (f"Weather code {code}", code >= 51))
                is_rainy = rainy_code or precip >= 0.5
                return {
                    "city": city,
                    "source": "open-meteo-live",
                    "is_live": True,
                    "temperature_c": current.get("temperature_2m"),
                    "precipitation_mm": precip,
                    "wind_kmh": current.get("wind_speed_10m"),
                    "condition": desc,
                    "rainy_advisory": is_rainy,
                    "note": "Live reading from Open-Meteo (free public API).",
                }
        except Exception:
            pass

    return {
        "city": city,
        "source": "offline-sample-fallback",
        "is_live": False,
        "temperature_c": None,
        "precipitation_mm": None,
        "wind_kmh": None,
        "condition": "Unavailable offline — check local forecast",
        "rainy_advisory": False,
        "note": "Could not reach Open-Meteo. No fake temperature is invented; toggle Rainy-Day mode manually if needed.",
    }
