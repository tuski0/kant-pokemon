import { readPng, makeImg, blit, fillRect, scaleNearest, writePng } from "../src/png.js";
const [f, o, x, y, w, h, s] = process.argv.slice(2);
const img = readPng(f!); const W=Number(w),H=Number(h),S=Number(s??3);
const out = makeImg(W,H); fillRect(out,0,0,W,H,[200,90,200,255]); blit(out,img,Number(x),Number(y),W,H,0,0);
writePng(o!, scaleNearest(out,W*S,H*S));
