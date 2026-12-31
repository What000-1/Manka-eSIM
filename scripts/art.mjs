// Orthographic halftone globe and flowing contour lines, rendered once as offline SVG.
import {writeFileSync} from 'node:fs';
const rad = Math.PI/180;
const centre = 116, tilt = 20*rad;
function project(lon,lat) {
  const a=(lon-centre)*rad,b=lat*rad;
  const z = Math.sin(tilt)*Math.sin(b)+Math.cos(tilt)*Math.cos(b)*Math.cos(a);
  return [Math.cos(b)*Math.sin(a),Math.cos(tilt)*Math.sin(b)-Math.sin(tilt)*Math.cos(b)*Math.cos(a),z];
}
function inPolygon(poly,x,y) {
  let inside=false;
  for (let i=0,j=poly.length-1;i<poly.length;j=i++) {
    const [a,b]=poly[i], [c,d]=poly[j];
    if ((b>y)!=(d>y) && x<(c-a)*(y-b)/(d-b)+a) inside=!inside;
  }
  return inside;
}
const land=[
  [[6,37],[7,58],[17,61],[30,70],[43,68],[46,65],[64,69],[72,73],[80,73],[100,78],[112,75],[109,72],[137,72],[143,69],[160,70],[180,68],[190,66],[181,63],[174,59],[161,55],[157,50],[155,57],[166,62],[155,61],[144,58],[138,54],[141,48],[135,43],[130,42],[129,36],[126,34],[125,39],[121,40],[117,39],[123,37],[119,34],[122,30],[119,25],[110,21],[108,21],[106,17],[109,13],[108,10],[105,8],[103,12],[100,13],[101,7],[104,1],[100,4],[98,9],[97,16],[94,18],[91,22],[88,21],[84,18],[80,15],[77,8],[75,10],[72,19],[68,23],[60,26],[57,25],[50,30],[46,30],[39,35],[36,34],[32,37],[30,40],[23,41],[25,46],[21,50],[15,45]],
  [[34,31],[40,31],[48,28],[51,24],[57,23],[60,22],[56,17],[44,13],[39,20]],
  [[-17,32],[9,36],[20,32],[31,31],[41,12],[51,11],[49,3],[43,-2],[39,-14],[34,-25],[28,-34],[18,-35],[12,-19],[9,2],[-12,5]],
  [[48,-13],[51,-16],[46,-26],[43,-22]],
  [[113,-22],[122,-18],[128,-14],[132,-11],[136,-12],[137,-16],[141,-16],[143,-10],[145,-15],[154,-26],[153,-32],[147,-38],[142,-38],[133,-32],[124,-34],[115,-35]],
  [[145,-40],[149,-41],[147,-44],[145,-44]],
  [[129,31],[132,34],[137,36],[141,41],[142,38],[140,35],[135,33],[131,30]],
  [[140,42],[142,46],[146,44],[144,42]],[[142,47],[142,54],[144,50],[144,46]],
  [[120,22],[121,25],[122,24],[121,22]],
  [[120,18],[122,19],[124,13],[121,13]],[[122,12],[125,12],[127,7],[124,5],[122,11]],
  [[109,1],[117,7],[120,1],[116,-4],[111,-3]],[[95,6],[101,3],[106,-4],[105,-6],[98,0]],
  [[105,-6],[111,-6],[116,-8],[110,-9]],[[119,1],[125,2],[122,-5],[119,-5]],
  [[131,-1],[139,-1],[146,-4],[151,-10],[142,-8],[137,-5]],
  [[166,-46],[173,-40],[177,-36],[178,-40],[170,-46]],
  [[79,10],[82,8],[81,6],[79,7]],
  [[191,71],[212,68],[217,60],[202,55],[190,60]]
];
const f=n=>Number(n.toFixed(1));
let dots=['','',''];
for (let lat=-85;lat<88;lat+=2.1) for (let lon=0;lon<227;lon+=2.1/Math.cos(lat*rad)) {
  const [x,y,z] = project(lon,lat);
  if (z<=0.05 || !land.some(p=>inPolygon(p,lon,lat))) continue;
  const r=[0.73,1.02,1.24][z<.28?0:z<.6?1:2];
  dots[z<.28?0:z<.6?1:2]+=`M${f(131+x*107)} ${f(124-y*107)}h0.01`;
}
let net='';
for(let i=-90;i<90;i+=15){
  net+=`<ellipse cx="131" cy="124" rx="107" ry="${f(107*Math.abs(Math.sin(i*rad)))}" transform="rotate(${i%30===0?90:0} 131 124)"/>`;
}
let paths='';
for(let i=0;i<31;i++){
  paths+=`M-10 ${106+i*2.52}C 131 ${230-i*2.7} 207 ${10+i*5.3} 410 ${66+i*1.8}`;
}
const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 228" fill="none">
<defs>
  <radialGradient id="g" cx="68%" cy="25%" r="73%">
    <stop stop-color="#95ffff" stop-opacity=".73"/><stop offset=".4" stop-color="#51d2ff" stop-opacity=".24"/>
    <stop offset=".76" stop-color="#1178fd" stop-opacity=".15"/><stop offset=".96" stop-color="#50d9ff" stop-opacity=".43"/><stop offset="1" stop-color="#ddffff" stop-opacity=".9"/>
  </radialGradient>
  <linearGradient id="flight"><stop stop-color="white" stop-opacity="0"/><stop offset=".55" stop-color="white"/><stop offset=".95" stop-color="white" stop-opacity=".42"/></linearGradient>
  <linearGradient id="s" x2="0" y2="1"><stop stop-color="white"/><stop offset=".50" stop-color="white" stop-opacity=".96"/><stop offset=".82" stop-color="white" stop-opacity=".08"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient>
  <mask id="fade"><path d="M-99 -40h520v300h-520z" fill="url(#s)"/></mask>
  <radialGradient id="glow"><stop stop-color="white"/><stop offset=".25" stop-color="#d9ffff" stop-opacity=".8"/><stop offset="1" stop-color="#86f6ff" stop-opacity="0"/></radialGradient>
  <g id="point"><circle r="13" fill="url(#glow)"/><circle r="2.7" fill="white"/><circle r="6" stroke="white" stroke-opacity=".62" stroke-width=".75"/></g>
