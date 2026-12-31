import { useEffect, useMemo, useState } from "react";
import { checkBackendHealth, downloadPdf, getWeather, shareResource, type BackendHealth, type WeatherSnapshot } from "./services/integrations";
import AuthFarmsPanel from "./components/AuthFarmsPanel";

type IconName =
  | "grid"
  | "leaf"
  | "chart"
  | "settings"
  | "cloud"
  | "check"
  | "plus"
  | "droplet"
  | "sun"
  | "wind"
  | "more"
  | "arrow"
  | "wifi"
  | "close";

const iconPaths: Record<IconName, React.ReactNode> = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></>,
  leaf: <><path d="M20 4c-7 0-13 3-13 10 0 3 2 5 5 5 7 0 8-9 8-15Z" /><path d="M4 21c2-6 6-9 12-12" /></>,
  chart: <><path d="M4 20V10" /><path d="M10 20V4" /><path d="M16 20v-7" /><path d="M22 20H2" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z" /></>,
  cloud: <><path d="M17 18H6a4 4 0 1 1 1-7.9A6 6 0 0 1 18.8 12 3 3 0 0 1 17 18Z" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
  droplet: <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  wind: <><path d="M3 8h11a2 2 0 1 0-2-2" /><path d="M3 12h16a2 2 0 1 1-2 2" /><path d="M3 16h8" /></>,
  more: <><circle cx="5" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="19" cy="12" r="1" fill="currentColor" /></>,
  arrow: <><path d="M5 12h14" /><path d="m14 7 5 5-5 5" /></>,
  wifi: <><path d="M5 12.5a10 10 0 0 1 14 0" /><path d="M8.5 16a5 5 0 0 1 7 0" /><circle cx="12" cy="20" r="1" fill="currentColor" /></>,
  close: <><path d="m6 6 12 12" /><path d="m18 6-12 12" /></>,
};

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{iconPaths[name]}</svg>;
}

const plots = [
  { name: "North Field", crop: "Maize", category: "Plantation", stage: "Vegetative", area: "2.4 acres", moisture: 64, health: "Healthy", tone: "lime" },
  { name: "River Plot", crop: "Beans", category: "Plantation", stage: "Flowering", area: "1.2 acres", moisture: 41, health: "Needs water", tone: "amber" },
  { name: "Home Garden", crop: "Tomatoes", category: "Plantation", stage: "Fruiting", area: "0.6 acres", moisture: 72, health: "Healthy", tone: "red" },
];

const initialTasks = [
  { id: 1, text: "Inspect beans for aphids", meta: "River Plot · Due today", done: false },
  { id: 2, text: "Review maize planting notes", meta: "North Field · Due today", done: false },
  { id: 3, text: "Irrigate tomato beds", meta: "Home Garden · 4:30 PM", done: true },
];


type ModalType = "operation" | "field" | "device" | null;

type Activity = { id: number; type: string; detail: string; field: string; date: string; category?: string; recordedAt?: string };

const seedActivities: Activity[] = [
  { id: 1, type: "Crop activity", detail: "Applied organic fertilizer", field: "North Field", date: "24 Jun" },
  { id: 2, type: "Scouting", detail: "Aphid inspection completed", field: "River Plot", date: "23 Jun" },
  { id: 3, type: "Irrigation", detail: "Tomato beds irrigated", field: "Home Garden", date: "22 Jun" },
];

function loadSaved<T>(key: string, fallback: T): { value: T; error?: string } {
  try {
    const saved = window.localStorage.getItem(key);
    if (!saved) return { value: fallback };
    const parsed: unknown = JSON.parse(saved);
    if (Array.isArray(fallback) && Array.isArray(parsed)) return { value: parsed as T };
    if (Array.isArray(fallback)) throw new Error("Saved data is not a list.");
    return { value: fallback };
  } catch (error) {
    console.error(`Could not load saved farm data (${key}).`, error);
    return { value: fallback, error: `Saved farm data (${key}) could not be read. Existing data was not overwritten.` };
  }
}

