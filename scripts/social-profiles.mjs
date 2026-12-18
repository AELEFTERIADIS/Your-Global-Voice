// Verified public profile; keep the canonical URL free of share/tracking parameters.
export const facebookPageUrl = 'https://www.facebook.com/people/Your-Global-Voice-Inc/61565778235381/';
export const instagramProfileUrl = 'https://www.instagram.com/yourglobalvoice/';

export function renderFacebookLink(icon, className = '') {
  return `<a${className ? ` class="${className}"` : ''} href="${facebookPageUrl}" target="_blank" rel="noopener noreferrer" aria-label="Facebook (opens in a new tab)" title="Facebook">${icon}</a>`;
}

export function renderInstagramLink(icon, className = '') {
  return `<a${className ? ` class="${className}"` : ''} href="${instagramProfileUrl}" target="_blank" rel="noopener noreferrer" aria-label="Instagram (opens in a new tab)" title="Instagram">${icon}</a>`;
}

export const tiktokProfileUrl = 'https://www.tiktok.com/@yourglobalvoice';
export function renderTikTokLink(icon, className = '') {
  return `<a${className ? ` class="${className}"` : ''} href="${tiktokProfileUrl}" target="_blank" rel="noopener noreferrer" aria-label="TikTok (opens in a new tab)" title="TikTok">${icon}</a>`;
}

export const xProfileUrl = 'https://x.com/YGV_org';
export function renderXLink(icon, className = '') {
  return `<a${className ? ` class="${className}"` : ''} href="${xProfileUrl}" target="_blank" rel="noopener noreferrer" aria-label="X (opens in a new tab)" title="X">${icon}</a>`;
}