</defs>
<path stroke="url(#flight)" stroke-opacity=".46" stroke-width=".44" d="${paths}"/>
<g transform="translate(199 -14) rotate(-17 131 124)" mask="url(#fade)">
  <circle cx="131" cy="124" r="107" fill="url(#g)" stroke="white" stroke-width="1.1" stroke-opacity=".8"/>
  <g stroke="#ddfaff" stroke-width=".55" opacity=".27">${net}</g>
  ${dots.map((d,i)=>`<path stroke="#ecffff" stroke-opacity="${.47+i*.14}" stroke-width="${1.55+i*.40}" stroke-linecap="round" d="${d}"/>`).join('')}
  <path d="M-15 112Q30 10 124 92Q192 68 270 126 M38 158Q116 32 215 101M124 92Q184 122 142 189M38 158Q60 92 124 92" stroke="url(#flight)" stroke-width="1.35"/>
  <ellipse cx="127" cy="127" rx="151" ry="47" transform="rotate(-14 127 127)" stroke="url(#flight)" stroke-width=".92"/>
  <use href="#point" x="124" y="92"/><use href="#point" x="38" y="158"/><use href="#point" x="142" y="189"/>
  <circle cx="68" cy="58" r="14" fill="url(#glow)"/><circle cx="68" cy="58" r="2.3" fill="white"/>
  <circle cx="56" cy="48" r="23" fill="url(#glow)"/><circle cx="56" cy="48" r="2.6" fill="white"/>
</g>
</svg>`;
writeFileSync(new URL('../web/globe.svg',import.meta.url), svg);