export default function App() {
  const [active, setActive] = useState("Overview");
  const [tasks, setTasks] = useState(initialTasks);
  const [modal, setModal] = useState<ModalType>(null);
  const [toast, setToast] = useState("");
  const [selectedField, setSelectedField] = useState(0);
  const [mapLayer, setMapLayer] = useState<"satellite" | "terrain">("satellite");
  const [showBoundaries, setShowBoundaries] = useState(true);
  const [showSensors, setShowSensors] = useState(true);
  const [boardEditing, setBoardEditing] = useState(false);
  const [boardZoom, setBoardZoom] = useState(1);
  const [boardOffset, setBoardOffset] = useState({ x: 20, y: 18 });
  const [scanning, setScanning] = useState(false);
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [weatherError, setWeatherError] = useState("");
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherRefresh, setWeatherRefresh] = useState(0);
  const [backendHealth, setBackendHealth] = useState<BackendHealth | null>(null);
  const [backendHealthError, setBackendHealthError] = useState("");
  const [checkingBackend, setCheckingBackend] = useState(false);
  const [settingsSection, setSettingsSection] = useState<"Alerts" | "Privacy" | "Theme" | "Help">("Alerts");
  const [alertPreferences, setAlertPreferences] = useState({ weather: true, issues: true, connectivity: true });
  const [darkTheme, setDarkTheme] = useState(false);
  const [nearby, setNearby] = useState<Array<{ id: number; name: string; signal: string; role: string }>>([]);
  const [savedFields] = useState(() => loadSaved("farm.fields", plots));
  const [savedActivities] = useState(() => loadSaved("farm.operations", seedActivities));
  const storageLoadError = savedFields.error || savedActivities.error || "";
  const [savedDataError, setSavedDataError] = useState(storageLoadError);
  const [fields, setFields] = useState(savedFields.value);
  const [devices, setDevices] = useState([
    { id: 1, name: "North Field Soil Probe", code: "SP-1042", status: "Not verified", battery: "82%", role: "Soil moisture & pH" },
    { id: 2, name: "River Plot Moisture Sensor", code: "MS-2081", status: "Not verified", battery: "64%", role: "Irrigation decisions" },
    { id: 3, name: "Farm Gateway", code: "GW-0110", status: "Not verified", battery: "Mains", role: "Sensor-to-cloud communication" },
  ]);
  const [activities, setActivities] = useState<Activity[]>(savedActivities.value);
  const [reportNotes, setReportNotes] = useState("Review these record-based signals with your agronomist before acting. The application does not train a model or make autonomous farm decisions.");
  const completed = useMemo(() => tasks.filter((task) => task.done).length, [tasks]);
  const reportSnapshot = useMemo(() => {
    const averageMoisture = fields.length ? Math.round(fields.reduce((sum, field) => sum + field.moisture, 0) / fields.length) : 0;
    const connectedDevices = devices.filter((device) => device.status === "Connected").length;
    const operationCounts = activities.reduce<Record<string, number>>((counts, activity) => {
      counts[activity.type] = (counts[activity.type] || 0) + 1;
      return counts;
    }, {});
    const topOperation = Object.entries(operationCounts).sort((a, b) => b[1] - a[1])[0];
    const now = Date.now();
    const recentEntries = activities.filter((activity) => activity.recordedAt && now - Date.parse(activity.recordedAt) <= 7 * 24 * 60 * 60 * 1000).length;
    const previousEntries = activities.filter((activity) => activity.recordedAt && now - Date.parse(activity.recordedAt) > 7 * 24 * 60 * 60 * 1000 && now - Date.parse(activity.recordedAt) <= 14 * 24 * 60 * 60 * 1000).length;
    return {
      averageMoisture,
      connectedDevices,
      activityCount: activities.length,
      healthyFields: fields.filter((field) => field.health === "Healthy").length,
      topOperation: topOperation?.[0] || "No operation recorded",
      topOperationCount: topOperation?.[1] || 0,
      issueCount: activities.filter((activity) => activity.type === "Issue").length,
      planCount: activities.filter((activity) => activity.type === "Plan").length,
      recentEntries,
      previousEntries,
      datedEntryCount: activities.filter((activity) => activity.recordedAt).length,
      rainChance: weather?.rainChance ?? null,
      generatedAt: new Date().toLocaleString("en-UG", { dateStyle: "medium", timeStyle: "short" }),
    };
  }, [activities, devices, fields, weather]);
  const weeklyActivity = useMemo(() => Array.from({ length: 7 }, (_, index) => {
    const day = new Date();
    day.setDate(day.getDate() - (6 - index));
    const count = activities.filter((activity) => activity.recordedAt && new Date(activity.recordedAt).toDateString() === day.toDateString()).length;
    return { label: day.toLocaleDateString("en-GB", { weekday: "short" }), count };
  }), [activities]);
  const notify = (message: string) => { setToast(message); window.setTimeout(() => setToast(""), 2600); };
  const go = (page: string) => { setActive(page); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const testBackend = async () => {
    setCheckingBackend(true);
    setBackendHealthError("");
    try {
      setBackendHealth(await checkBackendHealth());
    } catch (error) {
      setBackendHealth(null);
      setBackendHealthError(error instanceof Error ? error.message : "Backend health check failed.");
    } finally {
      setCheckingBackend(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const refresh = () => {
      setWeatherLoading(true);
      getWeather(0.7025, 32.8886, controller.signal)
        .then((snapshot) => {
          if (!active) return;
          setWeather(snapshot);
          setWeatherError("");
        })
        .catch((error: unknown) => {
          if (!active || controller.signal.aborted) return;
          setWeatherError(error instanceof Error ? error.message : "Weather data could not be loaded.");
        })
        .finally(() => {
          if (active) setWeatherLoading(false);
        });
    };

    refresh();
    const interval = window.setInterval(refresh, 15 * 60 * 1000);
    return () => {
      active = false;
      controller.abort();
      window.clearInterval(interval);
    };
  }, [weatherRefresh]);

  useEffect(() => {
    if (storageLoadError) return;
    try {
      window.localStorage.setItem("farm.fields", JSON.stringify(fields));
      window.localStorage.setItem("farm.operations", JSON.stringify(activities));
      setSavedDataError("");
    } catch (error) {
      console.error("Could not save farm fields and operations.", error);
      setSavedDataError("Your latest farm changes could not be saved in this browser.");
    }
  }, [activities, fields]);

  const nav = [["Overview", "grid"], ["My fields", "leaf"], ["Reports", "chart"]] as [string, IconName][];

  const submitModal = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (modal === "field") {
      const selectedCategory = String(data.get("category"));
      const category = selectedCategory === "Other" ? String(data.get("customCategory") || "Other") : selectedCategory;
      setFields([...fields, { name: String(data.get("name")), crop: String(data.get("crop")), category, stage: "Planning", area: String(data.get("area")), moisture: 0, health: "Setup needed", tone: "lime" }]);
    }
    if (modal === "device") setDevices([...devices, { id: Date.now(), name: String(data.get("name")), code: String(data.get("code")), status: "Not connected", battery: "—", role: String(data.get("role")) }]);
    if (modal === "operation") {
      const fieldName = String(data.get("field"));
      const fieldCategory = fields.find((field) => field.name === fieldName)?.category || "Other";
      const type = String(data.get("type"));
      const title = String(data.get("title")).trim();
      const detail = String(data.get("detail")).trim();
      const recordedAt = new Date().toISOString();
      setActivities([{ id: Date.now(), type, category: fieldCategory, field: fieldName, detail: `${title}${detail ? ` — ${detail}` : ""}`, date: new Date(recordedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" }), recordedAt }, ...activities]);
    }
    notify(modal === "operation" ? "Farm record saved and added to your analysis." : "Farm record saved successfully");
    setModal(null);
  };

  const PageTitle = ({ eyebrow, title, text, action, onAction }: { eyebrow: string; title: string; text: string; action?: string; onAction?: () => void }) => <div className="page-title"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{text}</p></div>{action && <button className="primary" onClick={onAction}>{action}</button>}</div>;
  const tomorrowForecast = weather?.forecast[1] ?? null;

  const Overview = () => <>
    <div className="welcome-row"><div><p className="eyebrow">FARM OPERATIONS</p><h1>Good morning, James.</h1><p>Track work, surface risks, and plan your next farm actions.</p></div><div className="season"><span>Season 2025A</span><strong>Day 46 of 120</strong><div><i /></div></div></div>
    <button className="alert-strip full-button" onClick={() => go("Advisory")}><span className="alert-icon"><Icon name="cloud" /></span><div><strong>{tomorrowForecast ? `Tomorrow: ${tomorrowForecast.rainChance}% rain chance` : weatherError ? "Weather forecast unavailable" : "Loading local forecast…"}</strong><p>{tomorrowForecast ? `${tomorrowForecast.precipitation} mm precipitation forecast for Kayunga.` : "Review the live forecast before scheduling weather-sensitive work."}</p></div><span className="review-link">Review advisory <Icon name="arrow" size={17} /></span></button>
    <section className="card overview-notifications"><div className="card-head"><div><p className="eyebrow">FARM ACTIVITY</p><h2>Notifications</h2></div><span className="task-count">{tasks.filter((task) => !task.done).length} actions pending</span></div><div className="notification-list">
      {alertPreferences.weather && <button onClick={() => go("Advisory")}><i className="notice warning-notice"/><span><strong>{tomorrowForecast ? `Weather: ${tomorrowForecast.rainChance}% rain chance tomorrow` : "Weather advisory"}</strong><small>Check conditions before scheduling sensitive work.</small></span></button>}
      {alertPreferences.issues && <button onClick={() => go("My fields")}><i className="notice warning-notice"/><span><strong>{reportSnapshot.issueCount ? `${reportSnapshot.issueCount} farm issue${reportSnapshot.issueCount === 1 ? "" : "s"} logged` : "No farm issues logged"}</strong><small>Record issues and track how they are resolved.</small></span></button>}
      {alertPreferences.connectivity && <button onClick={() => go("Devices")}><i className="notice"/><span><strong>Monitoring gateway not connected</strong><small>Set up a physical gateway to receive live sensor readings.</small></span></button>}
      {!alertPreferences.weather && !alertPreferences.issues && !alertPreferences.connectivity && <p className="empty-state">All Overview alerts are paused in Settings.</p>}
    </div></section>
    <div className="metric-grid"><div className="metric-card blue"><small>Active fields</small><strong>{fields.length}</strong><span>Across your farm activities</span></div><div className="metric-card"><small>Records captured</small><strong>{activities.length}</strong><span>Operations, issues and plans</span></div><div className="metric-card"><small>Issues to review</small><strong>{reportSnapshot.issueCount}</strong><span>From farmer-entered records</span></div><div className="metric-card"><small>Tasks completed</small><strong>{completed}/{tasks.length}</strong><span>Keep the team moving</span></div></div>
    <div className="overview-grid"><section className="card chart-card"><div className="card-head"><div><p className="eyebrow">FARM PULSE</p><h2>Weekly activity</h2></div><span className="status">{reportSnapshot.activityCount} records</span></div><div className="visual-chart">{weeklyActivity.map(({ label, count }) => <div key={label}><i style={{ height: `${Math.min(100, count * 24 || 4)}%` }} /><span>{label}</span><small>{count}</small></div>)}</div><div className="chart-legend"><span><i className="dot blue-dot"/>Recorded work</span><span>Records per day - last 7 days</span></div></section><section className="card"><div className="card-head"><div><p className="eyebrow">TODAY</p><h2>Action list</h2></div><span className="task-count">{completed}/{tasks.length} done</span></div><div className="task-list">{tasks.map(task=><label className={`task ${task.done?"done":""}`} key={task.id}><input type="checkbox" checked={task.done} onChange={()=>setTasks(tasks.map(t=>t.id===task.id?{...t,done:!t.done}:t))}/><span className="fake-check"><Icon name="check" size={15}/></span><span><strong>{task.text}</strong><small>{task.meta}</small></span></label>)}</div></section></div>
    <div className="card iot-overview"><div className="iot-mark"><Icon name="wifi" size={24}/></div><div className="iot-copy"><p className="eyebrow">IOT CONNECTIVITY</p><h2>Farm monitoring</h2><p>{reportSnapshot.connectedDevices} of {devices.length} device records are verified connected. Live monitoring requires a physical gateway and configured sensors.</p></div><div className="iot-status"><span className="status warning">Setup required</span><button className="secondary" onClick={() => go("Devices")}>Configure devices</button></div></div>
    <div className="dashboard-grid lower"><section className="card fields-card"><div className="card-head"><div><p className="eyebrow">FIELD STATUS</p><h2>Farm operation overview</h2></div><button className="text-button" onClick={()=>go("My fields")}>Manage fields <Icon name="arrow" size={17}/></button></div><div className="plot-list">{fields.slice(0,3).map(plot=><button className="plot-row" key={plot.name} onClick={()=>go("My fields")}><span className="plot-main"><strong>{plot.name}</strong><small>{plot.category} · {plot.crop}</small></span><span className="plot-area"><small>Area</small><strong>{plot.area}</strong></span><span className="moisture"><small>Moisture</small><span><i style={{width:`${plot.moisture}%`}}/></span><strong>{plot.moisture}%</strong></span><span className={`status ${plot.health==="Healthy"?"good":"warning"}`}>{plot.health}</span></button>)}</div></section><section className="card weather-card"><div className="card-head"><div><p className="eyebrow">KAYUNGA · LIVE API</p><h2>Field conditions</h2></div><span className="api-live">{weather ? "Live" : weatherLoading ? "Loading" : "Unavailable"}</span></div><div className="temp-row"><strong>{weather ? `${weather.temperature}°` : "—"}</strong><div><span>{weather?.condition ?? (weatherLoading ? "Loading conditions…" : "Weather unavailable")}</span><small>{weather ? `${weather.rainChance}% chance of rain · ${weather.source}` : weatherError || "No live weather data"}</small></div></div><div className="weather-stats"><div><Icon name="droplet"/><span><small>Humidity</small><strong>{weather ? `${weather.humidity}%` : "—"}</strong></span></div><div><Icon name="wind"/><span><small>Wind</small><strong>{weather ? `${weather.windSpeed} km/h` : "—"}</strong></span></div></div><button className="weather-action" onClick={()=>setWeatherRefresh((value)=>value+1)} disabled={weatherLoading}>{weatherLoading ? "Refreshing…" : "Refresh live weather"}</button><button className="weather-action" onClick={()=>go("Advisory")}>Open detailed forecast</button></section></div>
  </>;

  const Fields = () => {
    const field = fields[selectedField] || fields[0];
    const updateSelectedField = () => {
      const crop = window.prompt("Primary crop", field.crop);
      const area = window.prompt("Field area", field.area);
      if (!crop || !area) return;
      setFields(fields.map((item, index) => index === selectedField ? { ...item, crop, area } : item));
      notify("Field design details updated");
    };
    return <>
      <PageTitle eyebrow="FARM OPERATIONS" title="My fields" text="Manage farm enterprises and capture day-to-day activities, issues, and plans." action="Record operation" onAction={() => setModal("operation")} />
      <div className="field-selector">{fields.map((item, index) => <button className={selectedField === index ? "active" : ""} key={item.name} onClick={() => setSelectedField(index)}><strong>{item.name}</strong><span>{item.category} · {item.crop}</span></button>)}</div>
      <section className="card operations-capture"><div><p className="eyebrow">LEARNING FROM YOUR FARM RECORDS</p><h2>Capture work, problems, and plans</h2><p className="body-copy">Entries are saved in this browser and used to build field timelines, compare operation patterns, and surface transparent follow-up cues.</p></div><div className="operation-actions"><button className="primary" onClick={() => setModal("operation")}>Add farm record</button><button className="secondary" onClick={() => setModal("field")}>Add farm enterprise</button></div></section>
      <div className="map-integration">
        <iframe title="Green Valley Farm map" src={`https://maps.google.com/maps?q=Kayunga%20Uganda&t=${mapLayer === "satellite" ? "k" : "p"}&z=15&output=embed`} loading="lazy" />
        <div className="map-api-label"><strong>Google Maps embed</strong><span>{mapLayer === "satellite" ? "Satellite imagery" : "Terrain map"} · Kayunga, Uganda · API services not configured</span><a href="https://maps.google.com/?q=Kayunga+Uganda" target="_blank" rel="noreferrer">Open in Google Maps</a></div>
      </div>
      <div className={`satellite-stage ${mapLayer} ${boardEditing ? "editing" : ""}`}>
        <div className="sat-grid" /><div className="sat-road road-one" /><div className="sat-road road-two" /><div className="water-line" />
        <div className={`selected-boundary ${showBoundaries ? "" : "boundary-hidden"}`} style={{ left: `${boardOffset.x}%`, top: `${boardOffset.y}%`, scale: String(boardZoom) }}>
          {showBoundaries && <><span className="corner c1" /><span className="corner c2" /><span className="corner c3" /><span className="corner c4" /></>}
          <div className="field-crops">{Array.from({ length: 12 }).map((_, index) => <i key={index} />)}</div>
          <div className="field-pin"><strong>{field.name}</strong><span>{field.crop} · {field.area}</span></div>
          {showSensors && <><button className="sensor-point sensor-a" onClick={() => notify(`North sensor: ${field.moisture}% moisture`)}>S1</button><button className="sensor-point sensor-b" onClick={() => notify("Weather station: reporting normally")}>W</button></>}
        </div>
        <div className="map-tools">
          <button className={mapLayer === "satellite" ? "active" : ""} onClick={() => setMapLayer(mapLayer === "satellite" ? "terrain" : "satellite")}>{mapLayer === "satellite" ? "Satellite" : "Terrain"}</button>
          <button className={showBoundaries ? "active" : ""} onClick={() => setShowBoundaries(!showBoundaries)}>Boundaries</button>
          <button className={showSensors ? "active" : ""} onClick={() => setShowSensors(!showSensors)}>Sensors</button>
        </div>
        <div className="board-editor">
          <div><strong>Design board</strong><span>{boardEditing ? "Editing enabled" : "View mode"}</span></div>
          <button className={boardEditing ? "active" : ""} onClick={() => setBoardEditing(!boardEditing)}>{boardEditing ? "Finish editing" : "Edit layout"}</button>
          {boardEditing && <div className="editor-controls">
            <button aria-label="Move field left" onClick={() => setBoardOffset({ ...boardOffset, x: Math.max(2, boardOffset.x - 2) })}>←</button>
            <button aria-label="Move field up" onClick={() => setBoardOffset({ ...boardOffset, y: Math.max(2, boardOffset.y - 2) })}>↑</button>
            <button aria-label="Move field down" onClick={() => setBoardOffset({ ...boardOffset, y: Math.min(40, boardOffset.y + 2) })}>↓</button>
            <button aria-label="Move field right" onClick={() => setBoardOffset({ ...boardOffset, x: Math.min(45, boardOffset.x + 2) })}>→</button>
            <button onClick={() => setBoardZoom(Math.max(.75, boardZoom - .1))}>−</button>
            <button onClick={() => setBoardZoom(Math.min(1.3, boardZoom + .1))}>+</button>
            <button className="details-button" onClick={updateSelectedField}>Edit details</button>
          </div>}
        </div>
        <div className="map-scale">50 m</div>
      </div>
      <div className="field-detail-head"><div><p className="eyebrow">{field.category} · SELECTED ENTERPRISE</p><h2>{field.name}</h2><p>{field.crop} · {field.stage} · {field.area}</p></div><span className={`status ${field.health === "Healthy" ? "good" : "warning"}`}>{field.health}</span></div>
      <div className="field-stat-grid"><div><small>Soil moisture</small><strong>{field.moisture}%</strong><span>Saved sensor value</span></div><div><small>Current operation</small><strong>{field.stage}</strong><span>Day 46 of season</span></div><div><small>Next action</small><strong>{field.health === "Healthy" ? "Routine scouting" : "Irrigation"}</strong><span>Scheduled tomorrow</span></div><div><small>Connected role</small><strong>Crop production</strong><span>Yield and activity tracking</span></div></div>
      <section className="card field-timeline"><div className="card-head"><div><p className="eyebrow">{field.name.toUpperCase()}</p><h2>Operational timeline</h2></div><button className="text-button" onClick={() => setModal("operation")}>Add record</button></div>{activities.filter((activity) => activity.field === field.name).map((activity) => <div className="timeline-row" key={activity.id}><i /><div><strong>{activity.detail}</strong><span>{activity.type}</span></div><small>{activity.date}</small><button type="button" className="text-button danger" aria-label={`Delete ${activity.type} record`} onClick={() => setActivities(activities.filter((item) => item.id !== activity.id))}>Delete</button></div>)}{!activities.some((activity) => activity.field === field.name) && <p className="empty-state">No activity recorded for this field yet.</p>}</section>
    </>;
  };

  const Reports = () => {
    const enterpriseActivity = fields.map((field) => ({
      field,
      count: activities.filter((activity) => activity.field === field.name).length,
      issues: activities.filter((activity) => activity.field === field.name && activity.type === "Issue").length,
    }));
    const hasTrendBaseline = reportSnapshot.recentEntries >= 2 && reportSnapshot.previousEntries >= 2;
    const activityTrend = hasTrendBaseline
      ? reportSnapshot.recentEntries > reportSnapshot.previousEntries
        ? "Recorded activity is higher in the latest 7-day window."
        : reportSnapshot.recentEntries < reportSnapshot.previousEntries
          ? "Recorded activity is lower in the latest 7-day window."
          : "Recorded activity is level across the two 7-day windows."
      : "Not enough dated records across both 7-day windows to compare activity.";
    const guidance = reportSnapshot.issueCount > 0
      ? 'Review unresolved issues and record the action taken before adding more work to this enterprise.'
      : weather && weather.rainChance >= 60
        ? 'A high rain probability is forecast. Review the local forecast and your planned weather-sensitive work.'
        : fields.some((field) => field.health !== 'Healthy')
          ? 'At least one field needs a check. Record a scouting observation and confirm the latest sensor readings.'
          : reportSnapshot.planCount === 0
            ? 'No farm plans are recorded yet. Add planned work to compare planned activity with completed work.'
            : 'No elevated rule-based signal is present. Continue recording work, issues, and plans for useful comparisons.';
    const exportReport = () => downloadPdf(
      'farm-operations-outlook.pdf',
      'Farm operations outlook',
      [
        ['Record coverage', `${reportSnapshot.activityCount} operation, issue, or plan records across ${fields.length} farm enterprises.`],
        ['Most recorded activity', `${reportSnapshot.topOperation}: ${reportSnapshot.topOperationCount} records.`],
        ['Issues and plans', `${reportSnapshot.issueCount} issues and ${reportSnapshot.planCount} plans recorded.`],
        ['Field observations', `${reportSnapshot.healthyFields} of ${fields.length} fields marked healthy; average saved soil moisture ${reportSnapshot.averageMoisture}%.`],
        ['External context', weather ? `Rain probability ${weather.rainChance}%; temperature ${weather.temperature} degrees Celsius.` : 'Weather data unavailable; no forecast inference included.'],
        ['Rule-based watch-out', guidance],
        ['Interpretation', 'These are transparent record-based cues, not a trained AI model or agronomic advice. Verify observations with a qualified advisor.'],
      ],
    );
    return <>
      <PageTitle eyebrow="FARM ANALYTICS" title="Operations intelligence" text="Explore farm activity patterns, issue follow-up, and planning coverage from the records you provide." action="Record farm data" onAction={() => setModal('operation')} />
      <div className="analytics-disclaimer" role="note"><strong>Decision support, not an automated decision.</strong><span>Insights are currently transparent rules based on your saved records and weather. No trained AI model is connected; verify recommendations locally.</span></div>
      <div className="source-grid">
        <div><span className="source-status" /><strong>Farm records</strong><b>{reportSnapshot.activityCount}</b><small>Operations, issues and plans</small></div>
        <div><span className="source-status" /><strong>Issues to review</strong><b>{reportSnapshot.issueCount}</b><small>Farmer-reported concerns</small></div>
        <div><span className="source-status" /><strong>Plans captured</strong><b>{reportSnapshot.planCount}</b><small>Planned farm activities</small></div>
        <div><span className="source-status" /><strong>Sensor readiness</strong><b>{reportSnapshot.connectedDevices}/{devices.length}</b><small>Verified device records</small></div>
      </div>
      <div className="report-workspace">
        <section className="report-document">
          <header><div><p>FIELD OPERATIONS - {reportSnapshot.generatedAt}</p><h2>Farm operations outlook</h2><span>Records summarized: {reportSnapshot.activityCount}</span></div><div className="report-controls"><button type="button" onClick={exportReport}>Download</button><button type="button" onClick={() => shareResource('Farm operations outlook', guidance).then(() => notify('Operations outlook shared or copied'))}>Share</button></div></header>
          <div className="report-summary"><div><small>Enterprises</small><strong>{fields.length}</strong><span>Farm activities tracked</span></div><div><small>Most common record</small><strong>{reportSnapshot.topOperation}</strong><span>{reportSnapshot.topOperationCount} entries</span></div><div><small>Field health</small><strong>{reportSnapshot.healthyFields}/{fields.length}</strong><span>Marked healthy</span></div><div><small>Plans captured</small><strong>{reportSnapshot.planCount}</strong><span>For future comparison</span></div></div>
          <section className="card analytics-breakdown"><div className="card-head"><div><p className="eyebrow">ENTERPRISE COMPARISON</p><h3>Activity and issues by field</h3></div><span className="status">{activities.length} records</span></div>{enterpriseActivity.map(({ field, count, issues }) => <div className="enterprise-row" key={field.name}><span><strong>{field.name}</strong><small>{field.category} · {field.crop}</small></span><b>{count} {count === 1 ? "record" : "records"}</b><span className={issues ? "status warning" : "status good"}>{issues ? `${issues} issue${issues === 1 ? "" : "s"}` : "No issues logged"}</span></div>)}</section>
          <section className="card trend-summary"><div><p className="eyebrow">ACTIVITY TREND</p><h3>Recent record volume</h3><p>{activityTrend}</p></div><div className="trend-counts"><span><small>Last 7 days</small><strong>{reportSnapshot.recentEntries}</strong></span><span><small>Previous 7 days</small><strong>{reportSnapshot.previousEntries}</strong></span></div><small>{reportSnapshot.datedEntryCount} records have timestamps. The trend is descriptive, not a production or yield forecast.</small></section>
          <section className="report-section"><p className="eyebrow">PATTERNS IN YOUR RECORDS</p><h3>Operational activity and monitoring</h3><div className="finding-grid"><article><strong>Activity pattern</strong><p>{reportSnapshot.activityCount ? `${reportSnapshot.topOperation} is the most frequently recorded entry (${reportSnapshot.topOperationCount} records). Use the timeline to check where and when this work is happening.` : 'No operation records yet. Add work entries to begin building an activity history.'}</p><span>Source: Farmer-entered operation log</span></article><article><strong>Issue follow-up</strong><p>{reportSnapshot.issueCount ? `${reportSnapshot.issueCount} issue${reportSnapshot.issueCount === 1 ? ' is' : 's are'} logged. Review each issue and record a resolution or follow-up plan.` : 'No issues have been logged. Record problems as they arise so they can be followed through.'}</p><span>Source: Farmer-entered issue log</span></article><article><strong>Plan coverage</strong><p>{reportSnapshot.planCount ? `${reportSnapshot.planCount} planned action${reportSnapshot.planCount === 1 ? ' is' : 's are'} on record. Compare completed work against these plans as the season progresses.` : 'There are no plans on record yet, so planned-versus-completed comparisons are not available.'}</p><span>Source: Farmer-entered farm plans</span></article><article><strong>External conditions</strong><p>{weather ? `Weather context: ${weather.temperature} degrees Celsius and ${weather.rainChance}% rain probability. Consider it alongside local observations; it does not account for every field microclimate.` : 'Live weather is unavailable. No forecast-based signal is included.'}</p><span>Source: {weather?.source || 'Weather API unavailable'}</span></article></div></section>
          <section className="predictive-outlook"><div><p className="eyebrow">EARLY-WARNING CUE - RULE BASED</p><h3>Potential next action</h3><p>{guidance}</p><small>This is a prompt for farmer review, not a yield prediction or an instruction to apply treatment.</small></div><span className={`status ${reportSnapshot.issueCount || fields.some((field) => field.health !== 'Healthy') ? 'warning' : 'good'}`}>{reportSnapshot.issueCount || fields.some((field) => field.health !== 'Healthy') ? 'Review records' : 'No high signal'}</span></section>
          <div className="report-editor"><div><p className="eyebrow">FARMER CONTEXT</p><h3>Notes for this analysis</h3><span>Add context for future review; notes are saved in this browser session.</span></div><textarea value={reportNotes} onChange={(event) => setReportNotes(event.target.value)} rows={4} /><div className="report-editor-actions"><span>Refreshes when farm records change.</span><button type="button" onClick={() => notify('Analysis notes saved')}>Save notes</button></div></div>
          <footer><span>Sources: farm operation logs, field status, connected-device records, and weather when available.</span></footer>
        </section>
      </div>
    </>;
  };

  const Advisory = () => <><PageTitle eyebrow="WEATHER ADVISORY" title={tomorrowForecast && tomorrowForecast.rainChance >= 50 ? "Rain expected tomorrow" : "Tomorrow’s field forecast"} text="A local seven-day forecast from Open-Meteo. Verify conditions before scheduling field work."/><div className="advisory-hero"><div><span>{tomorrowForecast ? tomorrowForecast.date : "Tomorrow forecast unavailable"}</span><strong>{tomorrowForecast ? `${tomorrowForecast.rainChance}% chance of rain` : "Forecast unavailable"}</strong><p>{tomorrowForecast ? `${tomorrowForecast.precipitation} mm forecast · Kayunga District` : weatherError || "Live forecast is not available yet."}</p></div><Icon name="cloud" size={64}/></div><div className="two-col"><section className="card"><p className="eyebrow">RECOMMENDED ACTION</p><h2>Review weather-sensitive work</h2><p className="body-copy">Use the live local forecast to decide whether planned field work should be adjusted. This app does not make or execute agronomic decisions.</p><div className="advice-steps">{tomorrowForecast ? <span><b>{tomorrowForecast.date}</b>{tomorrowForecast.minimum}–{tomorrowForecast.maximum}°C · {tomorrowForecast.rainChance}% rain chance · {tomorrowForecast.precipitation} mm precipitation.</span> : <span><b>Forecast status</b>Live forecast data is unavailable. Try refreshing before making a decision.</span>}</div><button className="primary" onClick={()=>{setTasks([{id:Date.now(),text:"Review weather-sensitive work",meta:tomorrowForecast ? `Kayunga · ${tomorrowForecast.date}` : "Kayunga · check the forecast first",done:false},...tasks]);notify("Recommended action added to tasks")}}>Add action to farm tasks</button></section><section className="card"><p className="eyebrow">FIELDS AFFECTED</p><h2>Operational impact</h2>{fields.map((field) => <div className="impact-row" key={field.name}><strong>{field.name}</strong><span className="status warning">Review local forecast</span></div>)}</section></div></>;

  const Devices = () => { const scan=()=>notify("Device discovery is unavailable until a real sensor gateway is configured."); return <><PageTitle eyebrow="CONNECTION CENTRE" title="Devices & sensors" text="Discover nearby networks and sensors, assign each a role, and monitor farm-wide communication."/><div className="communication-hero"><div className="pulse-core"><i/><span>LIVE</span></div><div><strong>No live device gateway configured</strong><p>{devices.length} device records · live connectivity has not been verified</p></div><div className="comm-metrics"><span><b>Unavailable</b> Uptime</span><span><b>Unavailable</b> Last reading</span><span><b>Not connected</b> Gateway</span></div></div><div className="device-layout"><section className="card discovery-card"><div className="card-head"><div><p className="eyebrow">DISCOVERY</p><h2>Available connections</h2></div><button className="primary" onClick={scan}>{scanning?"Scanning…":"Scan nearby"}</button></div>{scanning&&<div className="scan-wave"><i/><i/><i/><span>Searching Bluetooth, Wi-Fi and LoRaWAN…</span></div>}{!scanning&&nearby.map(n=><div className="network-row" key={n.id}><span className="signal-bars"><i/><i/><i/></span><div><strong>{n.name}</strong><small>{n.role} · {n.signal} signal</small></div><button className="secondary" onClick={()=>{setDevices([...devices,{id:n.id,name:n.name,code:`AUTO-${n.id}`,status:"Connected",battery:"New",role:n.role}]);setNearby(nearby.filter(x=>x.id!==n.id));notify(`${n.name} connected and assigned`)}}>Connect</button></div>)}</section><section className="card connection-map"><p className="eyebrow">COMMUNICATION MAP</p><h2>How farm data flows</h2><div className="flow-diagram"><div className="flow-node sensors-node"><strong>Sensors</strong><span>Field readings</span></div><i className="flow-line l1"/><div className="flow-node gateway-node"><strong>Gateway</strong><span>Collects & relays</span></div><i className="flow-line l2"/><div className="flow-node cloud-node"><strong>My Farm Cloud</strong><span>Syncs records</span></div></div></section></div><section className="card"><div className="card-head"><div><p className="eyebrow">REGISTERED DEVICE RECORDS</p><h2>Managed connections</h2></div><button className="secondary" onClick={()=>notify("Live connection tests are unavailable until a device gateway is configured.")}>Test all</button></div>{devices.map(d=><div className="device-row" key={d.id}><span className="live-indicator"><i/></span><div><strong>{d.name}</strong><small>{d.code} · Battery {d.battery}</small><em>Role: {d.role}</em></div><span className="data-stream"><i/><i/><i/><b>{d.status === "Connected" ? "Sending data" : "No live connection"}</b></span><span className={`status ${d.status === "Connected" ? "good" : "warning"}`}>{d.status}</span><button className="secondary" onClick={()=>notify(`${d.name}: no live connection has been verified.`)}>Manage</button><button className="text-button danger" onClick={()=>setDevices(devices.filter(x=>x.id!==d.id))}>Disconnect</button></div>)}</section></> };

  const Settings = () => {
    const sections = ['Alerts', 'Privacy', 'Theme', 'Help'] as const;
    const content = {
      Alerts: <section className="card settings-panel"><p className="eyebrow">ALERT PREFERENCES</p><h2>Choose what appears on Overview</h2><p className="body-copy">These preferences control in-app reminders. No messages are sent outside this browser.</p>{([{ key: "weather", label: "Weather advisories" }, { key: "issues", label: "Farm issues and follow-ups" }, { key: "connectivity", label: "Device connectivity" }] as const).map(({ key, label }) => <label className="toggle-row" key={key}><span>{label}</span><input type="checkbox" checked={alertPreferences[key]} onChange={(event) => setAlertPreferences({ ...alertPreferences, [key]: event.target.checked })} /><i /></label>)}</section>,
      Privacy: <section className="card settings-panel"><p className="eyebrow">DATA & PRIVACY</p><h2>Your farm records</h2><p className="body-copy">Farm fields and operational entries are stored in this browser. They are not used to train an external model or sent to an AI provider.</p><div className="privacy-status"><strong>Browser storage</strong><span>Local to this device</span></div><div className="privacy-status"><strong>Analytics sharing</strong><span>Off - no external sharing</span></div></section>,
      Theme: <section className="card settings-panel"><p className="eyebrow">DISPLAY</p><h2>Appearance</h2><p className="body-copy">Choose the visual theme for this workspace.</p><label className="toggle-row"><span>Dark theme</span><input type="checkbox" checked={darkTheme} onChange={(event) => setDarkTheme(event.target.checked)} /><i /></label><p className="body-copy">Theme preference applies immediately and stays active until you leave the page.</p></section>,
      Help: <section className="card settings-panel"><p className="eyebrow">HELP & SERVICE STATUS</p><h2>Using your farm workspace</h2><ol className="help-steps"><li>Add each enterprise under My fields (dairy, poultry, plantation, beekeeping, or another category).</li><li>Log activities, issues, and plans so Reports can compare patterns over time.</li><li>Use Devices & sensors to review gateway setup. Live telemetry is unavailable until a physical gateway is configured.</li></ol><p className="body-copy">Analytics are rule-based prompts, not trained AI output or professional agricultural advice.</p><button className="secondary" type="button" onClick={testBackend} disabled={checkingBackend}>{checkingBackend ? 'Checking services?' : 'Check local services'}</button>{backendHealth && <p role="status" className="body-copy">{backendHealth.status === 'ok' ? 'Gateway, auth, farms, and databases are connected.' : `Auth: ${backendHealth.services.auth}; farms: ${backendHealth.services.farms}; databases: ${backendHealth.services.database}. ${backendHealth.message || ''}`}</p>}{backendHealthError && <p role="alert" className="body-copy">{backendHealthError}</p>}</section>,
    };
    return <><PageTitle eyebrow="WORKSPACE PREFERENCES" title="Settings" text="Manage alerts, privacy, appearance, and help." /><div className="settings-layout"><nav className="settings-tabs" aria-label="Settings sections" role="tablist">{sections.map((section) => <button type="button" role="tab" aria-selected={settingsSection === section} className={settingsSection === section ? 'active' : ''} onClick={() => setSettingsSection(section)} key={section}>{section}</button>)}</nav>{content[settingsSection]}</div><AuthFarmsPanel /></>;
  };

  const pages: Record<string, React.ReactNode> = { Overview:<Overview/>, 'My fields':<Fields/>, Reports:<Reports/>, Advisory:<Advisory/>, Devices:<Devices/>, Settings:<Settings/> };
  const fullNav: [string, IconName][] = [...nav, ['Devices', 'wifi'], ['Settings', 'settings']];

  return <div className={darkTheme ? 'app-shell dark-theme' : 'app-shell'}>
    <aside className="sidebar">
      <button className="brand brand-button" onClick={() => go('Overview')}><span className="brand-mark">MF</span><span>My Farm</span></button>
      <nav className="nav-list" aria-label="Main navigation">{fullNav.map(([label, icon]) => <button className={`nav-item ${active === label ? 'active' : ''}`} onClick={() => go(label)} key={label}><Icon name={icon}/><span>{label}</span></button>)}</nav>
    </aside>
    <main><header className="topbar"><div className="mobile-brand"><span className="brand-mark">MF</span><strong>My Farm</strong></div><div className="connection"><i/><span>Online</span><small>Saved on this device</small></div>{active === 'Overview' && <button className="primary small" onClick={() => setModal('operation')}><Icon name="plus" size={18}/> Add farm record</button>}</header><section className="content">{savedDataError && <p role="alert" className="storage-warning">{savedDataError}</p>}{pages[active] || <Overview/>}</section></main>
    <nav className="mobile-nav">{fullNav.map(([label, icon]) => <button className={active === label ? 'active' : ''} onClick={() => go(label)} key={label}><Icon name={icon}/><span>{label}</span></button>)}</nav>
    {modal && <div className="modal-backdrop" onMouseDown={() => setModal(null)}><div className="modal" onMouseDown={(event) => event.stopPropagation()}><div className="modal-head"><div><p className="eyebrow">FARM RECORDS</p><h2>{modal === 'field' ? 'Add farm enterprise' : modal === 'operation' ? 'Record farm work' : 'Register device'}</h2></div><button className="icon-button" aria-label="Close dialog" onClick={() => setModal(null)}><Icon name="close"/></button></div><form onSubmit={submitModal}>
      {modal === 'field' && <><label>Enterprise name<input name="name" required placeholder="e.g. East Plot Dairy"/></label><label>Farm activity category<select name="category" required><option>Dairy</option><option>Poultry</option><option>Plantation</option><option>Beekeeping</option><option>Other</option></select></label><label>If Other, category name<input name="customCategory" placeholder="e.g. Fish farming"/></label><label>Primary product or stock<input name="crop" required placeholder="e.g. Coffee, maize, layers, dairy cattle"/></label><label>Area or capacity<input name="area" required placeholder="e.g. 1.5 acres or 40 birds"/></label></>}
      {modal === 'operation' && <><label>Farm enterprise<select name="field" required>{fields.map((field) => <option key={field.name} value={field.name}>{field.name} - {field.category}</option>)}</select></label><label>Record kind<select name="type" required><option>Activity</option><option>Issue</option><option>Plan</option></select></label><label>Operation or issue title<input name="title" required placeholder="e.g. Vaccination, milking, coffee pruning"/></label><label>Details and observations<textarea name="detail" rows={4} placeholder="What was done, observed, or planned? Include dates, quantities, or concerns."/></label></>}
      {modal === 'device' && <><label>Device name<input name="name" required placeholder="e.g. Dairy Shed Temperature Probe"/></label><label>Device code<input name="code" required placeholder="Printed on the device"/></label><label>Monitoring role<select name="role"><option>Soil moisture monitoring</option><option>Weather monitoring</option><option>Livestock environment monitoring</option><option>Water tank monitoring</option><option>Irrigation control</option></select></label></>}
      <div className="form-actions"><button type="button" className="secondary" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="primary">Save record</button></div>
    </form></div></div>}
    {toast && <div className="toast" role="status"><Icon name="check"/> {toast}</div>}
  </div>;
}
