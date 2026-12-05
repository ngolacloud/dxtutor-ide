/* feature `quota` — portas: de onde vêm as quotas e as horas. */
import type { QuotaSnapshot } from "../domain/quota";

export interface QuotaSourcePort {
  /** `null` = sem backend (browser) */
  read(): Promise<QuotaSnapshot[] | null>;
}

export interface QuotaDeps {
  source: QuotaSourcePort;
  /** segundos desde 1970 */
  now: () => number;
}
