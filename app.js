"use strict";

const STORAGE_KEY = "samkjoring_data_v1";
const DEFAULT_DATA = {
  settings: {
    pricePerTrip: 35
  },
  trips: [],
  settlements: []
};

const directionLabels = {
  to_work: "Til jobb",
  from_work: "Fra jobb"
};

let data = loadData();
let statusTimer = null;

const elements = {};

document.addEventListener("DOMContentLoaded", () => {
  bindElements();
  bindEvents();
  registerServiceWorker();
  render();
});

function bindElements() {
  elements.summaryCount = document.querySelector("#summary-count");
  elements.summaryAmount = document.querySelector("#summary-amount");
  elements.addToWork = document.querySelector("#add-to-work");
  elements.addFromWork = document.querySelector("#add-from-work");
  elements.undoLast = document.querySelector("#undo-last");
  elements.settleUnsettled = document.querySelector("#settle-unsettled");
  elements.copySettlementText = document.querySelector("#copy-settlement-text");
  elements.toggleSettings = document.querySelector("#toggle-settings");
  elements.statusMessage = document.querySelector("#status-message");
  elements.tripList = document.querySelector("#trip-list");
  elements.settlementList = document.querySelector("#settlement-list");
  elements.settingsPanel = document.querySelector("#settings-panel");
  elements.pricePerTrip = document.querySelector("#price-per-trip");
  elements.saveSettings = document.querySelector("#save-settings");
  elements.exportData = document.querySelector("#export-data");
  elements.importData = document.querySelector("#import-data");
  elements.resetData = document.querySelector("#reset-data");
  elements.exportOutput = document.querySelector("#export-output");
  elements.manualCopySection = document.querySelector("#manual-copy-section");
  elements.manualCopyText = document.querySelector("#manual-copy-text");
}

function bindEvents() {
  elements.addToWork.addEventListener("click", () => addTrip("to_work"));
  elements.addFromWork.addEventListener("click", () => addTrip("from_work"));
  elements.undoLast.addEventListener("click", undoLastTrip);
  elements.settleUnsettled.addEventListener("click", settleUnsettledTrips);
  elements.copySettlementText.addEventListener("click", copySettlementText);
  elements.toggleSettings.addEventListener("click", toggleSettings);
  elements.saveSettings.addEventListener("click", saveSettings);
  elements.exportData.addEventListener("click", exportData);
  elements.importData.addEventListener("change", handleImportFile);
  elements.resetData.addEventListener("click", resetData);
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return cloneDefaultData();
    }

    return normalizeData(JSON.parse(raw));
  } catch (error) {
    console.warn("Kunne ikke lese lagret data.", error);
    return cloneDefaultData();
  }
}

function saveData(nextData) {
  const normalized = normalizeData(nextData);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  data = normalized;
}

function getUnsettledTrips() {
  return data.trips
    .filter((trip) => !trip.settled)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function calculateUnsettledSummary() {
  const trips = getUnsettledTrips();
  return {
    count: trips.length,
    totalAmount: trips.reduce((sum, trip) => sum + trip.amount, 0)
  };
}

function addTrip(direction) {
  const directionLabel = directionLabels[direction];
  if (!directionLabel) {
    showStatus("Ukjent retning.");
    return;
  }

  const trip = {
    id: createId("trip"),
    createdAt: createLocalIsoTimestamp(),
    date: createLocalDate(),
    direction,
    directionLabel,
    amount: data.settings.pricePerTrip,
    settled: false,
    settlementId: null
  };

  saveData({
    ...data,
    trips: [...data.trips, trip]
  });

  render();
  showStatus(`Registrert: ${directionLabel}, ${formatCurrency(trip.amount)}`);
}

function deleteTrip(id) {
  const trip = data.trips.find((item) => item.id === id);
  if (!trip) {
    showStatus("Fant ikke turen.");
    return;
  }

  if (!confirm(`Slette ${trip.directionLabel.toLowerCase()} ${formatDateTime(trip.createdAt)}?`)) {
    return;
  }

  saveData({
    ...data,
    trips: data.trips.filter((item) => item.id !== id)
  });

  render();
  showStatus("Turen er slettet.");
}

function undoLastTrip() {
  const lastTrip = getUnsettledTrips()[0];
  if (!lastTrip) {
    showStatus("Ingen tur å angre.");
    return;
  }

  saveData({
    ...data,
    trips: data.trips.filter((trip) => trip.id !== lastTrip.id)
  });

  render();
  showStatus(`Angret: ${lastTrip.directionLabel}, ${formatCurrency(lastTrip.amount)}`);
}

function settleUnsettledTrips() {
  const unsettledTrips = getUnsettledTrips();
  const totalAmount = unsettledTrips.reduce((sum, trip) => sum + trip.amount, 0);

  if (unsettledTrips.length === 0) {
    showStatus("Ingen uoppgjorte turer.");
    return;
  }

  const question = `Markere ${unsettledTrips.length} uoppgjorte turer som oppgjort (${formatCurrency(totalAmount)})?`;
  if (!confirm(question)) {
    return;
  }

  const settlement = {
    id: createId("settlement"),
    createdAt: createLocalIsoTimestamp(),
    date: createLocalDate(),
    tripIds: unsettledTrips.map((trip) => trip.id),
    totalAmount,
    tripCount: unsettledTrips.length
  };

  saveData({
    ...data,
    trips: data.trips.map((trip) => {
      if (!settlement.tripIds.includes(trip.id)) {
        return trip;
      }

      return {
        ...trip,
        settled: true,
        settlementId: settlement.id
      };
    }),
    settlements: [...data.settlements, settlement]
  });

  render();
  showStatus(`Oppgjør lagret: ${settlement.tripCount} turer, ${formatCurrency(settlement.totalAmount)}`);
}

function exportData() {
  const json = JSON.stringify(data, null, 2);
  elements.exportOutput.value = json;
  elements.exportOutput.classList.remove("hidden");
  elements.exportOutput.focus();
  elements.exportOutput.select();
  showStatus("Data er klar for kopiering.");
  return json;
}

function importData(json) {
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    throw new Error("JSON-filen kunne ikke leses.");
  }

  if (!isValidImportedData(parsed)) {
    throw new Error("JSON-filen har ikke gyldig Samkjøring-data.");
  }

  saveData(normalizeData(parsed));
  render();
}

