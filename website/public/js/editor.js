// Before Trix starts: real paragraphs, and headings below the page's own.
document.addEventListener('trix-before-initialize', () => {
  const { blockAttributes, lang } = window.Trix.config;
  blockAttributes.default.tagName = 'p';
  blockAttributes.default.breakOnReturn = true;
  blockAttributes.heading1.tagName = 'h2';
  Object.assign(lang, {
    bold: 'মোটা', italic: 'বাঁকা', strike: 'কাটা', link: 'লিংক', heading1: 'শিরোনাম', quote: 'উদ্ধৃতি',
    bullets: 'বুলেট তালিকা', numbers: 'সংখ্যার তালিকা', outdent: 'বাঁয়ে', indent: 'ডানে', attachFiles: 'ছবি বা PDF',
    undo: 'আগের অবস্থায়', redo: 'আবার', unlink: 'লিংক সরান', urlPlaceholder: 'https://…', remove: 'সরান', captionPlaceholder: 'ছবির লেখা',
  });
}, { once: true });

document.addEventListener('trix-file-accept', (e) => {
  if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(e.file.type)) {
    e.preventDefault();
    alert('শুধু ছবি (JPG, PNG, WebP) বা PDF দেওয়া যায়।');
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
    alert('ফাইল আপলোড শেষ হওয়া পর্যন্ত একটু অপেক্ষা করুন।');
  }
}, true);
