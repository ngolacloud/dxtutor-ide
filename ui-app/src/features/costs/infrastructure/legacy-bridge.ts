/* feature `costs` — legacy bridge: o ÚNICO ficheiro da feature que toca em `window` (a pasta aberta, lida no acto). */
import { services } from "../../../app/services";

const G = window as unknown as { DXR?: { root?: string | null } };
export const root = (): string | null => G.DXR?.root ?? null;
export const openTab = (title: string): void => services.tabs!.openTab({ id: "agent-costs", title, kind: "agent-costs" });
export const openSettings = (cat: string): void => services.codev!.openSettings(cat);
export const agentName = (id: string): string | null => services.agents?.states()?.find((a) => a.id === id)?.label ?? null;