function render() {
  const summary = calculateUnsettledSummary();
  elements.summaryCount.textContent = `${summary.count} ${summary.count === 1 ? "tur" : "turer"}`;
  elements.summaryAmount.textContent = formatCurrency(summary.totalAmount);
  elements.pricePerTrip.value = data.settings.pricePerTrip;
  renderTrips();
  renderSettlements();
}

function renderTrips() {
  const trips = getUnsettledTrips();
  elements.tripList.textContent = "";

  if (trips.length === 0) {
    elements.tripList.append(createEmptyState("Ingen uoppgjorte turer."));
    return;
  }

  trips.slice(0, 20).forEach((trip) => {
    const item = document.createElement("li");
    item.className = "list-item";

    const content = document.createElement("div");
    const title = document.createElement("p");
    title.textContent = `${formatDateTime(trip.createdAt)} - ${trip.directionLabel} - ${formatCurrency(trip.amount)}`;

    const meta = document.createElement("p");
    meta.className = "item-meta";
    meta.textContent = trip.date;

    const deleteButton = document.createElement("button");
    deleteButton.className = "delete-button";
    deleteButton.type = "button";
    deleteButton.textContent = "Slett";
    deleteButton.addEventListener("click", () => deleteTrip(trip.id));

    content.append(title, meta);
    item.append(content, deleteButton);
    elements.tripList.append(item);
  });
}

function renderSettlements() {
  const settlements = [...data.settlements].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  elements.settlementList.textContent = "";

  if (settlements.length === 0) {
    elements.settlementList.append(createEmptyState("Ingen oppgjør ennå."));
    return;
  }

  settlements.slice(0, 10).forEach((settlement) => {
    const item = document.createElement("li");
    item.className = "list-item";

    const content = document.createElement("div");
    const title = document.createElement("p");
    title.textContent = `${formatDateTime(settlement.createdAt)} - ${formatCurrency(settlement.totalAmount)}`;

    const meta = document.createElement("p");
    meta.className = "item-meta";
    meta.textContent = `${settlement.tripCount} ${settlement.tripCount === 1 ? "tur" : "turer"}`;

    content.append(title, meta);
    item.append(content);
    elements.settlementList.append(item);
  });
}

function copySettlementText() {
  const unsettledTrips = getUnsettledTrips();
  if (unsettledTrips.length === 0) {
    showStatus("Ingen uoppgjorte turer å kopiere.");
    return;
  }

  const text = createSettlementText(unsettledTrips);

  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text)
      .then(() => showStatus("Oppgjørstekst kopiert."))
      .catch(() => showManualCopy(text));
    return;
  }

  showManualCopy(text);
}

function createSettlementText(trips) {
  const totalAmount = trips.reduce((sum, trip) => sum + trip.amount, 0);
  const amounts = new Set(trips.map((trip) => trip.amount));
  const tripWord = trips.length === 1 ? "enkelttur" : "enkeltturer";

  if (amounts.size === 1) {
    const [amount] = amounts;
    return `Samkjøring siden forrige oppgjør:\n${trips.length} ${tripWord} à ${formatCurrency(amount)} = ${formatCurrency(totalAmount)}.`;
  }

  return `Samkjøring siden forrige oppgjør:\n${trips.length} ${tripWord} = ${formatCurrency(totalAmount)}.`;
}

function showManualCopy(text) {
  elements.manualCopyText.value = text;
  elements.manualCopySection.classList.remove("hidden");
  elements.manualCopyText.focus();
  elements.manualCopyText.select();
  showStatus("Kopier teksten manuelt fra feltet.");
}

function toggleSettings() {
  const isHidden = elements.settingsPanel.classList.toggle("hidden");
  elements.toggleSettings.setAttribute("aria-expanded", String(!isHidden));
}

