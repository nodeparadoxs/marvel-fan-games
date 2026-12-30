// Decoded pixels, not HTTP status or file size, determine whether a clue is
// playable. Sample the same-origin image at low resolution; dark movie scenes
// with meaningful variation are intentionally retained.
export type FrameVisualQuality = 'ready' | 'blank';
export function assessFramePixels(data: Uint8ClampedArray, width: number, height: number): FrameVisualQuality {
  if (width < 120 || height < 80 || data.length < 4) return 'blank';
  const n = data.length / 4, histogram = new Uint32Array(256);
  let sum = 0, squares = 0, transparent = 0, black = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255;
    const lum = Math.round((.2126 * data[i] + .7152 * data[i+1] + .0722 * data[i+2]) * a);
    histogram[lum]++;
    sum += lum; squares += lum * lum;
    if (a < .06) transparent++;
    if (lum < 13) black++;
  }
  const percentile = (p: number) => {
    let count = 0;
    for (let i=0;i<histogram.length;i++) { count += histogram[i]; if (count >= n*p) return i; }
    return 255;
  };
  const mean = sum/n, sd = Math.sqrt(Math.max(0,squares/n-mean*mean)), p95=percentile(.95), p99=percentile(.99);
  return transparent/n>.95 || p99<22 || sd<3 || (black/n>.95&&p99<55) || (mean<13&&p95<28) ? 'blank' : 'ready';
}
export function inspectFrameImage(img: HTMLImageElement): FrameVisualQuality {
  if (img.naturalWidth < 120 || img.naturalHeight < 80) return 'blank';
  try {
    const canvas=document.createElement('canvas');
    canvas.width=128;canvas.height=72;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    if(!ctx)return 'ready';
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    return assessFramePixels(ctx.getImageData(0,0,canvas.width,canvas.height).data,img.naturalWidth,img.naturalHeight);
  } catch {
    // A browser with canvas restrictions still gets a usable ordinary image.
    return 'ready';
  }
}
