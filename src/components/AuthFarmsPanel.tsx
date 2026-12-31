import { useEffect, useState, type FormEvent } from "react";
import {
  createFarmRecord,
  getFarmRecords,
  getLocalSession,
  registerLocalAccount,
  signInLocalAccount,
  signOutLocalAccount,
  type FarmRecord,
  type LocalSession,
} from "../services/integrations";

type AuthMode = "sign_in" | "sign_up";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "The request could not be completed.";
}

export default function AuthFarmsPanel() {
  const [session, setSession] = useState<LocalSession | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("sign_in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [farms, setFarms] = useState<FarmRecord[]>([]);
  const [farmsLoading, setFarmsLoading] = useState(false);
  const [farmName, setFarmName] = useState("");
  const [farmBusy, setFarmBusy] = useState(false);
  const [farmError, setFarmError] = useState("");

  useEffect(() => {
    const accessToken = window.sessionStorage.getItem("farm-local-access-token");
    if (!accessToken) {
      setAuthReady(true);
      return;
    }

    let active = true;
    getLocalSession(accessToken)
      .then((user) => {
        if (!active) return;
        setSession({ access_token: accessToken, user });
        setAuthReady(true);
      })
      .catch((error: unknown) => {
        if (!active) return;
        window.sessionStorage.removeItem("farm-local-access-token");
        setAuthError(errorMessage(error));
        setAuthReady(true);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const accessToken = session?.access_token;
    if (!accessToken) {
      setFarms([]);
      setFarmsLoading(false);
      return;
    }

    let active = true;
    setFarmsLoading(true);
    setFarmError("");
    getFarmRecords(accessToken)
      .then((records) => {
        if (active) setFarms(records);
      })
      .catch((error: unknown) => {
        if (active) setFarmError(errorMessage(error));
      })
      .finally(() => {
        if (active) setFarmsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [session?.access_token]);

  const submitAuth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    setAuthBusy(true);
    setAuthError("");
    setAuthMessage("");
    try {
      if (authMode === "sign_up") {
        const nextSession = await registerLocalAccount(email.trim(), password);
        window.sessionStorage.setItem("farm-local-access-token", nextSession.access_token);
        setSession(nextSession);
        setAuthMessage("Local account created and signed in.");
      } else {
        const nextSession = await signInLocalAccount(email.trim(), password);
        window.sessionStorage.setItem("farm-local-access-token", nextSession.access_token);
        setSession(nextSession);
        setAuthMessage("Signed in successfully.");
      }
      setPassword("");
    } catch (error) {
      setAuthError(errorMessage(error));
    } finally {
      setAuthBusy(false);
    }
  };

  const signOut = async () => {
    if (!session) return;
    setAuthBusy(true);
    setAuthError("");
    setAuthMessage("");
    try {
      await signOutLocalAccount(session.access_token);
      setAuthMessage("Signed out.");
    } catch (error) {
      setAuthError(errorMessage(error));
    } finally {
      window.sessionStorage.removeItem("farm-local-access-token");
      setSession(null);
      setFarms([]);
      setAuthBusy(false);
    }
  };

  const submitFarm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session) return;

    setFarmBusy(true);
    setFarmError("");
    try {
      const farm = await createFarmRecord(session.access_token, farmName);
      setFarms((current) => [...current, farm]);
      setFarmName("");
    } catch (error) {
      setFarmError(errorMessage(error));
    } finally {
      setFarmBusy(false);
    }
  };

  return (
    <section className="card auth-farm-card">
      <p className="eyebrow">ACCOUNT & FARM ACCESS</p>
      <h2>Local account</h2>
      <p className="body-copy">Accounts and farms are stored in the local SQLite database.</p>

      {!authReady ? (
        <p className="body-copy" role="status">Checking account session…</p>
      ) : session ? (
        <div className="auth-signed-in">
          <div className="auth-session-row">
            <p className="body-copy">Signed in as <strong>{session.user.email}</strong></p>
            <button type="button" className="secondary" onClick={signOut} disabled={authBusy}>
              {authBusy ? "Signing out…" : "Sign out"}
            </button>
          </div>
          <h3>Your farms</h3>
          {farmsLoading ? (
            <p className="body-copy" role="status">Loading farms…</p>
          ) : farms.length ? (
            <ul className="auth-farm-list">
              {farms.map((farm) => <li key={farm.id}>{farm.name}</li>)}
            </ul>
          ) : !farmError ? (
            <p className="body-copy">No farms are linked to this account yet.</p>
          ) : null}
          <form className="auth-farm-form" onSubmit={submitFarm}>
            <label>
              Create a farm
              <input
                value={farmName}
                onChange={(event) => setFarmName(event.target.value)}
                maxLength={100}
                required
                placeholder="e.g. Green Valley Farm"
              />
            </label>
            <button type="submit" className="primary" disabled={farmBusy}>
              {farmBusy ? "Creating…" : "Create farm"}
            </button>
          </form>
        </div>
      ) : (
        <>
          <div className="auth-mode-switch" aria-label="Account action">
            <button type="button" className={authMode === "sign_in" ? "active" : ""} onClick={() => { setAuthMode("sign_in"); setAuthError(""); setAuthMessage(""); }}>
              Sign in
            </button>
            <button type="button" className={authMode === "sign_up" ? "active" : ""} onClick={() => { setAuthMode("sign_up"); setAuthError(""); setAuthMessage(""); }}>
              Create account
            </button>
          </div>
          <form className="auth-form" onSubmit={submitAuth}>
            <label>
              Email address
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                autoComplete={authMode === "sign_up" ? "new-password" : "current-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={8}
                required
              />
            </label>
            <button type="submit" className="primary" disabled={authBusy}>
              {authBusy ? "Please wait…" : authMode === "sign_up" ? "Create account" : "Sign in"}
            </button>
          </form>
          {authMode === "sign_up" && <p className="body-copy">This local account does not send email. Use a password with at least 8 characters.</p>}
        </>
      )}

      {authMessage && <p className="auth-success" role="status">{authMessage}</p>}
      {authError && <p className="auth-error" role="alert">{authError}</p>}
      {farmError && <p className="auth-error" role="alert">{farmError}</p>}
    </section>
  );
}
