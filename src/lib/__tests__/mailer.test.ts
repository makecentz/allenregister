import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { contactsFromCsv, parseCsv } from "@/lib/mailer/csv";
import { fillMergeTags, htmlToText, presendProblems, renderEmail } from "@/lib/mailer/render";
import { easternLocalToIso, isoToEasternLocal } from "@/lib/mailer/time";
import { verifyResendSignature } from "@/lib/mailer/webhook-signature";

const contact = {
  email: "pat@example.test",
  first_name: "Pat",
  last_name: null,
  token: "11111111-2222-3333-4444-555555555555",
};
const base = {
  subject: "Hello {{first_name|friend}}",
  previewText: "News for {{first_name}}",
  contact,
  siteUrl: "https://register.example.test/",
  mailingAddress: "601 W. Allens Lane, Philadelphia, PA 19119",
  organizationName: "Allens Lane Art Center",
};

describe("merge tags", () => {
  it("fills values, falls back, and escapes HTML", () => {
    expect(fillMergeTags("Hi {{ first_name | friend }}", { first_name: "" }, true)).toBe("Hi friend");
    expect(fillMergeTags("Hi {{first_name}}", { first_name: "<b>Sam</b>" }, true)).toBe("Hi &lt;b&gt;Sam&lt;/b&gt;");
    expect(fillMergeTags("{{unsubscribe_url}}", { unsubscribe_url: "https://x.test/?t=1&a=2" }, true)).toBe(
      "https://x.test/?t=1&a=2",
    );
  });
});

describe("renderEmail", () => {
  it("adds the compliance footer, preview text and personal links", () => {
    const result = renderEmail({ ...base, html: "<p>Hi {{first_name}}</p>" });
    expect(result.subject).toBe("Hello Pat");
    expect(result.html).toContain("601 W. Allens Lane");
    expect(result.html).toContain("https://register.example.test/mailer/unsubscribe?t=11111111-2222-3333-4444-555555555555");
    expect(result.html).toContain("/mailer/preferences?t=");
    expect(result.html).toContain("News for Pat");
    expect(result.html).toMatch(/^<!doctype html>/);
    expect(result.text).toContain("Hi Pat");
  });

  it("keeps a design's own unsubscribe link instead of adding a second footer", () => {
    const result = renderEmail({ ...base, html: '<html><body><a href="{{unsubscribe_url}}">Leave</a></body></html>' });
    expect(result.html.match(/unsubscribe\?t=/g)).toHaveLength(1);
  });

  it("uses automation merge data", () => {
    const result = renderEmail({ ...base, html: "{{class_name}} starts {{start_date}}", mergeData: { class_name: "Pottery", start_date: "Jan 10" } });
    expect(result.html).toContain("Pottery starts Jan 10");
  });
});

describe("htmlToText", () => {
  it("drops tags and keeps link addresses", () => {
    const text = htmlToText('<style>p{}</style><p>Hello</p><a href="https://a.test">Go</a>');
    expect(text).toContain("Hello");
    expect(text).not.toContain("p{}");
    expect(text).toContain("https://a.test");
  });
});

describe("presendProblems", () => {
  it("lists what is missing", () => {
    expect(presendProblems({ subject: "", html: null, fromEmail: null, recipients: 0 })).toHaveLength(4);
  });
  it("flags empty links and automation-only merge tags", () => {
    const problems = presendProblems({
      subject: "Hi",
      html: '<a href="#">Donate</a> {{class_name}}',
      fromEmail: "news@example.test",
      recipients: 10,
    });
    expect(problems).toHaveLength(2);
  });
  it("passes a ready campaign", () => {
    expect(
      presendProblems({ subject: "Hi", html: '<a href="https://a.test">{{first_name}}</a>', fromEmail: "a@b.test", recipients: 3 }),
    ).toEqual([]);
  });
});

describe("CSV import", () => {
  it("parses quotes, commas and Windows line endings", () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"'],
    ]);
  });
  it("maps common headers, dedupes and skips bad rows", () => {
    const result = contactsFromCsv(
      "Email Address,First Name,Last Name,Tags\nA@Example.test,Ann,Lee,pottery;camp\na@example.test,Dup,,\nnot-an-email,X,,\n",
    );
    expect(result.error).toBeNull();
    expect(result.contacts).toEqual([{ email: "a@example.test", first_name: "Ann", last_name: "Lee", tags: ["pottery", "camp"] }]);
    expect(result.skipped).toBe(2);
  });
  it("needs an email column", () => {
    expect(contactsFromCsv("name\nAnn\n").error).toMatch(/email/);
  });
});

describe("Philadelphia time", () => {
  it("converts both ways across daylight saving", () => {
    expect(easternLocalToIso("2026-12-05T09:30")).toBe("2026-12-05T14:30:00.000Z");
    expect(easternLocalToIso("2027-07-04T09:30")).toBe("2027-07-04T13:30:00.000Z");
    expect(isoToEasternLocal("2027-07-04T13:30:00.000Z")).toBe("2027-07-04T09:30");
    expect(easternLocalToIso("tomorrow")).toBeNull();
  });
});

describe("Resend webhook signature", () => {
  const secret = `whsec_${Buffer.from("test-secret-key").toString("base64")}`;
  const body = '{"type":"email.opened"}';
  const sign = (id: string, timestamp: string) =>
    createHmac("sha256", Buffer.from("test-secret-key")).update(`${id}.${timestamp}.${body}`).digest("base64");

  it("accepts a valid signature", () => {
    const now = 1_800_000_000_000;
    const timestamp = String(now / 1000);
    expect(
      verifyResendSignature({ body, id: "msg_1", timestamp, signature: `v1,bad v1,${sign("msg_1", timestamp)}`, secret, now }),
    ).toBe(true);
  });
  it("rejects a changed body, a wrong secret or an old timestamp", () => {
    const now = 1_800_000_000_000;
    const timestamp = String(now / 1000);
    const signature = `v1,${sign("msg_1", timestamp)}`;
    expect(verifyResendSignature({ body: `${body} `, id: "msg_1", timestamp, signature, secret, now })).toBe(false);
    expect(verifyResendSignature({ body, id: "msg_1", timestamp, signature, secret: "whsec_b3RoZXI=", now })).toBe(false);
    expect(verifyResendSignature({ body, id: "msg_1", timestamp, signature, secret, now: now + 10 * 60000 })).toBe(false);
  });
});
