import nodemailer, { type Transporter } from "nodemailer";

// Emails are sent through any SMTP service (Gmail app password, Brevo, Mailtrap, ...).
// In server/.env set: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM.
// Without SMTP_HOST, outside production, the email is printed in the server terminal instead.
let transport: Transporter | null = null;

function getTransport(): Transporter | null {
  if (!process.env.SMTP_HOST) return null;
  if (!transport) {
    const port = Number(process.env.SMTP_PORT) || 587;
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  }
  return transport;
}

async function sendMail(to: string, subject: string, text: string, html: string): Promise<void> {
  const smtp = getTransport();
  if (!smtp) {
    if (process.env.NODE_ENV === "production") throw new Error("SMTP is not configured");
    console.log(`\n--- DEV EMAIL (SMTP not configured) ---\nTo: ${to}\nSubject: ${subject}\n${text}\n---------------------------------------\n`);
    return;
  }
  await smtp.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text, html });
}

function template(title: string, intro: string, code: string, minutes: number): { text: string; html: string } {
  const text = `${title}\n\n${intro}\n\nYour code: ${code}\n\nIt expires in ${minutes} minutes. If you didn't ask for this, you can ignore this email.`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:420px;margin:0 auto;padding:24px;color:#0B1422">
  <h2 style="margin:0 0 12px">${title}</h2>
  <p style="margin:0 0 20px;color:#44546a">${intro}</p>
  <div style="font-size:34px;letter-spacing:10px;font-weight:bold;background:#EEF3FA;border-radius:12px;padding:16px;text-align:center">${code}</div>
  <p style="margin:20px 0 0;color:#6b7a90;font-size:13px">It expires in ${minutes} minutes. If you didn't ask for this, you can ignore this email.</p>
</div>`;
  return { text, html };
}

export async function sendVerificationEmail(to: string, code: string): Promise<void> {
  const { text, html } = template("Verify your Repsy email", "Enter this code in the app to finish setting up your account.", code, 15);
  await sendMail(to, "Your Repsy verification code", text, html);
}

export async function sendChangeEmailCode(to: string, code: string): Promise<void> {
  const { text, html } = template("Confirm your new Repsy email", "Enter this code in the app to move your account to this email address.", code, 15);
  await sendMail(to, "Your Repsy email change code", text, html);
}

export async function sendPasswordResetEmail(to: string, code: string): Promise<void> {
  const { text, html } = template("Reset your Repsy password", "Enter this code in the app to choose a new password.", code, 15);
  await sendMail(to, "Your Repsy password reset code", text, html);
}