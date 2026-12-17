// Verified public profile; keep the canonical URL free of share/tracking parameters.
export const facebookPageUrl = 'https://www.facebook.com/people/Your-Global-Voice-Inc/61565778235381/';

export function renderFacebookLink(icon, className = '') {
  return `<a${className ? ` class="${className}"` : ''} href="${facebookPageUrl}" target="_blank" rel="noopener noreferrer" aria-label="Facebook (opens in a new tab)" title="Facebook">${icon}</a>`;
}
