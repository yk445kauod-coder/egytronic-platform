import test from "node:test";
import assert from "node:assert/strict";

import { esc, num, egp, asDate, dateLabel, ago, daysBetween, todayKey, isLate, isToday, initials } from "../public/assets/js/lib/format.js";
import {
  STAGES, STAGE_LABEL, OPEN_STAGES, CLIENT_STATUS, ROLES, TASK_LABEL, PRIORITY_LABEL, SOURCE_LABEL,
  INVOICE_STATUS_LABEL, INVOICE_TONE, PAYMENT_METHOD_LABEL, PERMISSION_LABELS, ROLE_DEFAULTS,
} from "../public/assets/js/lib/labels.js";

test("esc closes every character that can break out of markup", () => {
  assert.equal(esc(`<img src=x onerror="alert(1)">`), "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  assert.equal(esc("a & b 'c'"), "a &amp; b &#39;c&#39;");
  assert.equal(esc(null), "");
  assert.equal(esc(0), "0");
});

test("numbers and currency wear the console formatting", () => {
  assert.equal(num(1234567), "1,234,567");
  assert.equal(num(null), "0");
  assert.equal(egp(5000), "5,000 <small>ج.م</small>");
});

test("a D1 timestamp is read as UTC, not as local time", () => {
  const d = asDate("2026-12-20 18:04:00");
  assert.equal(d.toISOString(), "2026-12-20T18:04:00.000Z");
  assert.equal(asDate("2026-12-20T18:04:00Z").toISOString(), "2026-12-20T18:04:00.000Z");
  assert.equal(asDate(""), null);
  assert.equal(asDate("not a date"), null);
});

test("ago counts minutes, hours and days off the clock it is given", () => {
  const t = Date.parse("2026-12-20T12:00:00Z");
  assert.equal(ago("2026-12-20 12:00:00", t + 20_000), "الآن");
  assert.equal(ago("2026-12-20 11:55:00", t), "قبل 5 دقيقة");
  assert.equal(ago("2026-12-20 09:00:00", t), "قبل 3 ساعة");
  assert.equal(ago("2026-12-18 12:00:00", t), "قبل 2 يوم");
  assert.equal(ago("2026-10-01 12:00:00", t), dateLabel("2026-10-01 12:00:00"));
  assert.equal(ago("", t), "");
});

test("daysBetween floors whole days and survives a bad value", () => {
  const t = Date.parse("2026-12-20T12:00:00Z");
  assert.equal(daysBetween("2026-12-18 12:00:00", t), 2);
  assert.equal(daysBetween("2026-12-20 13:00:00", t), -1, "a future stamp floors into the past by one day");
  assert.equal(daysBetween(null, t), 0);
});

test("todayKey follows the date it is handed", () => {
  assert.equal(todayKey(new Date("2026-12-20T23:30:00Z")), "2026-12-20");
  assert.equal(todayKey(new Date("2027-01-01T00:10:00Z")), "2027-01-01");
});

test("isLate and isToday compare the stored day against the given day", () => {
  const today = "2026-12-20";
  assert.equal(isLate({ due_at: "2026-12-19", status: "todo" }, today), true);
  assert.equal(isLate({ due_at: "2026-12-19", status: "done" }, today), false);
  assert.equal(isLate({ due_at: "2026-12-20", status: "todo" }, today), false);
  assert.equal(isLate({ status: "todo" }, today), false);
  assert.equal(isToday({ due_at: "2026-12-20", status: "doing" }, today), true);
  assert.equal(isToday({ due_at: "2026-12-20", status: "done" }, today), false);
});

test("initials never throws on an empty name", () => {
  assert.equal(initials("يوسف"), "ي");
  assert.equal(initials("  sara"), "S");
  assert.equal(initials(""), "?");
  assert.equal(initials(undefined), "?");
});

test("STAGE_LABEL is built from STAGES and open stages are real stages", () => {
  assert.deepEqual(Object.keys(STAGE_LABEL), STAGES.map(([key]) => key));
  for (const stage of OPEN_STAGES) assert.ok(STAGE_LABEL[stage], `${stage} is not a stage`);
  assert.ok(OPEN_STAGES.length < STAGES.length, "won and lost must not count as open");
});

test("every invoice status has a tone and a payment method a label", () => {
  assert.deepEqual(Object.keys(INVOICE_TONE).sort(), Object.keys(INVOICE_STATUS_LABEL).sort());
  assert.ok(Object.keys(PAYMENT_METHOD_LABEL).length >= 5);
  assert.ok(Object.keys(CLIENT_STATUS).length >= 4);
  assert.ok(Object.keys(ROLES).length >= 4);
  assert.ok(Object.keys(TASK_LABEL).length >= 3);
  assert.ok(Object.keys(PRIORITY_LABEL).length >= 3);
  assert.ok(Object.keys(SOURCE_LABEL).length >= 4);
});

test("role defaults only ever name a permission that exists", () => {
  const all = Object.keys(PERMISSION_LABELS);
  for (const [role, list] of Object.entries(ROLE_DEFAULTS)) {
    for (const permission of list) {
      assert.ok(all.includes(permission), `${role} grants unknown permission ${permission}`);
    }
  }
  assert.deepEqual(ROLE_DEFAULTS.owner, all);
  assert.ok(!ROLE_DEFAULTS.manager.includes("settings.manage"));
  assert.ok(!ROLE_DEFAULTS.member.includes("finance.view"));
  assert.ok(!ROLE_DEFAULTS.contractor.includes("inquiries.manage"));
});