function saveSettings() {
  const price = Number.parseInt(elements.pricePerTrip.value, 10);
  if (!Number.isFinite(price) || price < 0) {
    showStatus("Skriv inn en gyldig pris.");
    return;
  }

  saveData({
    ...data,
    settings: {
      ...data.settings,
      pricePerTrip: price
    }
  });

  render();
  showStatus(`Pris lagret: ${formatCurrency(price)}`);
}

function handleImportFile(event) {
  const [file] = event.target.files;
  if (!file) {
    return;
  }

  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const ok = confirm("Import erstatter alle eksisterende data. Fortsette?");
      if (!ok) {
        return;
      }

      importData(String(reader.result || ""));
      showStatus("Data er importert.");
    } catch (error) {
      showStatus(error.message);
    } finally {
      event.target.value = "";
    }
  });
  reader.addEventListener("error", () => {
    showStatus("Kunne ikke lese filen.");
    event.target.value = "";
  });
  reader.readAsText(file);
}

function resetData() {
  const ok = confirm("Nullstille alle turer, oppgjør og innstillinger? Dette kan ikke angres.");
  if (!ok) {
    return;
  }

  saveData(cloneDefaultData());
  elements.exportOutput.classList.add("hidden");
  elements.manualCopySection.classList.add("hidden");
  render();
  showStatus("Alle data er nullstilt.");
}

function normalizeData(input) {
  const settings = input && typeof input.settings === "object" ? input.settings : {};
  const trips = Array.isArray(input && input.trips) ? input.trips : [];
  const settlements = Array.isArray(input && input.settlements) ? input.settlements : [];
  const pricePerTrip = Number(settings.pricePerTrip);

  return {
    settings: {
      pricePerTrip: Number.isFinite(pricePerTrip) && pricePerTrip >= 0 ? Math.round(pricePerTrip) : 35
    },
    trips: trips
      .filter(isValidTrip)
      .map((trip) => ({
        id: String(trip.id),
        createdAt: String(trip.createdAt),
        date: String(trip.date),
        direction: trip.direction,
        directionLabel: trip.directionLabel || directionLabels[trip.direction],
        amount: Number(trip.amount),
        settled: Boolean(trip.settled),
        settlementId: trip.settlementId === null ? null : String(trip.settlementId)
      })),
    settlements: settlements
      .filter(isValidSettlement)
      .map((settlement) => ({
        id: String(settlement.id),
        createdAt: String(settlement.createdAt),
        date: String(settlement.date),
        tripIds: settlement.tripIds.map(String),
        totalAmount: Number(settlement.totalAmount),
        tripCount: Number(settlement.tripCount)
      }))
  };
}

function isValidImportedData(input) {
  if (!input || typeof input !== "object") {
    return false;
  }

  if (!input.settings || typeof input.settings !== "object") {
    return false;
  }

  if (!Array.isArray(input.trips) || !Array.isArray(input.settlements)) {
    return false;
  }

  return input.trips.every(isValidTrip) && input.settlements.every(isValidSettlement);
}

function isValidTrip(trip) {
  return Boolean(
    trip &&
    typeof trip === "object" &&
    trip.id &&
    trip.createdAt &&
    trip.date &&
    directionLabels[trip.direction] &&
    Number.isFinite(Number(trip.amount))
  );
}

function isValidSettlement(settlement) {
  return Boolean(
    settlement &&
    typeof settlement === "object" &&
    settlement.id &&
    settlement.createdAt &&
    settlement.date &&
    Array.isArray(settlement.tripIds) &&
    Number.isFinite(Number(settlement.totalAmount)) &&
    Number.isFinite(Number(settlement.tripCount))
  );
}

function createEmptyState(text) {
  const item = document.createElement("li");
  item.className = "empty-state";
  item.textContent = text;
  return item;
}

function createId(prefix) {
  if (crypto && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID()}`;
  }

  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function createLocalDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function createLocalIsoTimestamp() {
  const date = new Date();
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absOffset = Math.abs(offsetMinutes);
  const offsetHours = String(Math.floor(absOffset / 60)).padStart(2, "0");
  const offsetMins = String(absOffset % 60).padStart(2, "0");
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 19);

  return `${local}${sign}${offsetHours}:${offsetMins}`;
}

function formatCurrency(amount) {
  return `${Math.round(Number(amount) || 0)} kr`;
}

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return new Intl.DateTimeFormat("nb-NO", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function showStatus(message) {
  window.clearTimeout(statusTimer);
  elements.statusMessage.textContent = message;
  statusTimer = window.setTimeout(() => {
    elements.statusMessage.textContent = "";
  }, 3500);
}

function cloneDefaultData() {
  return {
    settings: { ...DEFAULT_DATA.settings },
    trips: [],
    settlements: []
  };
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    return;
  }

  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js", { scope: "./" })
      .catch((error) => console.warn("Service worker kunne ikke registreres.", error));
  });
}

window.samkjoring = {
  loadData,
  saveData,
  getUnsettledTrips,
  calculateUnsettledSummary,
  addTrip,
  deleteTrip,
  undoLastTrip,
  settleUnsettledTrips,
  exportData,
  importData
};
