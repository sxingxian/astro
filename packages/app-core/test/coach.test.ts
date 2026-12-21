import { describe, expect, it } from "vitest";
import { coachQuestion } from "../src/paid/coach";
import { writerPrompt, type DrawnForPrompt } from "../src/paid/prompts";

describe("the question coach (professional reader plan, Part 2)", () => {
  it("leaves open questions alone", () => {
    for (const q of ["What should I focus on this month?", "How can I support her through this?", "What do I need to understand about my work?", "How do I tell my partner I want to move?", "关于这份工作，我需要明白什么？", "Hi", ""]) expect(coachQuestion(q), q).toBeNull();
  });

  it("spots questions about someone else first", () => {
    for (const q of ["Does he love me?", "Will she come back?", "What does my ex think of me?", "Is my partner cheating?", "他还喜欢我吗？", "对方会回来吗"]) expect(coachQuestion(q), q).toBe("other");
  });

  it("spots when-questions and yes-or-no questions", () => {
    for (const q of ["When will I find a new job?", "How long until things get better?", "我什么时候能升职？"]) expect(coachQuestion(q), q).toBe("when");
    for (const q of ["Will the new role suit me?", "Should I quit my job?", "Am I on the right path?", "Is this the right flat for me?", "我该不该换工作？", "这份工作适合我吗？"]) expect(coachQuestion(q), q).toBe("closed");
  });

  it("tells the writer, after the question, only when the coach would", () => {
    const cards: DrawnForPrompt[] = [{ position: "single", role: "card", cardId: "the-star", name: "The Star", orientation: "upright", meaning: "m" }];
    expect(writerPrompt("Should I quit?", cards).user).toMatch(/^Question: Should I quit\?\nThe question asks for a yes or a no\. Don't answer yes or no/);
    expect(writerPrompt("Does he love me?", cards).user).toContain("Don't say what another person thinks, feels or will do");
    expect(writerPrompt("What helps me now?", cards).user).not.toContain("The question asks");
  });
});
