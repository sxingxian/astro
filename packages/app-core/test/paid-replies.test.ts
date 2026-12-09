import { describe, expect, it } from "vitest";
import { parseCheck, parseDraft } from "../src/paid/replies";

const draft = { paragraphs: ["The Star says hope.", "The Magician says skill."], closing: "What will you practise?" };

describe("parseDraft", () => {
  it("accepts a draft, also inside a Markdown code fence", () => {
    expect(parseDraft(JSON.stringify(draft), "three")).toEqual(draft);
    expect(parseDraft("```json\n" + JSON.stringify(draft) + "\n```", "one")).toEqual(draft);
  });
  it("finds the JSON when a smaller model wraps it in a sentence", () => {
    expect(parseDraft("Here is your reading:\n" + JSON.stringify(draft) + "\nI hope it helps.", "three")).toEqual(draft);
    expect(parseCheck('Result: {"pass": true, "issues": []}')).toEqual({ pass: true, issues: [] });
  });
  it("passes a declined question through", () => {
    expect(parseDraft('{"declined":"unsafe_question"}', "one")).toEqual({ declined: "unsafe_question" });
  });
  it("returns null for prose, empty paragraphs, too many paragraphs or text over the spread's limit", () => {
    expect(parseDraft("Here is your reading: the Star…", "one")).toBeNull();
    expect(parseDraft(JSON.stringify({ paragraphs: [], closing: "x" }), "one")).toBeNull();
    expect(parseDraft(JSON.stringify({ paragraphs: Array(8).fill("p"), closing: "x" }), "three")).toBeNull();
    expect(parseDraft(JSON.stringify({ paragraphs: ["x".repeat(1201)], closing: "x" }), "three")).toBeNull();
    expect(parseDraft(JSON.stringify({ paragraphs: ["x".repeat(1000), "x".repeat(1000)], closing: "x" }), "one")).toBeNull();
    expect(parseDraft(JSON.stringify({ paragraphs: ["x".repeat(1000), "x".repeat(1000)], closing: "x" }), "three")).toEqual({ paragraphs: ["x".repeat(1000), "x".repeat(1000)], closing: "x" });
    expect(parseDraft(JSON.stringify({ paragraphs: ["ok"], closing: "" }), "one")).toBeNull();
    expect(parseDraft(JSON.stringify({ paragraphs: ["ok"], closing: "x".repeat(301) }), "one")).toBeNull();
  });
});

describe("parseCheck", () => {
  it("accepts pass with issues, trims issues to 10 of 300 characters", () => {
    expect(parseCheck('{"pass":true,"issues":[]}')).toEqual({ pass: true, issues: [] });
    const many = parseCheck(JSON.stringify({ pass: false, issues: Array(12).fill("y".repeat(400)) }));
    expect(many?.issues).toHaveLength(10);
    expect(many?.issues[0]).toHaveLength(300);
  });
  it("rejects a reply without pass, or not JSON", () => {
    expect(parseCheck('{"issues":[]}')).toBeNull();
    expect(parseCheck("looks fine")).toBeNull();
  });
});
