// For the pages of Staff only and the teachers' repository: their language (English here, Bangla from staff-bn.js), and sending one file.
const ittcBangla = document.documentElement.lang === 'bn';
window.ittcText = (text, of = {}) => {
  const said = Object.entries(of).reduce((all, [k, v]) => all.replace(`{${k}}`, v), window.ittcBn?.[text] ?? text);
  return ittcBangla ? said.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) : said;
};

(() => {
  const t = window.ittcText;
  const token = document.querySelector('meta[name=csrf-token]').content;
  const headers = { 'X-CSRF-TOKEN': token, Accept: 'application/json' };

  /** A phone's picture made smaller here first, so it uploads quickly; others as they are. */
  const shrink = async (file) => {
    if (!file.type.startsWith('image/') || file.size < 1_500_000) return file;
    try {
      const picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const scale = Math.min(1, 2200 / Math.max(picture.width, picture.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(picture.width * scale);
      canvas.height = Math.round(picture.height * scale);
      const pen = canvas.getContext('2d');
      pen.fillStyle = '#fff';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
      return blob ?? file;
    } catch {
      return file;
    }
  };

  window.ittcSend = async (url, file, more = {}) => {
    const body = new FormData();
    if (file) body.append('file', await shrink(file), file.name || 'file');
    Object.entries(more).forEach(([k, v]) => body.append(k, v));
    let answer;
    try {
      answer = await fetch(url, { method: 'POST', headers, body });
    } catch {
      throw new Error(t('Not uploaded. Check the internet and try again.'));
    }
    const data = await answer.json().catch(() => ({}));
    if (!answer.ok) {
      const text = answer.status === 419 ? t('Open the page again and try.') : answer.status < 500 && data.message;
      throw new Error(text || t('Not uploaded. Try again.'));
    }
    return data;
  };
})();
