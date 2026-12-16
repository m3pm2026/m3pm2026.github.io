(() => {
  const container = document.getElementById("homeCampusView");
  if (!container || !window.L) return;

  const venues = window.M3PM_CAMPUS_VENUE_PINS;
  const map = L.map(container, {
    zoomSnap: 0.001,
    zoomDelta: 1,
    scrollWheelZoom: false
  }).setView([22.31609, 87.31085], 18 + Math.log2(0.985));

  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxNativeZoom: 19,
    maxZoom: 22,
    attribution: 'Imagery &copy; <a href="https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9">Esri and contributors</a>'
  }).addTo(map);

  const buttons = document.querySelectorAll("[data-campus-venue]");
  for (const button of buttons) {
    const { coordinates } = venues[button.dataset.campusVenue];
    const name = button.textContent.trim();
    const marker = L.marker(coordinates, {
      title: name,
      alt: name,
      autoPanOnFocus: false
    }).addTo(map);
    marker.bindPopup(name, { autoPan: false, keepInView: false });
    button.addEventListener("click", () => marker.openPopup());
    marker.on("popupopen", () => button.setAttribute("aria-pressed", "true"));
    marker.on("popupclose", () => button.setAttribute("aria-pressed", "false"));
  }

  new ResizeObserver(() => {
    if (container.clientWidth) map.invalidateSize({ pan: false, debounceMoveend: true });
  }).observe(container);
})();
