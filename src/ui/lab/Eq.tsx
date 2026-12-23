"use client";
import { Fragment } from "react";

/** `V_{F}`, `I_S` and `e^{x}` with real subscripts and superscripts, always left to right */
export function Eq({ s, className }: { s: string; className?: string }) {
  const out: React.ReactNode[] = [];
  const re = /([_^])(?:\{([^}]*)\}|([\p{L}\p{N}]+))/gu;
  let at = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    out.push(<Fragment key={at}>{s.slice(at, m.index)}</Fragment>);
    const x = m[2] ?? m[3];
    // an exponent may itself hold a subscript
    out.push(m[1] === "_" ? <sub key={`s${m.index}`}>{x}</sub> : <sup key={`s${m.index}`}>{x.replace(/_/g, "")}</sup>);
    at = m.index + m[0].length;
  }
  out.push(<Fragment key="end">{s.slice(at)}</Fragment>);
  return (
    <bdi dir="ltr" className={`eq ${className ?? ""}`}>
      {out}
    </bdi>
  );
}

const SYMBOL = /([\p{L}]+[_^](?:\{[^}]*\}|[\p{L}\p{N}]+))/gu;
const LATIN = /([^\u0600-\u06FF]+)/g;
/** the formula inside a run of Latin text: the punctuation around it belongs to the Arabic sentence */
function core(x: string): [string, string, string] {
  let [a, b] = [0, x.length];
  const inside = (c: string) => x.slice(a, b).split(c).length - 1;
  while (a < b && (/[\s,.:;]/.test(x[a]) || (x[a] === ")" && inside(")") > inside("(")) || (x[a] === "(" && inside("(") > inside(")")))) a++;
  while (b > a && (/[\s,.:;]/.test(x[b - 1]) || (x[b - 1] === "(" && inside("(") > inside(")")) || (x[b - 1] === ")" && inside(")") > inside("(")))) b--;
  return [x.slice(0, a), x.slice(a, b), x.slice(b)];
}
/** running text whose symbols (`V_BE`, `I_{sat}`) get real subscripts; in Arabic a whole formula stays in one left-to-right piece */
export function Rich({ s }: { s: string }) {
  const arabic = /[\u0600-\u06FF]/.test(s);
  return s.split(arabic ? LATIN : SYMBOL).map((x, i) => {
    if (!(i % 2) || !/[_^]/.test(x)) return <Fragment key={i}>{x}</Fragment>;
    const [before, f, after] = arabic ? core(x) : ["", x, ""];
    return (
      <Fragment key={i}>
        {before}
        <Eq s={f} className="!font-[inherit]" />
        {after}
      </Fragment>
    );
  });
}
