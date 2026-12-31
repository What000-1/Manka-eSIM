import {esc,icon} from './ui.js';
import {regions,validRegion} from './shared/regions.js';

// SVGs are embedded once in the stylesheet, even if 500 cards share a flag.
export function flag(code,decorative=false){
  code=validRegion(code);
  if(!code)return '';
  const a11y=decorative?'aria-hidden="true"':`role="img" aria-label="${esc(regions[code].name)}"`;
  return `<span class="region-flag" data-flag="${code}" ${a11y}></span>`;
}
export function flagPreview(info){
  const region=regions[info.code];
  const label=region?region.name:'国家或地区';
  const hint={manual:'手动选择',carrier:'按运营商',phone:'按区号 +'+info.dial,unknown:'自动识别'}[info.source];
  return (flag(info.code,true)||icon('globe',22))+
    `<span class="region-name">${esc(label)}</span><small>${esc(hint)}</small>`+icon('right',16);
}
