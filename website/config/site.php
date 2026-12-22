<?php

return [

    // The commit that is online, written by the deploy, which looks for it on the page.
    'release' => is_file($file = dirname(__DIR__).'/public/release.txt') ? trim(file_get_contents($file)) : null,

    // The MY ITTC project: staff sign in here with the same account and 2FA.
    'supabase_url' => rtrim((string) env('SUPABASE_URL'), '/'),
    'supabase_key' => env('SUPABASE_ANON_KEY'),

    // Google may list the site only once it is at the domain's root, not beside the old one.
    'indexable' => env('APP_ENV') === 'production' && ! parse_url((string) env('APP_URL'), PHP_URL_PATH),

    'designs' => [
        'ko' => ['name' => 'ক. পিলার', 'about' => 'সাদা আর খোলামেলা। লোগোর পিলারের ভেতরে ক্যাম্পাসের ছবি, লাল পিলারে ভর্তির খবর।'],
        'kho' => ['name' => 'খ. নীল টিকিট', 'about' => 'নীল পটভূমি আর গোল কোণের রঙিন কার্ড। বড় ছবির পাশে ভর্তি আর ফি-র টিকিট।'],
        'ga' => ['name' => 'গ. সোনালি', 'about' => 'গাঢ় নীল আর সোনালি, বইয়ের মতো হরফ। পুরো চওড়া ছবিতে স্লাইড, তার নিচে চারটা সংখ্যা।'],
    ],

    // The menu: page slugs and the lists' names, in order. Pages staff add to a group come after.
    'menu' => [
        'college' => ['label' => 'কলেজ', 'items' => ['history', 'features', 'goals', 'nu-affiliation', 'partners', 'principal']],
        'admission' => ['label' => 'ভর্তি', 'items' => ['admission', 'e-prospectus', 'faq']],
        'academic' => ['label' => 'একাডেমিক', 'items' => ['curriculum', 'question', 'lesson', 'aid', 'demo']],
        'people' => ['label' => 'মানুষ', 'items' => ['trainee', 'alumni', 'review']],
        'media' => ['label' => 'গবেষণা ও মিডিয়া', 'items' => ['research-centre', 'publication', 'blog', 'gallery', 'video', 'notice']],
    ],

    // Lists of items. fields: what staff fill in besides the title and the date.
    'lists' => [
        'notice' => ['path' => 'notices', 'label' => 'নোটিশ', 'one' => 'নোটিশ', 'look' => 'rows', 'fields' => ['body', 'file', 'is_urgent', 'is_pinned']],
        'question' => ['path' => 'question-bank', 'label' => 'প্রশ্ন ব্যাংক', 'one' => 'প্রশ্নপত্র', 'look' => 'rows', 'fields' => ['category', 'file', 'link']],
        'lesson' => ['path' => 'lesson-plans', 'label' => 'আদর্শ পাঠ পরিকল্পনা', 'one' => 'পাঠ পরিকল্পনা', 'look' => 'rows', 'fields' => ['category', 'author', 'body', 'file', 'link']],
        'aid' => ['path' => 'teaching-aids', 'label' => 'শিক্ষা উপকরণ', 'one' => 'উপকরণ', 'look' => 'cards', 'fields' => ['category', 'author', 'image', 'body', 'file', 'link']],
        'demo' => ['path' => 'practice-demos', 'label' => 'পাঠদানের ভিডিও', 'one' => 'পাঠদানের ভিডিও', 'look' => 'videos', 'fields' => ['category', 'author', 'link', 'body']],
        'publication' => ['path' => 'publications', 'label' => 'প্রকাশনা', 'one' => 'প্রকাশনা', 'look' => 'rows', 'fields' => ['category', 'author', 'body', 'file', 'link']],
        'blog' => ['path' => 'blog', 'label' => 'ব্লগ', 'one' => 'লেখা', 'look' => 'cards', 'fields' => ['category', 'author', 'image', 'body']],
        'video' => ['path' => 'videos', 'label' => 'ভিডিও', 'one' => 'ভিডিও', 'look' => 'videos', 'fields' => ['link', 'body']],
        'faq' => ['path' => 'faq', 'label' => 'সাধারণ জিজ্ঞাসা', 'one' => 'প্রশ্ন ও উত্তর', 'look' => 'answers', 'fields' => ['body', 'is_pinned']],
    ],

    'people' => [
        'trainee' => ['path' => 'trainees', 'label' => 'প্রশিক্ষণার্থী', 'one' => 'প্রশিক্ষণার্থী', 'fields' => ['session', 'photo']],
        'alumni' => ['path' => 'alumni', 'label' => 'প্রাক্তন প্রশিক্ষণার্থী', 'one' => 'প্রাক্তন প্রশিক্ষণার্থী', 'fields' => ['session', 'photo', 'note']],
        'review' => ['path' => 'reviews', 'label' => 'প্রশিক্ষণার্থীদের রিভিউ', 'one' => 'রিভিউ', 'fields' => ['session', 'photo', 'rating', 'note', 'link']],
    ],

    // The home page's sections below its top: shown, moved and renamed by staff.
    'sections' => [
        'stats' => 'সংখ্যায় কলেজ',
        'notices' => 'নোটিশ',
        'fees' => 'কোর্স ফি',
        'resources' => 'ক্লাসে যা কাজে লাগে',
        'principal' => 'অধ্যক্ষের বাণী',
        'gallery' => 'ক্যাম্পাসের দিনগুলো',
        'app' => 'MY ITTC অ্যাপ',
        'reviews' => 'প্রশিক্ষণার্থীদের রিভিউ',
        'faq' => 'সাধারণ জিজ্ঞাসা',
    ],

    // Settings: key => [label, type, default]. Types: text, area, number, email, phone, url, image.
    'settings' => [
        'কলেজের পরিচয়' => [
            'name' => ['কলেজের নাম (বাংলা)', 'text', 'আইডিয়াল টিচার্স ট্রেনিং কলেজ'],
            'name_en' => ['কলেজের নাম (ইংরেজি)', 'text', "Ideal Teachers' Training College"],
            'nu_code' => ['জাতীয় বিশ্ববিদ্যালয় কোড', 'text', '৬৫৩৪'],
            'eiin' => ['EIIN', 'text', '139150'],
            'about_text' => ['হোম পেজে কলেজের পরিচয় (গ ডিজাইনে)', 'area', 'দেশে প্রশিক্ষিত শিক্ষকের ঘাটতি পূরণের লক্ষ্য নিয়ে কলেজের যাত্রা শুরু। পাঠদান অনুশীলনের জন্য আছে নিজস্ব ল্যাবরেটরি স্কুল।'],
        ],
        'হোম পেজের শুরু' => [
            'hero_title' => ['বড় শিরোনাম', 'text', 'যাঁরা পড়ান, তাঁদের কলেজ'],
            'hero_text' => ['শিরোনামের নিচের লেখা', 'area', 'জাতীয় বিশ্ববিদ্যালয়ের অধিভুক্ত এক বছরের বি.এড। উত্তরায়, ২০০২ সাল থেকে।'],
            'hero_image' => ['বড় ছবি (চওড়া, অন্তত ১৬০০ পিক্সেল)', 'image', null],
        ],
        'হোম পেজের চারটা সংখ্যা (গ ডিজাইনে)' => [
            'stat_1' => ['১ম সংখ্যা', 'text', '২০০২'],
            'stat_1_text' => ['১ম সংখ্যার নিচের লেখা', 'text', 'প্রতিষ্ঠার সাল'],
            'stat_2' => ['২য় সংখ্যা (ফাঁকা রাখলে ভর্তির ব্যাচ)', 'text', null],
            'stat_2_text' => ['২য় সংখ্যার নিচের লেখা', 'text', null],
            'stat_3' => ['৩য় সংখ্যা (ফাঁকা রাখলে পুরো কোর্সের ফি)', 'text', null],
            'stat_3_text' => ['৩য় সংখ্যার নিচের লেখা', 'text', null],
            'stat_4' => ['৪র্থ সংখ্যা (ফাঁকা রাখলে রিভিউয়ের গড় রেটিং)', 'text', null],
            'stat_4_text' => ['৪র্থ সংখ্যার নিচের লেখা', 'text', null],
        ],
        'ভর্তি ও ফি' => [
            'admission_title' => ['ভর্তির খবর', 'text', '২০২৭ বি.এড ভর্তি চলছে'],
            'admission_batch' => ['ব্যাচ', 'text', '২৪তম ব্যাচ'],
            'fee_admission' => ['ভর্তি ফি (টাকা)', 'number', '5000'],
            'fee_semester' => ['প্রতি সেমিস্টারের টিউশন ফি (টাকা)', 'number', '15000'],
            'fee_note' => ['ফি-র নিচের লেখা', 'text', 'টিউশন ফি কিস্তিতে দেওয়া যায়'],
        ],
        'অধ্যক্ষ' => [
            'principal_name' => ['নাম', 'text', 'Dr. Tareq M Zayed'],
            'principal_quote' => ['হোম পেজের উদ্ধৃতি', 'area', 'The role of the ideal teacher in nation-building is undeniable.'],
            'principal_image' => ['ছবি', 'image', null],
        ],
        'MY ITTC অ্যাপ' => [
            'app_text' => ['লেখা', 'area', 'কিস্তি, রসিদ, আইডি কার্ড আর বকেয়ার হিসাব ফোনেই দেখা যায়।'],
            'app_url' => ['অ্যাপের লিংক (Play Store)', 'url', null],
        ],
        'যোগাযোগ' => [
            'phone' => ['ফোন', 'phone', '01717-754741'],
            'whatsapp' => ['WhatsApp', 'phone', '01717-754741'],
            'email' => ['ইমেইল (যোগাযোগ ফর্মের চিঠি এখানেও যাবে)', 'email', null],
            'address' => ['ঠিকানা', 'area', 'রোড ৬/এ, সেক্টর ৫, উত্তরা মডেল টাউন, ঢাকা ১২৩০'],
            'facebook' => ['Facebook লিংক', 'url', 'https://www.facebook.com/share/1CUV7yieiW/'],
            'youtube' => ['YouTube লিংক', 'url', 'https://www.youtube.com/@Dr.TareqZayed'],
        ],
    ],
];
