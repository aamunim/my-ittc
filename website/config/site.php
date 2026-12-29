<?php

// A text in both languages, as a list keeps it.
$both = fn (string $name, string $bn, string $en) => [$name => $bn, "{$name}_en" => $en];
$list = fn (array ...$rows) => json_encode($rows, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

// How a section of the home page looks (Gold design): its layouts, of which the first is the usual one.
$frame = 'M2 3h56v30H2z';
$looks = fn (string $section, array $of, bool $head = true) => [
    "{$section}_look" => ['সাজ', 'choice', array_key_first($of), 'of' => $of],
    ...($head ? ["{$section}_head" => ['শিরোনাম দেখান', 'check', '1']] : []),
    "{$section}_ground" => ['পেছনের রং', 'choice', 'auto', 'of' => ['auto' => ['নিজে থেকে (একটা সাদা, একটা ক্রিম)'], 'white' => ['সাদা'], 'cream' => ['ক্রিম'], 'sky' => ['হালকা নীল'], 'navy' => ['গাঢ় নীল']]],
    "{$section}_gap" => ['ওপর-নিচের ফাঁকা', 'choice', 'middle', 'of' => ['low' => ['কম'], 'middle' => ['মাঝারি'], 'high' => ['বেশি']]],
    "{$section}_place" => ['কোথায় দেখাবে', 'choice', 'all', 'of' => ['all' => ['সবখানে'], 'phone' => ['শুধু মোবাইলে'], 'computer' => ['শুধু কম্পিউটারে']]],
];

return [

    // The commit that is online, written by the deploy, which looks for it on the page.
    'release' => is_file($file = dirname(__DIR__).'/public/release.txt') ? trim(file_get_contents($file)) : null,

    // The MY ITTC project: staff sign in here with the same account and 2FA.
    'supabase_url' => rtrim((string) env('SUPABASE_URL'), '/'),
    'supabase_key' => env('SUPABASE_ANON_KEY'),

    'panel_url' => rtrim((string) env('ITTC_PANEL_URL', 'https://admin.ittc.edu.bd'), '/'), // MY ITTC's own panel

    // Google may list the site only once it is at the domain's root, not beside the old one.
    // The addresses it had before then lead here (App\Http\Middleware\OldAddress).
    'indexable' => env('APP_ENV') === 'production' && ! parse_url((string) env('APP_URL'), PHP_URL_PATH),

    'designs' => [
        'ko' => ['name' => 'ক. পিলার', 'about' => 'সাদা আর খোলামেলা। লোগোর পিলারের ভেতরে ক্যাম্পাসের ছবি, লাল পিলারে ভর্তির খবর।'],
        'kho' => ['name' => 'খ. নীল টিকিট', 'about' => 'নীল পটভূমি আর গোল কোণের রঙিন কার্ড। বড় ছবির পাশে ভর্তি আর ফি-র টিকিট।'],
        'ga' => ['name' => 'গ. সোনালি', 'about' => 'গাঢ় নীল আর সোনালি, বইয়ের মতো হরফ। পুরো চওড়া ছবিতে স্লাইড, তার নিচে চারটা সংখ্যা।'],
        'gha' => ['name' => 'ঘ. কালো', 'about' => 'বড় বিশ্ববিদ্যালয়ের ধাঁচে কালো আর ধূসর। পুরো পর্দার ছবি, বড় হরফ, আর Search ও Menu বোতামে পুরো পাতার মেনু।'],
    ],

    // The menu: page slugs and the lists' names, in order. Pages staff add to a group come after.
    'menu' => [
        'college' => ['label' => 'কলেজ', 'en' => 'College', 'items' => ['history', 'features', 'goals', 'nu-affiliation', 'partners', 'principal']],
        'admission' => ['label' => 'ভর্তি', 'en' => 'Admission', 'items' => ['admission', 'e-prospectus', 'faq']],
        'academic' => ['label' => 'একাডেমিক', 'en' => 'Academic', 'items' => ['curriculum', 'question', 'lesson', 'aid', 'demo']],
        'people' => ['label' => 'মানুষ', 'en' => 'People', 'items' => ['trainee', 'alumni', 'review']],
        'media' => ['label' => 'গবেষণা ও মিডিয়া', 'en' => 'Research & Media', 'items' => ['research-centre', 'publication', 'blog', 'gallery', 'video', 'notice']],
    ],

    // How the Gold design's menu shows them: icon, and a few words in Bangla and English. Pages staff add have none.
    'menu_looks' => [
        'college' => ['college'], 'admission' => ['pen'], 'academic' => ['book'], 'people' => ['people'], 'media' => ['picture'],
        'history' => ['book', 'কলেজ শুরুর কথা', 'How the college began'],
        'features' => ['star', 'কলেজটা কোথায় আলাদা', 'What makes it different'],
        'goals' => ['flag', 'যে লক্ষ্যে কলেজ চলে', 'What the college works for'],
        'nu-affiliation' => ['shield', 'কোড ও অনুমোদন', 'Codes and approval'],
        'partners' => ['people', 'যাদের সাথে কাজ', 'Who we work with'],
        'principal' => ['person', 'প্রশিক্ষণার্থীদের উদ্দেশে', 'A word to the trainees'],
        'admission-page' => ['file', 'নিয়ম, ফি ও কিস্তি', 'Rules, fees and instalments'],
        'e-prospectus' => ['book', 'কোর্সের সব তথ্য এক জায়গায়', 'The whole course in one place'],
        'faq' => ['quiz', 'সবাই যা জানতে চান', 'What people ask most'],
        'curriculum' => ['book', 'বি.এড কোর্সের বিষয়', 'Subjects of the B.Ed.'],
        'question' => ['file', 'আগের বছরের প্রশ্ন', 'Papers of past years'],
        'lesson' => ['pen', 'বিষয় ধরে সাজানো', 'Arranged by subject'],
        'aid' => ['star', 'ছবি আর বানানোর নিয়ম', 'Pictures and how to make them'],
        'demo' => ['play', 'প্রশিক্ষণার্থীদের ডেমো ক্লাস', 'Demo classes by trainees'],
        'trainee' => ['people', 'সেশন ধরে সাজানো', 'Arranged by session'],
        'alumni' => ['school', 'যাঁরা কোর্স শেষ করেছেন', 'Those who finished the course'],
        'review' => ['star', 'তাঁদের নিজের কথায়', 'In their own words'],
        'research-centre' => ['flag', 'কলেজের গবেষণা', 'Research at the college'],
        'publication' => ['book', 'প্রবন্ধ ও বই', 'Papers and books'],
        'blog' => ['pen', 'পড়ানো নিয়ে লেখা', 'Writing about teaching'],
        'gallery' => ['picture', 'ক্যাম্পাসের দিনগুলো', 'Days on campus'],
        'video' => ['play', 'কলেজের চ্যানেল থেকে', 'From our channel'],
        'notice' => ['bell', 'সব ঘোষণা', 'All announcements'],
    ],

    // Lists of items. fields: what staff fill in besides the title and the date.
    'lists' => [
        'notice' => ['path' => 'notices', 'label' => 'নোটিশ', 'en' => 'Notices', 'one' => 'নোটিশ', 'look' => 'rows',
            'fields' => ['category', 'memo', 'body', 'image', 'file', 'files', 'ends_on', 'in_news', 'is_urgent', 'is_pinned']],
        'question' => ['path' => 'question-bank', 'label' => 'প্রশ্ন ব্যাংক', 'en' => 'Question Bank', 'one' => 'প্রশ্নপত্র', 'look' => 'rows', 'fields' => ['category', 'file', 'link']],
        'lesson' => ['path' => 'lesson-plans', 'label' => 'আদর্শ পাঠ পরিকল্পনা', 'en' => 'Model Lesson Plans', 'one' => 'পাঠ পরিকল্পনা', 'look' => 'rows', 'fields' => ['category', 'author', 'body', 'file', 'link']],
        'aid' => ['path' => 'teaching-aids', 'label' => 'শিক্ষা উপকরণ', 'en' => 'Teaching Aids', 'one' => 'উপকরণ', 'look' => 'cards', 'fields' => ['category', 'author', 'image', 'body', 'file', 'link']],
        'demo' => ['path' => 'practice-demos', 'label' => 'পাঠদানের ভিডিও', 'en' => 'Practice Teaching Videos', 'one' => 'পাঠদানের ভিডিও', 'look' => 'videos', 'fields' => ['category', 'author', 'link', 'body']],
        'publication' => ['path' => 'publications', 'label' => 'প্রকাশনা', 'en' => 'Publications', 'one' => 'প্রকাশনা', 'look' => 'rows', 'fields' => ['category', 'author', 'body', 'file', 'link']],
        'blog' => ['path' => 'blog', 'label' => 'ব্লগ', 'en' => 'Blog', 'one' => 'লেখা', 'look' => 'cards', 'fields' => ['category', 'author', 'image', 'body']],
        'video' => ['path' => 'videos', 'label' => 'ভিডিও', 'en' => 'Videos', 'one' => 'ভিডিও', 'look' => 'videos', 'fields' => ['link', 'body']],
        'faq' => ['path' => 'faq', 'label' => 'সাধারণ জিজ্ঞাসা', 'en' => 'Frequently Asked Questions', 'one' => 'প্রশ্ন ও উত্তর', 'look' => 'answers', 'fields' => ['category', 'body', 'is_pinned']],
    ],

    'people' => [
        'trainee' => ['path' => 'trainees', 'label' => 'প্রশিক্ষণার্থী', 'en' => 'Trainees', 'one' => 'প্রশিক্ষণার্থী', 'fields' => ['session', 'photo']],
        'alumni' => ['path' => 'alumni', 'label' => 'প্রাক্তন প্রশিক্ষণার্থী', 'en' => 'Alumni', 'one' => 'প্রাক্তন প্রশিক্ষণার্থী', 'fields' => ['session', 'photo', 'note']],
        'review' => ['path' => 'reviews', 'label' => 'প্রশিক্ষণার্থীদের রিভিউ', 'en' => 'Trainee Reviews', 'one' => 'রিভিউ', 'fields' => ['session', 'photo', 'rating', 'note', 'link', 'is_pinned']],
    ],

    // The home page's sections below its top: shown, moved and renamed by staff. [Bangla, English]
    'sections' => [
        'stats' => ['সংখ্যায় কলেজ', 'The College in Numbers'],
        'notices' => ['নোটিশ', 'Notices'],
        'fees' => ['কোর্স ফি', 'Course Fees'],
        'resources' => ['ক্লাসে যা কাজে লাগে', 'Classroom Resources'],
        'principal' => ['অধ্যক্ষের বাণী', "Principal's Message"],
        'gallery' => ['ক্যাম্পাসের দিনগুলো', 'Days on Campus'],
        'app' => ['MY ITTC অ্যাপ', 'MY ITTC App'],
        'reviews' => ['প্রশিক্ষণার্থীদের রিভিউ', 'Trainee Reviews'],
        'faq' => ['সাধারণ জিজ্ঞাসা', 'Frequently Asked Questions'],
    ],

    // Settings: key => [label, type, default, English default]. Types: text, area, number, email, phone,
    // url, image. One with a fourth value, even null, is written in both languages: "key" and "key_en".
    'settings' => [
        'কলেজের পরিচয়' => [
            'name' => ['কলেজের নাম', 'text', 'আইডিয়াল টিচার্স ট্রেনিং কলেজ', "Ideal Teachers' Training College"],
            'nu_code' => ['জাতীয় বিশ্ববিদ্যালয় কোড', 'text', '৬৫৩৪'],
            'eiin' => ['EIIN', 'text', '139150'],
        ],
        'যোগাযোগ' => [
            'phone' => ['ফোন', 'phone', '01717-754741'],
            'whatsapp' => ['WhatsApp', 'phone', '01717-754741'],
            'email' => ['ইমেইল (যোগাযোগ ফর্মের চিঠি এখানেও যাবে)', 'email', null],
            'address' => ['ঠিকানা', 'area', 'রোড ৬/এ, সেক্টর ৫, উত্তরা মডেল টাউন, ঢাকা ১২৩০', 'Road 6/A, Sector 5, Uttara Model Town, Dhaka 1230'],
            'facebook' => ['Facebook লিংক', 'url', 'https://www.facebook.com/share/1CUV7yieiW/'],
            'youtube' => ['YouTube লিংক', 'url', 'https://www.youtube.com/@Dr.TareqZayed'],
        ],
        'Google Analytics (না দিলেও চলে)' => [
            'ga_id' => ['Measurement ID (যেমন G-AB12CD34EF)। শুধু সবার জন্য খোলা পাতায় চলবে; ভিজিটর পাতার হিসাব এটি ছাড়াই হয়', 'ga', null],
        ],
    ],

    // The texts, pictures and numbers of the home page's sections and of its top ("hero"), as in "settings".
    // More types here: count (1 to 12) and place (an address, of this site too).
    'home' => [
        'hero' => [
            'hero_title' => ['বড় শিরোনাম', 'text', 'যাঁরা পড়ান, তাঁদের কলেজ', 'The college for those who teach'],
            'hero_text' => ['শিরোনামের নিচের লেখা', 'area', 'জাতীয় বিশ্ববিদ্যালয়ের অধিভুক্ত এক বছরের বি.এড। উত্তরায়, ২০০২ সাল থেকে।', 'A one-year B.Ed. affiliated with the National University. In Uttara since 2002.'],
            'hero_image' => ['বড় ছবি (চওড়া, অন্তত ১৬০০ পিক্সেল)', 'image', null],
            'admission_title' => ['ভর্তির খবর', 'text', '২০২৭ বি.এড ভর্তি চলছে', 'B.Ed. admission 2027 is open'],
            'admission_batch' => ['ব্যাচ', 'text', '২৪তম ব্যাচ', '24th batch'],
            'hero_button' => ['ভর্তির বোতামের লেখা', 'text', 'ভর্তির নিয়ম', 'How to apply'],
            'hero_button_2' => ['প্রসপেক্টাসের বোতামের লেখা (গ ডিজাইনে)', 'text', 'ই-প্রসপেক্টাস', 'E-Prospectus'],
        ],
        // The round button on every page, and who answers.
        'helpline' => [
            'helpline_show' => ['ওয়েবসাইটে হেল্পলাইনের বোতাম দেখান', 'check', '1'],
            'helpline_title' => ['ওপরের শিরোনাম', 'text', 'কীভাবে সাহায্য করতে পারি?', 'How can we help?'],
            'helpline_text' => ['শিরোনামের নিচের লেখা', 'text', 'কল করুন বা WhatsApp-এ লিখুন', 'Call us or write on WhatsApp'],
            'helpline_rows' => ['কারা ধরবেন', 'rows', $list($both('name', 'ভর্তির তথ্য', 'Admission help') + ['phone' => '01717-754741', 'whatsapp' => '01717-754741']), 'of' => [
                'name' => ['নাম বা বিভাগ', 'pair'], 'phone' => ['ফোন নম্বর', 'phone'], 'whatsapp' => ['WhatsApp নম্বর (থাকলে)', 'whatsapp'], 'hours' => ['কখন ফোন করা যাবে (না দিলেও চলে)', 'pair'],
            ]],
        ],
        // What a notice may be about.
        'kinds' => [
            'notice_kinds' => ['নোটিশের ধরন', 'rows', $list($both('name', 'ভর্তি', 'Admission'), $both('name', 'পরীক্ষা', 'Exam'), $both('name', 'ছুটি', 'Holiday'), $both('name', 'সাধারণ', 'General')), 'of' => [
                'name' => ['নাম', 'pair'],
            ]],
        ],
        // How the slides look and move (Gold design). A choice: its words and, for some, a small drawing.
        'slider' => [
            'slider_design' => ['স্লাইডারের ডিজাইন', 'choice', 'full', 'of' => [
                'full' => ['পুরো ছবি', 'M2 3h56v30H2zM8 13h22M8 19h15M8 26h9'], 'half' => ['অর্ধেক-অর্ধেক', 'M2 3h56v30H2zM34 3l-5 30M7 13h16M7 19h11M7 26h7'],
                'card' => ['লেখার কার্ড', 'M2 3h56v30H2zM7 14h24v15H7zM11 19h15M11 24h9'], 'middle' => ['মাঝখানে লেখা', 'M2 3h56v30H2zM18 13h24M22 19h16M26 26h8'],
                'list' => ['পাশে তালিকা', 'M2 3h56v30H2zM42 3v30M46 9h8M46 15h8M46 21h8M7 14h20M7 20h13'],
            ]],
            'slider_move' => ['বদলানোর এনিমেশন', 'choice', 'fade', 'of' => ['fade' => ['মিলিয়ে যাওয়া'], 'slide' => ['পাশ থেকে আসা'], 'zoom' => ['ধীরে বড় হওয়া'], 'curtain' => ['পর্দার মতো খোলা'], 'off' => ['এনিমেশন বন্ধ']]],
            'slider_auto' => ['নিজে নিজে বদলাবে', 'check', '1'],
            'slider_seconds' => ['কত সেকেন্ড পরপর (৩ থেকে ৩০)', 'seconds', '7'],
            'slider_arrows' => ['আগের ও পরের তীর দেখান', 'check', '1'],
            'slider_dots' => ['নিচে কোন স্লাইড চলছে তার দাগ দেখান', 'check', '1'],
            'slider_height' => ['কম্পিউটারে উচ্চতা', 'choice', 'middle', 'of' => ['low' => ['কম'], 'middle' => ['মাঝারি'], 'high' => ['বেশি'], 'screen' => ['পুরো স্ক্রিন']]],
        ],
        'stats' => [
            'stats_rows' => ['সংখ্যাগুলো', 'rows', $list($both('number', '২০০২', '2002') + $both('text', 'প্রতিষ্ঠার সাল', 'Year founded'), ['from' => 'batch'], ['from' => 'fee'], ['from' => 'rating']), 'of' => [
                'from' => ['কোথা থেকে আসবে', 'choice', 'of' => ['' => 'নিজে লিখব', 'batch' => 'ভর্তির ব্যাচ', 'fee' => 'পুরো কোর্সের ফি', 'rating' => 'রিভিউয়ের গড় রেটিং']],
                'number' => ['সংখ্যা', 'pair'], 'text' => ['নিচের লেখা', 'pair'],
            ]],
            ...$looks('stats', ['row' => ['এক সারি', "$frame M8 14h10M8 21h7M25 14h10M25 21h7M42 14h10M42 21h7"], 'cards' => ['আলাদা কার্ড', 'M2 8h16v20H2zM22 8h16v20H22zM42 8h16v20H42z'], 'middle' => ['মাঝখানে', "$frame M10 14h8M11 21h6M26 14h8M27 21h6M42 14h8M43 21h6"]], head: false),
        ],
        'notices' => [
            'glance_title' => ['পুরো অংশের শিরোনাম (গ ডিজাইনে)', 'text', 'একনজরে কলেজ', 'The college at a glance'],
            'notices_text' => ['শিরোনামের নিচের লেখা (না দিলেও চলে)', 'text', null, null],
            'notices_count' => ['কয়টা নোটিশ দেখাবে', 'count', '4'],
            'notices_button' => ['বোতামের লেখা', 'text', 'সব নোটিশ', 'All notices'],
            'glance_button' => ['ভর্তির কার্ডের বোতামের লেখা (গ ডিজাইনে)', 'text', 'যোগাযোগ করুন', 'Contact us'],
            ...$looks('notices', ['three' => ['ভর্তি, নোটিশ ও প্রশ্ন', 'M2 5h15v26H2zM21 5h18v26H21zM43 5h15v26H43z'], 'two' => ['ভর্তি ও নোটিশ', 'M2 5h20v26H2zM27 5h31v26H27z'], 'list' => ['শুধু নোটিশ', "$frame M9 12h42M9 18h42M9 24h42"]]),
        ],
        'fees' => [
            'fees_text' => ['শিরোনামের নিচের লেখা (না দিলেও চলে)', 'text', null, null],
            'fees_rows' => ['কোন ফি কত (সব মিলিয়ে পুরো কোর্সের ফি)', 'rows', $list($both('text', 'ভর্তি', 'Admission') + ['amount' => '5000'], $both('text', '১ম সেমিস্টার', '1st semester') + ['amount' => '15000'], $both('text', '২য় সেমিস্টার', '2nd semester') + ['amount' => '15000']), 'of' => [
                'text' => ['কিসের ফি', 'pair'], 'amount' => ['টাকা', 'amount'],
            ]],
            'fee_note' => ['ফি-র নিচের লেখা', 'text', 'টিউশন ফি কিস্তিতে দেওয়া যায়', 'Tuition can be paid in instalments'],
            ...$looks('fees', ['bar' => ['বড় মোট, নিচে ভাগ', "$frame M8 10h18M8 16h44M8 23h12v6H8zM24 23h12v6H24zM40 23h12v6H40z"], 'table' => ['তালিকা', "$frame M8 11h26M46 11h6M8 18h26M46 18h6M8 25h26M46 25h6"], 'cards' => ['আলাদা কার্ড', 'M2 8h16v20H2zM22 8h16v20H22zM42 8h16v20H42z']]),
        ],
        'resources' => [
            'resources_text' => ['শিরোনামের নিচের লেখা (না দিলেও চলে)', 'text', null, null],
            'resources_rows' => ['লিংকগুলো', 'rows', $list(
                $both('text', 'আদর্শ পাঠ পরিকল্পনা', 'Model lesson plans') + $both('note', 'বিষয় ধরে সাজানো', 'Arranged by subject') + ['url' => '/lesson-plans', 'icon' => 'page'],
                $both('text', 'শিক্ষা উপকরণ', 'Teaching aids') + $both('note', 'ছবি আর বানানোর নিয়ম', 'Pictures and how to make them') + ['url' => '/teaching-aids', 'icon' => 'stack'],
                $both('text', 'পাঠদানের ভিডিও', 'Practice teaching videos') + $both('note', 'প্রশিক্ষণার্থীদের ডেমো ক্লাস', 'Demo classes by trainees') + ['url' => '/practice-demos', 'icon' => 'film'],
                $both('text', 'প্রশ্ন ব্যাংক', 'Question bank') + $both('note', 'বি.এড-এর আগের বছরের প্রশ্ন', 'B.Ed. questions of past years') + ['url' => '/question-bank', 'icon' => 'open'],
            ), 'of' => [
                'text' => ['লেখা', 'pair'], 'note' => ['নিচের ছোট লেখা (কার্ড সাজে দেখায়)', 'pair'], 'url' => ['কোথায় যাবে (https://… বা এই সাইটের /notices)', 'place'], 'icon' => ['আইকন', 'icon'],
            ]],
            ...$looks('resources', ['list' => ['এক তালিকা', "$frame M8 11h4M17 11h26M8 18h4M17 18h26M8 25h4M17 25h26"], 'cards' => ['কার্ড', 'M2 3h26v13H2zM32 3h26v13H32zM2 20h26v13H2zM32 20h26v13H32z'], 'buttons' => ['বোতামের সারি', 'M2 7h24v9H2zM30 7h17v9H30zM2 21h15v9H2zM21 21h26v9H21z']]),
        ],
        'principal' => [
            'principal_name' => ['নাম', 'text', 'Dr. Tareq M Zayed', null],
            'principal_quote' => ['হোম পেজের উদ্ধৃতি', 'area', 'The role of the ideal teacher in nation-building is undeniable.', null],
            'principal_image' => ['ছবি', 'image', null],
            'principal_button' => ['বোতামের লেখা (গ ডিজাইনে)', 'text', 'পুরো বাণী', 'Read the full message'],
            'about_text' => ['পাশের লেখা: কলেজের পরিচয় (গ ডিজাইনে)', 'area', 'দেশে প্রশিক্ষিত শিক্ষকের ঘাটতি পূরণের লক্ষ্য নিয়ে কলেজের যাত্রা শুরু। পাঠদান অনুশীলনের জন্য আছে নিজস্ব ল্যাবরেটরি স্কুল।', "The college began with the aim of meeting the country's shortage of trained teachers. It has its own laboratory school for practice teaching."],
            'about_button' => ['পাশের লেখার বোতাম (গ ডিজাইনে)', 'text', 'কলেজ সম্পর্কে', 'About the college'],
            ...$looks('principal', ['both' => ['পরিচয়, পাশে বাণী', 'M2 9h17M2 15h17M2 21h12M25 4h33v28H25z'], 'turned' => ['বাণী, পাশে পরিচয়', 'M2 4h33v28H2zM41 9h17M41 15h17M41 21h12'], 'quote' => ['শুধু বাণী', "$frame M12 10h10v16H12zM28 13h22M28 19h22"]]),
        ],
        'gallery' => [
            'gallery_text' => ['শিরোনামের নিচের লেখা (না দিলেও চলে)', 'text', null, null],
            'gallery_count' => ['কয়টা ছবি দেখাবে', 'count', '12'],
            'gallery_pick' => ['কোন অ্যালবামের ছবি', 'pick', null, 'kind' => 'album'],
            'gallery_button' => ['বোতামের লেখা', 'text', 'সব ছবি', 'All photos'],
            ...$looks('gallery', ['rail' => ['পাশে সরানো যায়', 'M2 9h16v18H2zM22 9h16v18H22zM42 9h16v18H42zM54 5l4 0'], 'grid' => ['ছক', 'M2 3h16v13H2zM22 3h16v13H22zM42 3h16v13H42zM2 20h16v13H2zM22 20h16v13H22zM42 20h16v13H42z'], 'big' => ['একটা বড়, বাকি ছোট', 'M2 3h27v30H2zM33 3h11v13H33zM47 3h11v13H47zM33 20h11v13H33zM47 20h11v13H47z']]),
        ],
        'app' => [
            'app_text' => ['লেখা', 'area', 'কিস্তি, রসিদ, আইডি কার্ড আর বকেয়ার হিসাব ফোনেই দেখা যায়।', 'See instalments, receipts, your ID card and dues on your phone.'],
            'app_url' => ['অ্যাপের লিংক (Play Store)', 'url', null],
            'app_button' => ['বোতামের লেখা', 'text', 'অ্যাপ নিন', 'Get the app'],
            ...$looks('app', ['box' => ['গাঢ় কার্ড', "$frame M8 13h22M8 19h15"], 'middle' => ['মাঝখানে', "$frame M18 13h24M23 19h14"], 'line' => ['এক লাইনে', 'M2 11h56v14H2zM8 18h20M42 18h10']]),
        ],
        'reviews' => [
            'reviews_text' => ['শিরোনামের নিচের লেখা (না দিলেও চলে)', 'text', null, null],
            'reviews_count' => ['কয়টা রিভিউ দেখাবে', 'count', '12'],
            'reviews_pick' => ['কোন রিভিউ', 'pick', null, 'kind' => 'review'],
            'reviews_button' => ['বোতামের লেখা', 'text', 'সব রিভিউ', 'All reviews'],
            ...$looks('reviews', ['rail' => ['পাশে সরানো যায়', 'M2 9h16v18H2zM22 9h16v18H22zM42 9h16v18H42z'], 'grid' => ['ছক', 'M2 3h16v13H2zM22 3h16v13H22zM42 3h16v13H42zM2 20h16v13H2zM22 20h16v13H22zM42 20h16v13H42z'], 'one' => ['একবারে একটা, বড়', 'M10 5h40v26H10zM5 14l-3 4 3 4M55 14l3 4-3 4']]),
        ],
        'faq' => [
            'faq_text' => ['শিরোনামের নিচের লেখা (না দিলেও চলে)', 'text', null, null],
            'faq_count' => ['কয়টা প্রশ্ন দেখাবে', 'count', '6'],
            'faq_pick' => ['কোন প্রশ্ন', 'pick', null, 'kind' => 'faq'],
            'ask_title' => ['নিচের কার্ডের শিরোনাম', 'text', 'আরও কিছু জানতে চান?', 'Want to know more?'],
            'ask_text' => ['নিচের কার্ডের লেখা', 'text', 'কলেজের সাথে সরাসরি কথা বলুন', 'Talk to the college directly'],
            'ask_button' => ['কার্ডের WhatsApp বোতামের লেখা', 'text', 'WhatsApp করুন', 'Message on WhatsApp'],
            ...$looks('faq', ['middle' => ['মাঝখানে', 'M20 5h20M10 13h40M10 20h40M10 27h40'], 'side' => ['শিরোনাম পাশে', 'M2 8h16M24 8h34M24 16h34M24 24h34'], 'two' => ['দুই কলাম', 'M20 5h20M2 14h26M2 22h26M33 14h26M33 22h26']]),
        ],
    ],

    // A card in a section of staff's own.
    'cards' => [
        'title' => ['শিরোনাম', 'pair'], 'text' => ['লেখা', 'long'], 'url' => ['কোথায় যাবে (https://… বা এই সাইটের /notices)', 'place'], 'icon' => ['আইকন', 'icon'], 'image' => ['ছবি (দিলে আইকনের বদলে দেখাবে)', 'image'],
    ],
];
