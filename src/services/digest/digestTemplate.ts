import { BRAND } from '../../brand';
import { PRIVACY_POLICY_URL } from '../../constants';
import { AI_TEXT } from '../../utils/aiLabels';
import type { Digest } from './digestContent';

/** Turns a digest into an email. Tables and inline styles only, and no images, so nothing tracks opens. */

export interface EmailContent { subject: string; html: string; text: string }

export const escapeHtml = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const FONT = 'font-family:Inter,Arial,Helvetica,sans-serif';
const row = (html: string, style = '') =>
  `<tr><td style="padding:22px 24px;border-bottom:1px solid #e8e9eb;${FONT};font-size:16px;line-height:1.5;color:#17181c;${style}">${html}</td></tr>`;
const h2 = (s: string) => `<h1 style="margin:0;font-size:26px;line-height:1.2">${s}</h1>`;
const h3 = (s: string) => `<h2 style="margin:0 0 8px;font-size:19px;line-height:1.2">${s}</h2>`;
const p = (s: string) => `<p style="margin:8px 0 0">${s}</p>`;
const button = (url: string, label: string) =>
  `<a href="${escapeHtml(url)}" style="display:inline-block;margin-top:16px;padding:12px 22px;border-radius:12px;background:#17181c;color:#ffffff;font-weight:bold;text-decoration:none">${label}</a>`;
const link = (url: string, label: string) => `<a href="${escapeHtml(url)}" style="color:#17181c">${label}</a>`;

function shell(title: string, preview: string, right: string, rows: string, footer: string) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#ececee"><div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ececee"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:600px;background:#ffffff">
<tr><td bgcolor="#17181c" style="padding:16px 24px;background:#17181c;${FONT}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="${FONT};font-size:20px;font-weight:bold;color:#ffffff">${escapeHtml(BRAND.name)}<span style="color:#fc5200">.</span></td><td align="right" style="${FONT};font-size:14px;color:#c9cad0">${escapeHtml(right)}</td></tr></table></td></tr>
${rows}
<tr><td style="padding:20px 24px;${FONT};font-size:13px;line-height:1.5;color:#55575f">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}

const imprint = (address: string) =>
  `Lytform LLC, ${address}. Operates ${BRAND.name}, a meal-planning app for runners and triathletes. Contact: lytform.apps@gmail.com`;

