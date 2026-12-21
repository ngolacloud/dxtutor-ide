/* RF-G06: a pergunta que o Co-Dev fez ao humano (`ask_human`), como o backend a manda: «pergunta (a / b / c)» —
   as opções, quando as há, vêm no fim entre parênteses. Puro: separa a pergunta das opções para a vista as mostrar
   como botões. Sem opções reconhecíveis, a pergunta fica inteira. */
export interface AgentQuestion {
  question: string;
  options: string[];
}

export function questionParts(text: string): AgentQuestion {
  const t = text.trim();
  const m = /^(.*\S)\s*\(([^()]*\s\/\s[^()]*)\)$/s.exec(t);
  if (!m) return { question: t, options: [] };
  const options = m[2].split(" / ").map((o) => o.trim()).filter(Boolean);
  return options.length >= 2 ? { question: m[1].trim(), options } : { question: t, options: [] };
}
