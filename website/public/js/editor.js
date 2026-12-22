// The editor may start before staff.js: the Bangla words are already there (staff-bn.js).
const say = (text) => window.ittcBn?.[text] ?? text;

// Before Trix starts: real paragraphs, and headings below the page's own.
document.addEventListener('trix-before-initialize', () => {
  const { blockAttributes, lang } = window.Trix.config;
  blockAttributes.default.tagName = 'p';
  blockAttributes.default.breakOnReturn = true;
  blockAttributes.heading1.tagName = 'h2';
  Object.assign(lang, {
    bold: say('Bold'), italic: say('Italic'), strike: say('Struck out'), link: say('Link'), heading1: say('Heading'), quote: say('Quote'),
    bullets: say('List with dots'), numbers: say('List with numbers'), outdent: say('Move left'), indent: say('Move right'), attachFiles: say('Picture or PDF'),
    undo: say('Undo'), redo: say('Redo'), unlink: say('Remove link'), urlPlaceholder: 'https://…', remove: say('Remove'), captionPlaceholder: say('Text of the picture'),
  });
}, { once: true });

document.addEventListener('trix-file-accept', (e) => {
  if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(e.file.type)) {
    e.preventDefault();
    alert(say('Only pictures (JPG, PNG, WebP) or a PDF can be added.'));
  }
});

document.addEventListener('trix-attachment-add', async ({ target, attachment }) => {
  if (!attachment.file) return;
  target.uploading = (target.uploading ?? 0) + 1;
  try {
    const { url } = await window.ittcSend(target.dataset.upload, attachment.file);
    attachment.setAttributes({ url, href: url });
  } catch (error) {
    attachment.remove();
    alert(error.message);
  } finally {
    target.uploading--;
  }
});

document.addEventListener('submit', (e) => {
  if ([...e.target.querySelectorAll('trix-editor')].some((editor) => editor.uploading)) {
    e.preventDefault();
    alert(say('Please wait until the file has been uploaded.'));
  }
}, true);
