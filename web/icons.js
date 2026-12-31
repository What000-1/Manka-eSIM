// One rounded, 24-unit stroke grid for toolbar, navigation and controls.
const shapes = {
  wallet:'<path d="M20.5 9V7.5A1.5 1.5 0 0 0 19 6H5a2 2 0 0 1-.3-4l12-1.2V6M3 4v14a2 2 0 0 0 2 2h14a1.5 1.5 0 0 0 1.5-1.5V16"/><rect x="14" y="10" width="8" height="6" rx="2.5"/><circle cx="17" cy="13" r=".55" fill="currentColor"/>',
  calendar:'<rect x="3" y="4.5" width="18" height="17" rx="4"/><path d="M7.5 2v5M16.5 2v5M3 10h18M8 14h.1M12 14h.1M16 14h.1M8 17.5h.1M12 17.5h.1"/>',
  stats:'<path d="M3 19V10a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1ZM10 19V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1ZM17 19v-6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1Z"/>',
  settings:'<path d="M9 4.3 10.4 2h3.2L15 4.3l2 .9 2.6-.4 1.7 2.8-1.6 2.1.1 2.5 1.8 2.1-1.4 3-2.8-.1-1.9 1.6-.8 2.6h-5l-1-2.6-1.9-1.5-2.8.1-1.6-3 1.8-2.2V9.7L2.7 7.6l1.7-2.8 2.6.4Z"/><circle cx="12" cy="11.8" r="3.6"/>',
  search:'<circle cx="10.5" cy="10.5" r="7.3"/><path d="m16 16 5 5"/>',
  plus:'M12 4v16M4 12h16',
  right:'m9 5 7 7-7 7', left:'m15 5-7 7 7 7', down:'m6 9 6 6 6-6', arrow:'M5 12h14m-6-6 6 6-6 6',
  close:'M6 6l12 12M6 18 18 6',check:'m4 12 5 5L20 6',
  eye:'<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3.3"/>',
  hidden:'M3 3l18 18M9 5.5a11 11 0 0 1 13 6.5l-2 3M5 7.5 2 12s3 7 10 7q3 0 5-1.5M9 10a3 3 0 0 0 5 4',
  filter:'<path d="M3 7h8m5 0h5M3 17h5m5 0h8"/><circle cx="13.5" cy="7" r="2.5"/><circle cx="10.5" cy="17" r="2.5"/>',
  select:'<circle cx="12" cy="12" r="9.5"/><path d="m7.6 12 3 3 5.8-6"/>',
  copy:'<rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1"/>',
  renew:'M20 5v6h-6M4 19v-6h6m10-2A8 8 0 0 0 6 7m-2 6a8 8 0 0 0 14 4',
  undo:'M9 5 3 11l6 6M3 11h11q7 0 7 8',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14m-9 4v7m4-7v7',
  edit:'M15 5l4 4M4 15l12-12q1.5-1.5 4 1 2.5 2.5 1 4L9 20l-6 1Z',
  archive:'<rect x="2" y="4" width="20" height="5" rx="1.5"/><path d="M4 9v10q0 2 2 2h12q2 0 2-2V9m-11 4h6"/>',
  import:'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  export:'M12 15V3m-5 5 5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5',
  bell:'M18.5 10c0-9-13-9-13 0 0 4-2.5 5-2.5 7q0 1 2 1h14q2 0 2-1c0-2-2.5-3-2.5-7ZM10 21q2 2 4 0M12 3V2',
  money:'<circle cx="12" cy="12" r="9.5"/><path d="m8 7 4 5 4-5m-8 5h8m-8 3h8m-4-3v6"/>',
  globe:'<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4" ry="9.5"/><path d="M3 12h18"/>',
  info:'<circle cx="12" cy="12" r="9.5"/><path d="M12 11v5m0-9v.3"/>',
  phone:'<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M10 18h4"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2"/>',
  spark:'M12 2q1 9 10 10-9 1-10 10-1-9-10-10 9-1 10-10Z',
  wave:'M2 8q4-4 10 0t10 0M2 15q4-4 10 0t10 0',
  theme:'<circle cx="12" cy="12" r="9.5"/><path d="M12 2.5a9.5 9.5 0 1 0 0 19Z" fill="currentColor"/>',
  sim:'<path d="M6 2h8l6 6v11a3 3 0 0 1-3 3H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z"/><rect x="8" y="10" width="8" height="8" rx="1.5"/><path d="M12 10v8M8 14h8"/>',
  clock:'<circle cx="12" cy="12" r="9.5"/><path d="M12 6v6l4 2"/>',
};
export function icon(name,size=22) {
  const shape = shapes[name];
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shape.startsWith('<')?shape:`<path d="${shape}"/>`}</svg>`;
}
