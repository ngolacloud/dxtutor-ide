/* ═════════ feature `newproject` — adaptadores Tauri ═════════
   Os comandos do gerador (`platform/tauri/scaffold.ts`) e o diálogo do sistema para escolher a pasta-mãe. */

import { scaffoldClient } from "../../../platform/tauri/scaffold";
import { fsClient } from "../../../platform/tauri/fs";
import { isDesktop, invoke, listen, type Invoker } from "../../../platform/tauri/core";
import type { ScaffoldPort } from "../application/ports";
import { desktopApp } from "./legacy-bridge";

export const tauriScaffold = (inv: Invoker = invoke): ScaffoldPort => {
  const c = scaffoldClient(inv);
  return {
    available: () => isDesktop() && desktopApp(),
    templates: () => c.templates(),
    plan: (parent, name, template, version, install, owner) => c.plan(parent, name, template, version, install, owner),
    create: (parent, name, template, version, install, owner) => c.create(parent, name, template, version, install, owner),
    onEvent(f) {
      if (!isDesktop()) return () => undefined;
      const offs = [listen("scaffold://progress", (p) => f("progress", p)), listen("scaffold://output", (p) => f("output", p))];
      offs.forEach((o) => o.catch(() => undefined));
      return () => offs.forEach((o) => void o.then((u) => u()).catch(() => undefined));
    },
  };
};

export const pickFolder = (): Promise<string | null> => fsClient().pickFolder();
