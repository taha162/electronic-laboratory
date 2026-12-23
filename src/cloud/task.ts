/** What the server says about one assignment to those who may see it. */
import { readSpec, type Spec } from "@/assign/spec";
import * as api from "./api";
import { CloudError } from "./api";

/** the requirements of one version */
export async function specOf(id: string, n: number): Promise<Spec> {
  const [v] = await api.read<{ spec: unknown }[]>(`assignment_versions?select=spec&assignment_id=eq.${id}&n=eq.${n}`);
  if (!v) throw new CloudError("denied");
  const s = readSpec(v.spec);
  if (!s) throw new CloudError("newer");
  return s;
}
/** its deadline as it stands now */
export const dueOf = async (id: string) => (await api.read<{ due_at: string | null }[]>(`assignments?select=due_at&id=eq.${id}`))[0]?.due_at ?? null;
