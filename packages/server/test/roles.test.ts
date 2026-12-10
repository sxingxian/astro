import { describe, expect, it } from "vitest";
import { canOfferReader, canRemoveReader, ACTIONS, can, canGrant, type Action, type Role } from "../src/roles";

// Design §2 (owner-approved 26 Nov), one row per action: [owner, admin, moderator, reader].
const MATRIX: Record<Action, [boolean, boolean, boolean, boolean]> = {
  "dashboard.view": [true, true, true, false],
  "text.edit": [true, true, false, false],
  "text.publish": [true, true, false, false],
  "meanings.view": [true, true, false, true],
  "meanings.edit": [true, false, false, false],
  "meanings.publish": [true, false, false, false],
  "settings.edit": [true, true, false, false],
  "ai.edit": [true, false, false, false],
  "team.invite": [true, true, false, false],
  "team.manage": [true, true, false, false],
  "users.help": [true, true, true, false],
  "audit.view": [true, true, false, false],
  "requests.manage": [true, true, true, false],
  // Plan 4 Part 2a (29 Nov): prices are the owner's; orders and refunds are owner and admin.
  "pricing.edit": [true, false, false, false],
  "orders.view": [true, true, false, false],
  "orders.refund": [true, true, false, false],
  // Plan 4 Part 2b (30 Nov): business details, approving readers and payouts are the owner's; admins see readers and assign.
  "business.edit": [true, false, false, false],
  "readers.approve": [true, false, false, false],
  "earnings.pay": [true, false, false, false],
  "readers.view": [true, true, false, false],
  "orders.assign": [true, true, false, false],
  // Plan 5 Part 3 (1 Dec): every portal role moderates review comments; owner and admin switch comments on or off.
  "reviews.moderate": [true, true, true, false],
  "reviews.comments": [true, true, false, false],
  // Zi Wei Part D (9 Dec): owner or admin approves "Reads Zi Wei".
  "readers.ziwei": [true, true, false, false],
  "numbers.edit": [true, false, false, false]
};
const ROLES: Role[] = ["owner", "admin", "moderator", "reader"];

describe("can", () => {
  it("matches the approved access table for every role and action", () => {
    expect([...ACTIONS].sort()).toEqual(Object.keys(MATRIX).sort());
    for (const action of ACTIONS) ROLES.forEach((role, i) => expect(can(role, action), `${role} ${action}`).toBe(MATRIX[action][i]));
  });
});

describe("canGrant", () => {
  it("lets the owner grant admin, moderator and reader, and an admin only moderator and reader", () => {
    expect(["admin", "moderator", "reader"].every((r) => canGrant("owner", r as Role))).toBe(true);
    expect(canGrant("admin", "moderator") && canGrant("admin", "reader")).toBe(true);
    expect(canGrant("admin", "admin")).toBe(false);
  });

  it("never lets anyone grant owner, and gives moderators and readers nothing", () => {
    for (const r of ROLES) expect(canGrant(r, "owner")).toBe(false);
    for (const t of ROLES) expect(canGrant("moderator", t) || canGrant("reader", t)).toBe(false);
  });
});

describe("the reader role", () => {
  it("only the owner gives it to staff; admins offer it to ordinary accounts; moderators never", () => {
    expect(canOfferReader("owner", true) && canOfferReader("owner", false)).toBe(true);
    expect(canOfferReader("admin", false)).toBe(true);
    expect(canOfferReader("admin", true)).toBe(false);
    expect(canOfferReader("moderator", false) || canOfferReader("reader", false)).toBe(false);
  });

  it("the owner removes anyone's; admins only ordinary accounts'; anyone may give up their own", () => {
    expect(canRemoveReader("owner", true, false)).toBe(true);
    expect(canRemoveReader("admin", false, false)).toBe(true);
    expect(canRemoveReader("admin", true, false)).toBe(false);
    expect(canRemoveReader("moderator", false, false)).toBe(false);
    expect(canRemoveReader("moderator", true, true) && canRemoveReader("admin", true, true)).toBe(true);
  });
});

describe("reader readings access", () => {
  it("lets admins assign but not approve readers or mark payouts", () => {
    expect(can("admin", "orders.assign") && can("admin", "readers.view")).toBe(true);
    expect(can("admin", "readers.approve") || can("admin", "earnings.pay") || can("admin", "business.edit")).toBe(false);
  });
});
