'use strict';
/**
 * Sinh toàn bộ icon thương hiệu 2AM Chat từ một nguồn SVG duy nhất (chạy bằng Electron để vẽ SVG ra PNG):
 *   ./node_modules/.bin/electron scripts/generate-brand-icons.js
 * Logo: bong bóng chat tròn màu vàng đèn như mặt đồng hồ chỉ 2 giờ, trên nền xanh đêm có sao.
 * Kết quả:
 *   build/icon.png            1024  icon app macOS (khung 824 có lề theo lưới Apple) — electron-builder tự đổi sang .icns
 *   build/icon-win.png        512   icon app Windows (tràn khung) — electron-builder tự đổi sang .ico
 *   src/assets/app-icon.png   512   icon Dock khi chạy dev (npm start)
 *   src/assets/brand-mark.svg       logo dùng trong giao diện (tràn khung)
 *   src/assets/trayTemplate.png / @2x   thanh menu macOS (đen + alpha, hệ thống tự đổi màu)
 *   src/assets/tray-color.png / @2x     khay Windows
 */
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const ROOT = path.join(__dirname, '..');
const NAVY = '#12173A';

// Bong bóng tròn tâm (500,520) bán kính 230, đuôi chĩa xuống góc trái.
const BUBBLE = 'M421.3 736.1 A230 230 0 1 0 300.8 635 Q305 730 266 794 Q362 778 421.3 736.1 Z';
// Kim phút chỉ 12, kim giờ chỉ 2 (60° từ 12 giờ).
const HANDS = '<line x1="500" y1="520" x2="500" y2="372"/><line x1="500" y1="520" x2="586.6" y2="470"/>';
const sparkle = (x, y, s) => {
  const k = s * 0.16;
  return `M${x} ${y - s} C${x + k} ${y - k} ${x + k} ${y - k} ${x + s} ${y} C${x + k} ${y + k} ${x + k} ${y + k} ${x} ${y + s} `
    + `C${x - k} ${y + k} ${x - k} ${y + k} ${x - s} ${y} C${x - k} ${y - k} ${x - k} ${y - k} ${x} ${y - s} Z`;
};

/** Icon đầy đủ trên khung 1024; viewBox quyết định có lề (macOS) hay tràn khung (Windows, giao diện). */
function iconSvg(viewBox) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">
  <defs>
    <linearGradient id="night" x1="0.2" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#232B6B"/><stop offset="1" stop-color="#0C1030"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#FFB938" stop-opacity="0.26"/><stop offset="1" stop-color="#FFB938" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="lamp" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFD978"/><stop offset="1" stop-color="#FFA928"/>
    </linearGradient>
  </defs>
  <rect x="100" y="100" width="824" height="824" rx="186" fill="url(#night)"/>
  <circle cx="500" cy="530" r="350" fill="url(#glow)"/>
  <path d="${BUBBLE}" fill="url(#lamp)"/>
  <g stroke="${NAVY}" stroke-width="44" stroke-linecap="round">${HANDS}</g>
  <circle cx="500" cy="520" r="30" fill="${NAVY}"/>
  <path d="${sparkle(752, 252, 48)}" fill="#FFE7A8"/>
  <path d="${sparkle(828, 356, 22)}" fill="#FFE7A8" opacity="0.85"/>
  <circle cx="676" cy="214" r="10" fill="#FFE7A8" opacity="0.7"/>
</svg>`;
}

/** Hình đen cho thanh menu macOS: bong bóng đặc, kim đồng hồ khoét rỗng. */
const TRAY_TEMPLATE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="236 280 540 540">
  <defs><mask id="cut" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
    <rect width="1024" height="1024" fill="#fff"/>
    <g stroke="#000" stroke-width="58" stroke-linecap="round">${HANDS}</g><circle cx="500" cy="520" r="34" fill="#000"/>
  </mask></defs>
  <path d="${BUBBLE}" fill="#000" mask="url(#cut)"/>
</svg>`;

const MAC_ICON = iconSvg('0 0 1024 1024');
const FULL_BLEED = iconSvg('100 100 824 824');

const JOBS = [
  { svg: MAC_ICON, size: 1024, out: 'build/icon.png' },
  { svg: FULL_BLEED, size: 512, out: 'build/icon-win.png' },
  { svg: MAC_ICON, size: 512, out: 'src/assets/app-icon.png' },
  { svg: TRAY_TEMPLATE, size: 16, out: 'src/assets/trayTemplate.png' },
  { svg: TRAY_TEMPLATE, size: 32, out: 'src/assets/trayTemplate@2x.png' },
  { svg: FULL_BLEED, size: 16, out: 'src/assets/tray-color.png' },
  { svg: FULL_BLEED, size: 32, out: 'src/assets/tray-color@2x.png' }
];

/** Chạy trong trang: vẽ SVG ra canvas đúng kích thước (vẽ vector trực tiếp, không thu nhỏ ảnh lớn). */
function rasterize(svg, size) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      canvas.getContext('2d').drawImage(img, 0, 0, size, size);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Không đọc được SVG'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

const withSize = (svg, size) => svg.replace('<svg ', `<svg width="${size}" height="${size}" `);

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
  try {
    await win.loadURL('data:text/html;charset=utf-8,<!DOCTYPE html><html><body></body></html>');
    fs.writeFileSync(path.join(ROOT, 'src/assets/brand-mark.svg'), `${FULL_BLEED}\n`);
    for (const job of JOBS) {
      const svg = JSON.stringify(withSize(job.svg, job.size));
      const dataUrl = await win.webContents.executeJavaScript(`(${rasterize.toString()})(${svg}, ${job.size})`);
      const file = path.join(ROOT, job.out);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
      console.log(`[icon] ${job.out} ${job.size}px`);
    }
  } catch (err) {
    console.error('[icon] Lỗi:', err.message);
    process.exitCode = 1;
  } finally {
    app.quit();
  }
});
