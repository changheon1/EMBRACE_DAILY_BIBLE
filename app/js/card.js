// 공유용 이미지 (1080 x 1350)
import { LOGO_PATH } from './dom.js';

const FONT = '"DM Sans", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';

const HEAD = `"Bricolage Grotesque", ${FONT}`;
export async function loadFonts() {
  if (!document.fonts) return;
  const wait = new Promise((r) => setTimeout(r, 2000)); // 글꼴이 늦으면 기본 글꼴로 그림
  await Promise.race([wait, Promise.allSettled(['700 40px "Bricolage Grotesque"', '400 40px "DM Sans"', '700 40px "DM Sans"'].map((f) => document.fonts.load(f)))]);
}

// 교회 웹사이트 첫 화면 같은 숲색 그라데이션
function backdrop(ctx, w, h) {
  ctx.fillStyle = '#0c2212';
  ctx.fillRect(0, 0, w, h);
  for (const [x, y, r, color] of [[0.15, -0.05, 0.75, '92,116,34'], [0.95, 0.12, 0.6, '60,92,34'], [0.78, 1.05, 0.6, '186,122,88'], [0.1, 1.05, 0.5, '112,118,30']]) {
    const g = ctx.createRadialGradient(x * w, y * h, 0, x * w, y * h, r * h);
    [[0, 0.85], [0.35, 0.45], [0.7, 0.12], [1, 0]].forEach(([at, a]) => g.addColorStop(at, `rgba(${color},${a})`));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}
function drawLogo(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 600, size / 600);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 100;
  ctx.lineCap = 'round';
  ctx.stroke(new Path2D(LOGO_PATH));
  ctx.restore();
}

export function wrap(ctx, text, width, maxLines) {
  const lines = [];
  for (const para of text.trim().split('\n')) {
    let line = '';
    for (const word of para.split(/(?<=\s)/)) {
      if (ctx.measureText((line + word).trimEnd()).width <= width) { line += word; continue; }
      if (line) lines.push(line.trimEnd());
      line = '';
      for (const ch of word) { // 한 단어가 줄보다 길면 글자 단위로
        if (ctx.measureText(line + ch).width > width) { lines.push(line); line = ''; }
        line += ch;
      }
    }
    lines.push(line.trimEnd());
  }
  if (lines.length > maxLines) {
    lines.length = maxLines;
    let last = lines[maxLines - 1];
    while (last && ctx.measureText(last + '…').width > width) last = last.slice(0, -1);
    lines[maxLines - 1] = last + '…';
  }
  return lines;
}

function drawStar(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.48 : r;
    ctx.lineTo(x + q * Math.cos(a), y + q * Math.sin(a));
  }
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = r * 0.16;
  ctx.fillStyle = ctx.strokeStyle = '#f5b041';
  ctx.fill();
  ctx.stroke();
}

export function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function drawCard({ name, avatar, date, reference, title, note, streak, church }) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080; canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  const text = (s, x, y, size, weight, color, width) => {
    ctx.font = `${weight} ${size}px ${weight >= 700 ? HEAD : FONT}`;
    ctx.fillStyle = color;
    ctx.fillText(width ? wrap(ctx, s, width, 1)[0] : s, x, y);
  };
  backdrop(ctx, 1080, 1350);

  if (avatar) {
    ctx.save();
    ctx.beginPath(); ctx.arc(146, 156, 56, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(avatar, 90, 100, 112, 112);
    ctx.restore();
  }
  const x = avatar ? 230 : 90;
  text(name, x, 148, 44, 700, '#ffffff', 560);
  text(date, x, 204, 34, 400, '#dfe5cd', 560);
  drawStar(ctx, 910, 156, 74);

  let y = 370;
  text(reference, 90, y, 68, 700, '#ffffff', 900);
  if (title) { y += 66; text(title, 90, y, 40, 500, '#f6d9a4', 900); }

  if (note) {
    ctx.font = `400 42px ${FONT}`;
    const top = y + 60, lines = wrap(ctx, note, 780, Math.floor((1140 - top - 90) / 66));
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.roundRect(90, top, 900, lines.length * 66 + 84, 56); ctx.fill();
    ctx.fillStyle = '#1d2415';
    lines.forEach((line, i) => ctx.fillText(line, 150, top + 90 + i * 66));
  } else {
    drawStar(ctx, 540, 790, 210);
  }
  if (streak) text(streak, 90, 1270, 38, 700, '#f5b041', 400);
  drawLogo(ctx, 946, 1236, 44);
  ctx.textAlign = 'right';
  text(church, 926, 1270, 32, 700, '#dfe5cd');
  return canvas;
}

export const toBlob = (canvas, type) =>
  new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('image'))), type, 0.92));
