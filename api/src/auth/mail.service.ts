import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;
  private readonly from: string;

  constructor(private readonly config: ConfigService) {
    this.from =
      this.config.get<string>('MAIL_FROM') ??
      '"TimeGate" <no-reply@timegatehr.app>';

    const host = this.config.get<string>('MAIL_HOST');
    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port: Number(this.config.get<string>('MAIL_PORT') ?? '587'),
        secure: this.config.get<string>('MAIL_SECURE') === 'true',
        auth: {
          user: this.config.get<string>('MAIL_USER'),
          pass: this.config.get<string>('MAIL_PASS'),
        },
      });
      this.logger.log(
        `MailService ready (smtp://${this.config.get('MAIL_USER')}@${host})`,
      );
    } else {
      this.logger.warn(
        '[mail:dev] MAIL_HOST not set — OTP codes will be logged to this console instead of being emailed. Set MAIL_HOST/MAIL_USER/MAIL_PASS/MAIL_FROM in .env to enable real SMTP.',
      );
    }
  }

  /** Send a 6-digit OTP code for password reset. Falls back to logger in dev. */
  async sendOtpEmail(params: {
    to: string;
    code: string;
    expiresInMinutes: number;
  }): Promise<void> {
    const { to, code, expiresInMinutes } = params;
    const subject = 'TimeGate — Réinitialisation de votre mot de passe';
    const text =
      `Bonjour,\n\n` +
      `Vous avez demandé la réinitialisation de votre mot de passe TimeGate.\n\n` +
      `Votre code de vérification : ${code}\n\n` +
      `Ce code expire dans ${expiresInMinutes} minutes.\n\n` +
      `Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet e-mail.\n\n` +
      `— L'équipe TimeGate`;
    const html =
      `<p>Bonjour,</p>` +
      `<p>Vous avez demandé la réinitialisation de votre mot de passe TimeGate.</p>` +
      `<p style="font-size:24px;font-weight:700;letter-spacing:4px;margin:24px 0;">${code}</p>` +
      `<p>Ce code expire dans <strong>${expiresInMinutes} minutes</strong>.</p>` +
      `<p>Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet e-mail.</p>` +
      `<p>— L'équipe TimeGate</p>`;

    if (!this.transporter) {
      this.logger.warn(`[mail:dev] OTP for ${to} → ${code} (expires in ${expiresInMinutes} min)`);
      return;
    }
    await this.transporter.sendMail({ from: this.from, to, subject, text, html });
  }

  /** Invitation au tableau de bord. Faux si aucun service d'envoi n'est réglé. */
  async sendInvitation(params: {
    to: string;
    companyName: string;
    roleLabel: string;
    url: string;
    validDays: number;
  }): Promise<boolean> {
    const { to, companyName, roleLabel, url, validDays } = params;
    if (!this.transporter) {
      this.logger.warn(`[mail:dev] Invitation for ${to} not sent: MAIL_HOST not set`);
      return false;
    }
    const company = companyName.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
    const ignore = 'Si vous ne connaissez pas cette entreprise, ignorez cet e-mail : aucun compte ne sera créé.';
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject: `${companyName} vous invite sur TimeGate`,
      text:
        `Bonjour,\n\n` +
        `${companyName} vous invite sur TimeGate comme ${roleLabel}.\n\n` +
        `Choisissez votre mot de passe pour ouvrir votre compte :\n${url}\n\n` +
        `Ce lien est personnel et valable ${validDays} jours.\n\n${ignore}\n\n— L'équipe TimeGate`,
      html:
        `<p>Bonjour,</p>` +
        `<p><strong>${company}</strong> vous invite sur TimeGate comme ${roleLabel}.</p>` +
        `<p style="margin:24px 0;"><a href="${url}" style="background:#1570ef;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;">Ouvrir mon compte</a></p>` +
        `<p>Ce lien est personnel et valable <strong>${validDays} jours</strong>.</p>` +
        `<p>${ignore}</p>` +
        `<p>— L'équipe TimeGate</p>`,
    });
    return true;
  }

  async sendPasswordChangedEmail(params: { to: string }): Promise<void> {
    const { to } = params;
    const subject = 'TimeGate — Votre mot de passe a été modifié';
    const text =
      `Bonjour,\n\n` +
      `Votre mot de passe TimeGate a été modifié avec succès.\n\n` +
      `Si vous n'êtes pas à l'origine de cette modification, contactez immédiatement votre administrateur.\n\n` +
      `— L'équipe TimeGate`;
    const html =
      `<p>Bonjour,</p>` +
      `<p>Votre mot de passe TimeGate a été modifié avec succès.</p>` +
      `<p>Si vous n'êtes pas à l'origine de cette modification, contactez immédiatement votre administrateur.</p>` +
      `<p>— L'équipe TimeGate</p>`;

    if (!this.transporter) {
      this.logger.log(`[mail:dev] password-changed notification for ${to}`);
      return;
    }
    await this.transporter.sendMail({ from: this.from, to, subject, text, html });
  }

  async sendWeeklyAnomalyReport(params: {
    to: string[];
    companyName: string;
    periodLabel: string;
    lines: string[];
    dashboardUrl?: string;
  }): Promise<void> {
    const { to, companyName, periodLabel, lines, dashboardUrl } = params;
    if (to.length === 0) return;

    const subject = `TimeGate — Rapport anomalies (${periodLabel})`;
    const bodyLines = lines.map((l) => `• ${l}`).join('\n');
    const text =
      `Bonjour,\n\n` +
      `Rapport hebdomadaire des anomalies de présence pour ${companyName} (${periodLabel}).\n\n` +
      `${bodyLines}\n\n` +
      (dashboardUrl ? `À traiter : ${dashboardUrl}\n\n` : '') +
      `— TimeGate`;

    const listHtml = lines.map((l) => `<li>${l}</li>`).join('');
    const html =
      `<p>Bonjour,</p>` +
      `<p>Rapport hebdomadaire des anomalies de présence pour <strong>${companyName}</strong> (${periodLabel}).</p>` +
      `<ul>${listHtml}</ul>` +
      (dashboardUrl
        ? `<p><a href="${dashboardUrl}">Ouvrir la liste à traiter</a></p>`
        : '') +
      `<p>— TimeGate</p>`;

    if (!this.transporter) {
      this.logger.warn(
        `[mail:dev] Weekly anomaly report for ${companyName} → ${to.join(', ')}\n${text}`,
      );
      return;
    }

    await this.transporter.sendMail({
      from: this.from,
      to: to.join(', '),
      subject,
      text,
      html,
    });
  }
}
