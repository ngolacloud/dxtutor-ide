// Definições › Custo e desempenho: o que se grava, o perfil que as escolhas formam, o que vai ao backend, e a página.
import { beforeEach, describe, expect, it } from "vitest";
import { NO_TUNING, parseTuning, PRESETS, presetOf, sentTuning, withChoice } from "../src/features/codev/domain/tuning";
import { costSettingsHtml } from "../src/features/codev/ui/cost-settings";
import { COST_SETTINGS_MESSAGES } from "../src/features/codev/ui/cost-settings-messages";
import { translator } from "../src/app/i18n";
import { bootApp, store } from "./harness";

describe("tuning", () => {
  it("lê só o que se pode escolher", () => {
    expect(parseTuning(null)).toEqual(NO_TUNING);
    expect(parseTuning("{nope")).toEqual(NO_TUNING);
    expect(parseTuning('{"turnUsd":1,"maxRequests":7,"subagentEffort":"low","x":1}')).toEqual({ ...NO_TUNING, turnUsd: 1, subagentEffort: "low" });
  });
  it("cada perfil é reconhecido, e uma escolha fora dele deixa de o ser", () => {
    expect(presetOf(PRESETS.economy)).toBe("economy");
    expect(presetOf(PRESETS.balanced)).toBe("balanced");
    expect(presetOf({ ...PRESETS.economy, tuning: withChoice(PRESETS.economy.tuning, "turnUsd", "") })).toBeNull();
    for (const p of Object.values(PRESETS)) expect(parseTuning(JSON.stringify(p.tuning))).toEqual(p.tuning);
  });
  it("ao backend só vai o escolhido", () => {
    expect(sentTuning(NO_TUNING)).toBeNull();
    expect(sentTuning(withChoice(NO_TUNING, "resultChars", "8000"))).toEqual({ resultChars: 8000 });
  });
});

describe("na página", () => {
  let C: typeof import("../src/features/codev");
  let bridge: typeof import("../src/features/codev/infrastructure/legacy-bridge");
  beforeEach(async () => {
    await bootApp();
    localStorage.removeItem("dx2.tuning");
    C = await import("../src/features/codev");
    bridge = await import("../src/features/codev/infrastructure/legacy-bridge");
    store().layoutStore.locale = "en";
  });
  const mount = (): HTMLElement => {
    const d = document.createElement("div");
    d.innerHTML = costSettingsHtml(translator(COST_SETTINGS_MESSAGES), { effort: "high", lightSubagents: true, tuning: bridge.tuning() });
    document.body.append(d);
    return d;
  };
  it("um perfil grava o esforço, o modelo leve e os parâmetros; uma escolha muda só o seu", () => {
    C.openSettings("cost");
    const d = mount();
    d.querySelector<HTMLElement>('[data-action="set-cost-preset"][data-on="economy"]')!.click();
    expect([bridge.effort(), bridge.lightSubagents(), bridge.tuning()]).toEqual(["medium", true, PRESETS.economy.tuning]);
    const s = d.querySelector<HTMLSelectElement>('[data-action="set-tuning"][data-on="turnUsd"]')!;
    s.value = "5";
    s.dispatchEvent(new Event("change", { bubbles: true }));
    expect(bridge.tuning()).toEqual({ ...PRESETS.economy.tuning, turnUsd: 5 });
    d.remove();
  });
});
