import { test } from "node:test";
import assert from "node:assert/strict";
import nodemailer from "nodemailer";
import { notifyByEmail, defaultNotificationEmail } from "../lib/email.ts";

test("Gmail delivery is independent, deduplicated, private and non-throwing", async () => {
  const original = nodemailer.createTransport;
  const env = { ...process.env };
  try {
    process.env.EMAIL_ENABLED = "false";
    assert.equal(
      await notifyByEmail(["admin@example.com"], "https://dhaga.example/staff"),
      "unavailable",
    );
    assert.equal(defaultNotificationEmail(), "faheem_siddiqi@yahoo.com");
    process.env.EMAIL_ENABLED = "true";
    process.env.GMAIL_USER = "sender@gmail.com";
    process.env.GMAIL_APP_PASSWORD = "test-app-password";
    const sent = [];
    let closed = 0;
    nodemailer.createTransport = (options) => {
      assert.equal(options.service, "gmail");
      assert.equal(options.disableUrlAccess, true);
      return {
        sendMail: async (mail) => {
          sent.push(mail);
          return { accepted: [mail.to], rejected: [] };
        },
        close: () => closed++,
      };
    };
    assert.equal(
      await notifyByEmail(
        ["admin@example.com", "ADMIN@example.com"],
        "https://dhaga.example/staff",
      ),
      "sent",
    );
    assert.equal(sent.length, 1);
    assert.equal(sent[0].from.address, "sender@gmail.com");
    assert.ok(!sent[0].text.includes("test-app-password"));
    assert.equal(closed, 1);
    for (const code of [
      "EAUTH",
      "ETIMEDOUT",
      "EDNS",
      "EENVELOPE",
      "quota exceeded",
    ]) {
      nodemailer.createTransport = () => ({
        sendMail: async () => {
          throw Error(code);
        },
        close() {},
      });
      assert.equal(
        await notifyByEmail(
          ["admin@example.com"],
          "https://dhaga.example/staff",
        ),
        "failed",
      );
    }
    assert.equal(
      await notifyByEmail(["invalid"], "https://dhaga.example/staff"),
      "failed",
    );
  } finally {
    nodemailer.createTransport = original;
    process.env = env;
  }
});

test("shared sender validates input and checks SMTP without sending", async () => {
  const { sendEmail, verifyEmailConnection } = await import("../lib/email.ts");
  const original = nodemailer.createTransport;
  const env = { ...process.env };
  try {
    process.env.EMAIL_ENABLED = "true";
    process.env.GMAIL_USER = "sender@gmail.com";
    process.env.GMAIL_APP_PASSWORD = "test-app-password";
    const sent = [];
    let closed = 0;
    let verified = 0;
    nodemailer.createTransport = () => ({
      sendMail: async (mail) => {
        sent.push(mail);
        return { accepted: [mail.to], rejected: [] };
      },
      verify: async () => { verified++; return true; },
      close: () => { closed++; },
    });
    assert.equal(await sendEmail({
      to: ["one@example.com", "two@example.com"],
      subject: "Custom subject",
      text: "Plain text",
      html: "<p>Plain text</p>",
      replyTo: "reply@example.com",
    }), "sent");
    assert.equal(sent.length, 2);
    assert.equal(sent[0].subject, "Custom subject");
    assert.equal(sent[0].replyTo, "reply@example.com");
    assert.equal(sent[0].html, "<p>Plain text</p>");
    assert.equal(await verifyEmailConnection(), "ready");
    assert.equal(verified, 1);
    assert.equal(sent.length, 2);
    assert.equal(closed, 2);
    assert.equal(await sendEmail({ to: "one@example.com", subject: "Bad\r\nBcc: other@example.com", text: "test" }), "failed");
    assert.equal(sent.length, 2);
    nodemailer.createTransport = () => ({
      sendMail: async () => ({ accepted: [], rejected: ["one@example.com"] }),
      verify: async () => { throw Error("EAUTH"); },
      close() {},
    });
    assert.equal(await sendEmail({ to: "one@example.com", subject: "Test", text: "Test" }), "failed");
    assert.equal(await verifyEmailConnection(), "failed");
    process.env.EMAIL_ENABLED = "false";
    assert.equal(await verifyEmailConnection(), "unavailable");
  } finally {
    nodemailer.createTransport = original;
    process.env = env;
  }
});
