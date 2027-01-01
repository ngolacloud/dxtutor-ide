/* feature `workflow` — legacy bridge: o ÚNICO ficheiro da feature que toca em `window` (a pasta aberta, lida no acto). */
import { services } from "../../../app/services";

const G = window as unknown as { DXR?: { root?: string | null } };
export const root = (): string | null => G.DXR?.root ?? null;
export const openTab = (title: string): void => services.tabs!.openTab({ id: "workflow", title, kind: "workflow" });
/** Manda ao Co-Dev, como se fosse escrito na conversa. */
export const ask = (text: string): void => services.codev!.handlePrompt(text);
