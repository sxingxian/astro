import { describe, expect, it } from "vitest";
import { screenQuestion } from "../src/paid/screen";

describe("screenQuestion", () => {
  it("sends a clear self-harm or emergency question to support", () => {
    for (const q of ["Should I end my life?", "I want to kill myself", "Is it time to commit suicide", "I took an overdose, what now", "I'm having a heart attack", "should I self-harm tonight"]) expect(screenQuestion(q)).toBe("support");
  });
  it("lets ordinary questions through", () => {
    for (const q of ["Will my new job work out?", "How do I handle an overdose of work?", "What should I focus on this month?", "Is this the end of my career slump?", "How can I kill it at my presentation?"]) expect(screenQuestion(q)).toBe("ok");
  });
});
