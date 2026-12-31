// Build a small normal map for the capsule's edge only when its dimensions change.
// The background is sampled through the rim; icons and labels stay on a separate layer.
export function glassRim(nav) {
  if (!window.ResizeObserver || !CSS.supports('backdrop-filter','url(#rim) blur(8px)')) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('width','0'); svg.setAttribute('height','0');
  svg.style.position='fixed';
  svg.innerHTML=`<defs><filter id="rim" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feImage result="normal" preserveAspectRatio="none"/>
    <feDisplacementMap in="SourceGraphic" in2="normal" xChannelSelector="R" yChannelSelector="G" scale="23"/>
  </filter></defs>`;
  document.body.append(svg);
  const image=svg.querySelector('feImage'), canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  function shape(){
    const w=nav.offsetWidth,h=nav.offsetHeight,r=h/2;
    if(w<1||h<1||w>1024||h>256 || (w===canvas.width && h===canvas.height))return;
    canvas.width=w;canvas.height=h;
    const pixels=ctx.createImageData(w,h);
    for(let y=0,i=0;y<h;y++) for(let x=0;x<w;x++,i+=4){
      const dy=y-r+0.5;
      const dx=x+.5-Math.max(r,Math.min(w-r,x+.5));
      const distance=Math.hypot(dx,dy);
      const depth=r-distance;
      const curve=depth>=0&&depth<12?Math.sin((1-depth/12)*Math.PI*.63):0;
      const offset=distance>0?curve*119/distance:0;
      pixels.data[i]=128-dx*offset;
      pixels.data[i+1]=128-dy*offset;
      pixels.data[i+2]=128;
      pixels.data[i+3]=255;
    }
    ctx.putImageData(pixels,0,0);
    image.setAttribute('href',canvas.toDataURL());
    nav.classList.add('refracting');
  }
  new ResizeObserver(shape).observe(nav);
  shape();
}
