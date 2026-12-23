/* What was asked and answered beside the agent (`remember` in codev.ask: «Ask the Tutor»): the agent has its own
   conversation and did not see it, so its next message takes it along, once. */
export function makeAside() {
  let kept: { q: string; a: string }[] = [];
  let conversation = 0;
  return {
    /** Which conversation this is: an answer that arrives after «New chat» belongs to none. */
    conversation: (): number => conversation,
    reset(): void {
      kept = [];
      conversation++;
    },
    add(q: string, a: string): void {
      kept.push({ q, a });
    },
    /** The text the model receives for `q`; undefined when there is nothing to add. A `/command` goes as written, and
     *  what is kept waits for the next message. */
    take(q: string): string | undefined {
      if (!kept.length || q.startsWith("/")) return undefined;
      const before = kept.map((e) => `<question>\n${e.q}\n</question>\n<answer>\n${e.a}\n</answer>`).join("\n");
      kept = [];
      return `${q}\n\n[IDE context] Just before this message, in this same conversation, the person asked this and got this answer:\n${before}`;
    },
  };
}
