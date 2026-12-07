'use strict';
/**
 * Danh mục dịch vụ hỗ trợ, chia nhóm: chat (Nhắn tin), seller (Bán hàng), work (Công việc & mạng xã hội), other.
 * - url: trang mở mặc định của dịch vụ.
 * - color: màu avatar khi chưa lấy được favicon.
 * - popupHosts: domain thuộc dịch vụ — được mở popup trong app, được xin quyền camera/micro/thông báo.
 * - strictNavigation: chặn khung tài khoản tự chuyển sang domain lạ (mở bằng trình duyệt thay vì trong app).
 *   Tắt cho dịch vụ đăng nhập qua SSO công ty / nhiều domain (Slack, Teams, Outlook, sàn TMĐT, trang tuỳ chỉnh).
 * - beta: nhóm mới, chưa thử kỹ badge/thông báo.
 */
const GOOGLE = ['google.com', 'youtube.com'];
const FACEBOOK = ['facebook.com', 'messenger.com'];
const ZALO = ['zalo.me', 'zaloapp.com', 'zadn.vn'];
const MICROSOFT = ['live.com', 'outlook.com', 'office.com', 'office365.com', 'microsoft.com', 'microsoftonline.com'];

const svc = (id, name, url, color, category, strictNavigation, popupHosts, extra = {}) => ({
  id, name, url, color, category, strictNavigation, popupHosts, beta: category === 'seller' || category === 'work', ...extra
});

const SERVICES = [
  svc('zalo', 'Zalo', 'https://chat.zalo.me/', '#0068ff', 'chat', true, ZALO),
  svc('messenger', 'Messenger', 'https://www.facebook.com/messages/', '#0084ff', 'chat', true, FACEBOOK),
  svc('whatsapp', 'WhatsApp', 'https://web.whatsapp.com/', '#25d366', 'chat', true, ['whatsapp.com']),
  svc('telegram', 'Telegram', 'https://web.telegram.org/a/', '#2aabee', 'chat', true, ['telegram.org']),
  svc('discord', 'Discord', 'https://discord.com/app', '#5865f2', 'chat', true, ['discord.com', 'discordapp.com']),
  svc('instagram', 'Instagram', 'https://www.instagram.com/direct/inbox/', '#e1306c', 'chat', true, ['instagram.com', 'facebook.com']),

  svc('shopee-seller', 'Shopee Kênh Người Bán', 'https://banhang.shopee.vn/', '#ee4d2d', 'seller', false, ['shopee.vn', 'shopee.com', 'shopee.com.vn']),
  svc('tiktok-shop', 'TikTok Shop', 'https://seller-vn.tiktok.com/', '#fe2c55', 'seller', false, ['tiktok.com', 'tiktokshop.com', 'tiktokglobalshop.com']),
  svc('lazada-seller', 'Lazada Seller Center', 'https://sellercenter.lazada.vn/', '#0f146d', 'seller', false, ['lazada.vn', 'lazada.com', 'alibaba.com']),
  svc('zalo-oa', 'Zalo OA', 'https://oa.zalo.me/', '#0068ff', 'seller', true, ZALO),
  svc('pancake', 'Pancake', 'https://pancake.vn/', '#f97316', 'seller', false, ['pancake.vn', 'pages.fm', 'pancake.ph', ...FACEBOOK]),
  svc('meta-business', 'Meta Business Suite', 'https://business.facebook.com/latest/inbox', '#0866ff', 'seller', true, [...FACEBOOK, 'instagram.com']),

  svc('gmail', 'Gmail', 'https://mail.google.com/mail/u/0/', '#ea4335', 'work', true, GOOGLE, { beta: false }),
  svc('google-chat', 'Google Chat', 'https://mail.google.com/chat/u/0/', '#00ac47', 'work', true, GOOGLE),
  svc('google-calendar', 'Lịch Google', 'https://calendar.google.com/calendar/u/0/r', '#4285f4', 'work', true, GOOGLE),
  svc('outlook', 'Outlook', 'https://outlook.live.com/mail/', '#0078d4', 'work', false, MICROSOFT),
  svc('slack', 'Slack', 'https://app.slack.com/client', '#4a154b', 'work', false, ['slack.com']),
  svc('teams', 'Microsoft Teams', 'https://teams.microsoft.com/', '#5b5fc7', 'work', false, ['teams.microsoft.com', 'teams.live.com', ...MICROSOFT]),
  svc('lark', 'Lark', 'https://www.larksuite.com/messenger/', '#3370ff', 'work', false, ['larksuite.com', 'larkoffice.com', 'feishu.cn']),
  svc('facebook', 'Facebook', 'https://www.facebook.com/', '#1877f2', 'work', true, FACEBOOK),
  svc('threads', 'Threads', 'https://www.threads.com/', '#101010', 'work', true, ['threads.com', 'threads.net', 'instagram.com', 'facebook.com']),
  svc('x', 'X', 'https://x.com/home', '#0f1419', 'work', true, ['x.com', 'twitter.com']),
  svc('linkedin', 'LinkedIn', 'https://www.linkedin.com/messaging/', '#0a66c2', 'work', true, ['linkedin.com']),
  svc('youtube', 'YouTube', 'https://www.youtube.com/', '#ff0000', 'work', true, GOOGLE),
  svc('tiktok', 'TikTok', 'https://www.tiktok.com/messages', '#fe2c55', 'work', true, ['tiktok.com']),

  svc('custom', 'Trang tuỳ chỉnh', '', '#6b7280', 'other', false, [])
];

const CATEGORIES = [
  { id: 'chat', name: 'Nhắn tin' },
  { id: 'seller', name: 'Bán hàng' },
  { id: 'work', name: 'Công việc và mạng xã hội' },
  { id: 'other', name: 'Khác' }
];

/** Trang đăng nhập dùng chung (Google, Apple, Microsoft): luôn mở trong app để "Đăng nhập bằng…" hoạt động. */
const IDENTITY_PROVIDER_HOSTS = ['accounts.google.com', 'accounts.youtube.com', 'appleid.apple.com', 'login.microsoftonline.com', 'login.live.com'];

const CUSTOM_SERVICE = SERVICES[SERVICES.length - 1];

/** Lấy dịch vụ theo id; id lạ → coi như trang tuỳ chỉnh. */
function getService(id) {
  return SERVICES.find((service) => service.id === id) || CUSTOM_SERVICE;
}

/** hostname khớp domain hoặc subdomain của một trong các domain cho phép. */
function hostMatches(hostname, domains) {
  return domains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
}

/** Domain thuộc về một tài khoản: popupHosts của dịch vụ + domain của URL mở đầu (trang tuỳ chỉnh). */
function accountHosts(account) {
  const service = getService(account.serviceId);
  const hosts = [...service.popupHosts];
  const base = account.url || service.url;
  try {
    if (base) hosts.push(new URL(base).hostname.replace(/^www\./, ''));
  } catch { /* URL lỗi: bỏ qua */ }
  return hosts;
}

/** URL http(s) có host thuộc danh sách cho phép. */
function urlMatchesHosts(url, hosts) {
  try {
    const { protocol, hostname } = new URL(url);
    return (protocol === 'https:' || protocol === 'http:') && hostMatches(hostname, hosts);
  } catch {
    return false;
  }
}

module.exports = { SERVICES, CATEGORIES, IDENTITY_PROVIDER_HOSTS, getService, hostMatches, accountHosts, urlMatchesHosts };
