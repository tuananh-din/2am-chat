'use strict';
/**
 * Quyền cho phiên của từng tài khoản: thông báo, camera/micro (gọi điện), ghi clipboard, toàn màn hình —
 * và chỉ khi trang/khung yêu cầu thuộc domain của tài khoản (iframe quảng cáo, trang lạ bị từ chối).
 * Các quyền khác (vị trí, MIDI, đọc clipboard...) luôn bị từ chối.
 */
const { systemPreferences } = require('electron');
const { urlMatchesHosts } = require('./services-catalog');

const ALLOWED_PERMISSIONS = new Set(['notifications', 'media', 'clipboard-sanitized-write', 'fullscreen', 'pointerLock', 'mediaKeySystem']);
const configuredSessions = new WeakSet();

/** macOS: xin quyền camera/micro của hệ điều hành trước khi cho trang dùng. */
function askMacMediaAccess(mediaTypes) {
  const requests = (mediaTypes || []).map((type) => systemPreferences.askForMediaAccess(type === 'video' ? 'camera' : 'microphone'));
  return Promise.all(requests).then((results) => results.every(Boolean));
}

/**
 * @param {Electron.Session} ses phiên của tài khoản
 * @param {string[]} hosts domain thuộc tài khoản
 */
function configureSession(ses, hosts) {
  if (configuredSessions.has(ses)) return;
  configuredSessions.add(ses);

  ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const requestingUrl = (details && details.requestingUrl) || (webContents && webContents.getURL()) || '';
    if (!ALLOWED_PERMISSIONS.has(permission) || !urlMatchesHosts(requestingUrl, hosts)) return callback(false);
    if (permission === 'media' && process.platform === 'darwin') {
      askMacMediaAccess(details && details.mediaTypes).then(callback).catch(() => callback(false));
      return undefined;
    }
    return callback(true);
  });

  ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => (
    ALLOWED_PERMISSIONS.has(permission) && urlMatchesHosts(requestingOrigin, hosts)
  ));
}

module.exports = { configureSession };
