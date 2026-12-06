// The owner's own product photo. It is made small first and saved with the food on this device (and in the backup).
const MAX_CHARS = 400000;
const OK = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

// Anything that is not a small saved picture becomes null.
export const cleanPhoto = (v) => (typeof v === 'string' && v.length <= MAX_CHARS && OK.test(v) ? v : null);

// File from the camera or gallery -> small JPEG (center crop, 4:3).
export function shrinkPhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const w = 480, hh = 360;
      const scale = Math.max(w / img.width, hh / img.height);
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = hh;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, hh);
      ctx.drawImage(img, (w - img.width * scale) / 2, (hh - img.height * scale) / 2, img.width * scale, img.height * scale);
      const out = cleanPhoto(canvas.toDataURL('image/jpeg', 0.82));
      if (out) resolve(out); else reject(new Error('BAD_PHOTO'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('BAD_PHOTO')); };
    img.src = url;
  });
}
