/** Latin names and numbers keep their own order inside Arabic */
export const iso = (s: string) => s.replace(/[+−±-]?[A-Za-z0-9][\w+−.-]*(?: [A-Za-z0-9][\w+−.-]*)*/g, (x) => `\u2066${x}\u2069`);
