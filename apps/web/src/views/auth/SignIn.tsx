import { useState } from "react";
import { api, fields, useWrite } from "../../lib/api";

export function SignIn() {
  const [mode, setMode] = useState<"signin" | "signup" | "setup">("signin");
  const [setting, setSetting] = useState(false);
  const [activatedLogin, setActivatedLogin] = useState("");
  const [error, setError] = useState("");
  const submit = useWrite();
  const signup = mode === "signup", setup = mode === "setup";
  const title = signup ? "Create your account" : setup ? "Set up staff password" : "Sign in";
  function change(next: typeof mode) {
    setActivatedLogin("");
    setMode(next);
    setError("");
    submit.reset();
  }
  return <main className="entry"><div className="brand">PQERP</div><section className="panel">
    <h1>{title}</h1>
    {activatedLogin && <p role="status">Password set for {activatedLogin}. You can now sign in with your new password.</p>}
    <form key={mode} onSubmit={async event => {
      event.preventDefault();
      const data = fields(event.currentTarget);
      const login = data.login.trim().toLowerCase();
      const email = login.includes("@") ? login : login + "@staff.invalid";
      if (setup) {
        setSetting(true);
        setError("");
        try { await api("staff/activate", "", "POST", {staffCode:login, code:data.code.trim(), password:data.password}); }
        catch (e) { setError(e instanceof Error ? e.message : "Setup failed."); return; }
        finally { setSetting(false); }
        setActivatedLogin(login);
        setMode("signin");
      }
      submit.mutate({path:"auth/"+(signup ? "sign-up/email" : "sign-in/email"),
        body:{ email, password:data.password, ...(signup && {name:data.name}) }});
    }}>
      {signup && <label>Name<input name="name" autoComplete="name" required /></label>}
      <label>{signup ? "Email" : setup ? "Staff login" : "Email or staff login"}
        <input name="login" defaultValue={activatedLogin} type={signup ? "email" : "text"} autoCapitalize="none" autoComplete="username" required /></label>
      {setup && <label>One-time setup code<input name="code" autoComplete="one-time-code" required /></label>}
      <label>{setup ? "New password" : "Password"}<input name="password" type="password" minLength={mode === "signin" ? 1 : 8}
        maxLength={128} autoComplete={mode === "signin" ? "current-password" : "new-password"} required /></label>
      <button disabled={setting || submit.isPending}>{signup ? "Create account" : setup ? "Set password and sign in" : "Sign in"}</button>
    </form>
    <p role="alert">{error || submit.error?.message}</p>
    {mode === "signin" ? <div className="actions"><button className="link" disabled={setting || submit.isPending} onClick={() => change("setup")}>Set up staff password</button>
      <button className="link" disabled={setting || submit.isPending} onClick={() => change("signup")}>Create an account</button></div>
      : <button className="link" disabled={setting || submit.isPending} onClick={() => change("signin")}>Back to sign in</button>}
  </section></main>;
}
