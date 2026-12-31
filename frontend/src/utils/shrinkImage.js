// Makes a phone photo or screenshot small enough to send with other files.
// Returns the original image if the browser cannot redraw it.
export default function shrinkImage(dataUrl, maxSize = 1400) {
  return new Promise((resolve) => {
    const image = new window.Image();
    image.onerror = () => resolve(dataUrl);
    image.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d');
      if (!context) { resolve(dataUrl); return; }
      context.fillStyle = '#fff'; // JPEG has no transparency
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const result = canvas.toDataURL('image/jpeg', 0.82);
      resolve(result.length < dataUrl.length ? result : dataUrl);
    };
    image.src = dataUrl;
  });
}