export function renderDigest(d: Digest, links: { stop: string }, address: string): EmailContent {
  const settings = `${BRAND.url}/?open=weekly-email`;
  const recipeUrl = d.recipe ? `${BRAND.url}/?recipe=${encodeURIComponent(d.recipe.id)}` : BRAND.url;
  const e = escapeHtml;

  const week = d.days.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="3" style="margin-top:16px;table-layout:fixed"><tr>${d.days.map(x =>
        `<td align="center" style="${FONT};font-size:13px;color:#17181c">${x.label}<div style="height:40px;line-height:40px;margin:4px 0;border-radius:8px;background:${x.cooked ? '#fc5200' : '#ececee'};font-size:10px;font-weight:bold;color:#17181c">${x.cooked ? 'Cooked' : '&nbsp;'}</div>${x.training || '&nbsp;'}</td>`).join('')}</tr></table>`
    : '';
  const rows = [
    row(h2(e(d.headline)) + (d.intro ? p(e(d.intro)) : '') + week),
    d.kitchen && row(h3('From your week') + p(e(d.kitchen))),
    d.useFirst.length && row(h3('Use these first') +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${d.useFirst.map(u =>
        `<tr><td style="padding:9px 0;border-top:1px solid #e8e9eb;${FONT};font-size:16px">${e(u.name)}</td><td align="right" style="padding:9px 0;border-top:1px solid #e8e9eb;${FONT};font-size:16px;color:#55575f">${e(u.by)}</td></tr>`).join('')}</table>`),
    d.recipe
      ? row(h3(e([d.recipe.name, d.recipe.time].filter(Boolean).join(', '))) + p(e(d.recipe.why)) +
          (d.recipe.ai ? p(`<span style="font-size:14px"><b>${AI_TEXT.recipe}.</b> ${AI_TEXT.recipeDetails}</span>`) : '') +
          button(recipeUrl, 'Open this recipe'), 'background:#fff1ea')
      : row(button(BRAND.url, `Open ${BRAND.name}`), 'padding-top:6px'),
    d.race && row(e(d.race)),
  ].filter(Boolean).join('\n');

  const general = 'Meal ideas are general suggestions, not medical or nutrition advice. Always check the ingredients for allergies.';
  const footer = [
    `You get this because you asked for the weekly email in ${BRAND.name}. ${link(links.stop, 'Stop these emails')} or ${link(settings, 'change settings')}.`,
    general,
    `${e(imprint(address))}. ${link(PRIVACY_POLICY_URL, 'Privacy policy')}`,
  ].map(s => `<p style="margin:0 0 8px">${s}</p>`).join('');

  const text = [
    `${BRAND.name}, ${d.period}\n`, d.headline, d.intro,
    d.days.length ? '\n' + d.days.map(x => `${x.label}: ${[x.training, x.cooked && 'cooked'].filter(Boolean).join(', ') || '-'}`).join('\n') : '',
    d.kitchen && `\n${d.kitchen}`,
    d.useFirst.length ? '\nUse these first\n' + d.useFirst.map(u => `- ${u.name} (${u.by})`).join('\n') : '',
    d.recipe ? `\n${[d.recipe.name, d.recipe.time].filter(Boolean).join(', ')}\n${d.recipe.why}${d.recipe.ai ? `\n${AI_TEXT.recipe}. ${AI_TEXT.recipeDetails}` : ''}\nOpen this recipe: ${recipeUrl}` : `\nOpen ${BRAND.name}: ${BRAND.url}`,
    d.race && `\n${d.race}`,
    `\n--\nYou get this because you asked for the weekly email in ${BRAND.name}.\nStop these emails: ${links.stop}\nChange settings: ${settings}\n${general}\n${imprint(address)}\nPrivacy policy: ${PRIVACY_POLICY_URL}`,
  ].filter(Boolean).join('\n');

  return { subject: d.subject, html: shell(d.subject, d.preview, d.period, rows, footer), text };
}

/** Must stay neutral: a confirmation email may not contain any advertising. */
export function renderConfirmation(confirmUrl: string, address: string): EmailContent {
  const subject = `Confirm your weekly email from ${BRAND.name}`;
  const ask = `You asked for the weekly email in ${BRAND.name}. It starts only after you confirm.`;
  const ignore = "If you didn't ask for it, ignore this message and nothing will be sent. The link works for 7 days.";
  return {
    subject,
    html: shell(subject, ask, '', row(h2('Please confirm') + p(ask) + button(confirmUrl, 'Confirm') + p(ignore)), `<p style="margin:0">${escapeHtml(imprint(address))}</p>`),
    text: `${ask}\n\nConfirm: ${confirmUrl}\n\n${ignore}\n\n${imprint(address)}`,
  };
}

/** Small page for the links in the emails; it must work without signing in. */
export function renderPage(title: string, body: string, form?: { action: string; token: string; label: string; auto?: boolean }): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;background:#17181c;color:#f2f2f3;${FONT};line-height:1.5"><main style="max-width:420px;margin:15vh auto 0;padding:0 20px"><p style="font-weight:bold;font-size:20px">${escapeHtml(BRAND.name)}</p><h1 style="font-size:28px;line-height:1.2">${escapeHtml(title)}</h1><p>${escapeHtml(body)}</p>
${form ? `<form id="f" method="post" action="${form.action}"><input type="hidden" name="token" value="${escapeHtml(form.token)}"><button style="min-height:48px;padding:0 24px;border:0;border-radius:12px;background:#fc5200;color:#17181c;font:bold 16px Arial,sans-serif;cursor:pointer">${escapeHtml(form.label)}</button></form>${form.auto ? '<script>document.getElementById("f").submit()</script>' : ''}` : `<p><a style="color:#ff7a3d" href="${BRAND.url}">Open ${escapeHtml(BRAND.name)}</a></p>`}</main></body></html>`;
}
