"use client";
/** Before somebody is signed in: sign in, create an account, enter the code, a new password. */
import { useState } from "react";
import { confirm, forgot, goto, sendAgain, setPassword, signIn, signUp, useCloud } from "./store";
import { Check, Go, isMail, latin, sending, Text, useW } from "./parts";

export function Doors() {
  const { w } = useW();
  const door = useCloud((s) => s.door),
    sentTo = useCloud((s) => s.mail),
    stay = useCloud((s) => s.stay);
  const [mail, setMail] = useState(sentTo);
  const [pass, setPass] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const tried = sent === door;
  const digits = latin(code).replace(/\s/g, "");
  const fault = {
    mail: !isMail(mail) && w("f_mail"),
    pass: pass.length < 8 && w("f_pass"),
    name: !name.trim() && w("f_name"),
    code: !/^\d{6}$/.test(digits) && w("f_code"),
  };
  /** sends when none of the named fields has a fault */
  const go = (need: (keyof typeof fault)[], f: () => void) =>
    sending(() => {
      setSent(door);
      const ok = need.every((k) => !fault[k]);
      if (ok) f();
      return ok;
    });
  const mailField = <Text label={w("mail")} type="email" ltr name="email" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={200} value={mail} onChange={setMail} fault={tried && fault.mail} />;
  const codeField = <Text label={w("code")} ltr name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={12} value={code} onChange={setCode} fault={tried && fault.code} />;
  const newPass = (label: string) => <Text label={label} type="password" ltr name="new-password" autoComplete="new-password" maxLength={72} value={pass} onChange={setPass} hint={w("passHint")} fault={tried && fault.pass} />;
  const link = (to: "in" | "up" | "forgot", text: string) => (
    <button type="button" data-door={to} className="btn btn-ghost min-h-11 text-[var(--accent-ink)] underline" onClick={() => goto(to)}>
      {text}
    </button>
  );
  const stayBox = <Check label={w("stay")} hint={w("stayHint")} on={stay} set={(v) => useCloud.setState({ stay: v })} />;
  const head = (text: string) => <h3 className="sec !mt-3">{text}</h3>;

  if (door === "up")
    return (
      <form noValidate data-form="up" onSubmit={go(["name", "mail", "pass"], () => void signUp(mail.trim(), pass, name.trim()))}>
        {head(w("signUp"))}
        <Text label={w("name")} name="name" autoComplete="name" maxLength={80} value={name} onChange={setName} hint={w("nameHint")} fault={tried && fault.name} />
        {mailField}
        {newPass(w("pass"))}
        <Go on="door" primary wide>
          {w("signUp")}
        </Go>
        <div className="mt-2 text-center">{link("in", w("toIn"))}</div>
      </form>
    );
  if (door === "code")
    return (
      <form noValidate data-form="code" onSubmit={go(["code"], () => void confirm(digits))}>
        {head(w("codeTitle"))}
        <p className="text-[.8125rem] leading-relaxed">{w("codeSent", { m: `\u2068${sentTo}\u2069` })}</p>
        {codeField}
        {stayBox}
        <Go on="door" primary wide>
          {w("confirm")}
        </Go>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <Go on="again" type="button" onClick={() => void sendAgain()}>
            {w("again")}
          </Go>
          {link("in", w("toIn"))}
        </div>
      </form>
    );
  if (door === "forgot")
    return (
      <form noValidate data-form="forgot" onSubmit={go(["mail"], () => void forgot(mail.trim()))}>
        {head(w("toForgot"))}
        {mailField}
        <Go on="door" primary wide>
          {w("sendCode")}
        </Go>
        <div className="mt-2 text-center">{link("in", w("toIn"))}</div>
      </form>
    );
  if (door === "reset")
    return (
      <form noValidate data-form="reset" onSubmit={go(["code", "pass"], () => void setPassword(digits, pass))}>
        {head(w("newPass"))}
        <p className="text-[.8125rem] leading-relaxed">{w("resetSent", { m: `\u2068${sentTo}\u2069` })}</p>
        {codeField}
        {newPass(w("newPass"))}
        {stayBox}
        <Go on="door" primary wide>
          {w("setPass")}
        </Go>
        <div className="mt-2 text-center">{link("in", w("toIn"))}</div>
      </form>
    );
  return (
    <form noValidate data-form="in" onSubmit={go(["mail", "pass"], () => void signIn(mail.trim(), pass))}>
      <p className="text-[.84375rem] leading-relaxed">{w("why")}</p>
      {head(w("signIn"))}
      {mailField}
      <Text label={w("pass")} type="password" ltr name="password" autoComplete="current-password" maxLength={72} value={pass} onChange={setPass} fault={tried && fault.pass} />
      {stayBox}
      <Go on="door" primary wide>
        {w("signIn")}
      </Go>
      <div className="mt-2 flex flex-wrap justify-center gap-x-2">
        {link("up", w("toUp"))}
        {link("forgot", w("toForgot"))}
      </div>
    </form>
  );
}
