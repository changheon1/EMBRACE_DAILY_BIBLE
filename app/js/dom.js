// 글자는 항상 텍스트 노드로 넣어서, 사용자가 쓴 글이 코드로 실행되지 않게 함
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
export function star(cls = 'star') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(svg.namespaceURI, 'path');
  p.setAttribute('d', 'M12 2.6l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4L2.8 9.3l6.4-.8z');
  svg.append(p);
  return svg;
}
// 교회 로고 (ejep.au의 로고를 벡터로 다시 그림)
export const LOGO_PATH = 'M200 50H150A100 100 0 0 0 50 150V425A125 125 0 0 0 300 425V150A100 100 0 0 1 400 50H450A100 100 0 0 1 550 150V200A100 100 0 0 1 450 300H100';
export function logo(cls = 'logo') {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', '0 0 600 600');
  el.setAttribute('class', cls);
  el.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(el.namespaceURI, 'path');
  p.setAttribute('d', LOGO_PATH);
  el.append(p);
  return el;
}
let timer;
export function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('on');
  clearTimeout(timer);
  timer = setTimeout(() => el.classList.remove('on'), 3000);
}
export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
