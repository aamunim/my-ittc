<?php

// The English of the texts the site came with. The seeder and the import use it for a new site; the
// migration that added the English columns used it for the one already online.

$soon = '<p>Information for this page will be added soon.</p>';
$tidy = fn (string $html) => preg_replace('/>\s+</', '><', trim($html));

return [
    // slug => [title, text]. No text: the page's own is already in English.
    'pages' => [
        'history' => ['History of the College', $tidy(<<<'H'
            <p>Ideal Teachers' Training College was founded in 2002. It has been affiliated with the National University from the beginning.</p>
            <p>The college began with the aim of meeting the country's shortage of trained teachers. It has its own campus in Uttara.</p>
            H)],
        'features' => ['Features of the College', $tidy(<<<'H'
            <h2>Campus</h2>
            <ul><li>A large campus of its own</li><li>Quiet and pleasant surroundings</li><li>Easy to reach</li><li>Smoke-free campus</li></ul>
            <h2>Studies</h2>
            <ul><li>National University curriculum</li><li>Lively teaching and learning</li><li>A rich library and access to computers</li><li>Special classes to build teaching skills</li><li>Internal assessment and feedback</li><li>Our own laboratory school for practice teaching</li><li>Co-curricular activities</li></ul>
            <h2>For trainees</h2>
            <ul><li>Course fees can be paid in monthly instalments</li><li>Classes available in the afternoon and on Fridays</li><li>Class videos on the website</li><li>A government certificate from a private college</li><li>Eligibility for a higher pay scale at high schools</li></ul>
            H)],
        'goals' => ['Aims and Objectives', $tidy(<<<'H'
            <ul><li>To improve the education system by meeting the need for trained, ideal teachers.</li><li>To help secondary teachers gain professional knowledge and skills.</li><li>To emphasise hands-on classroom practice in forming skilled teachers.</li><li>To create opportunities for research and modern training.</li><li>To contribute to moral, humane, social and economic development through a learning environment in keeping with society and culture.</li><li>To make teachers aware of, and inspired by, their important role in the overall development of education.</li><li>To meet the need for dedicated and experienced teachers to raise the quality of education.</li></ul>
            H)],
        'nu-affiliation' => ['National University Affiliation', $tidy(<<<'H'
            <p>The college has been affiliated with the National University since 2002.</p>
            <ul><li>National University code: 6534</li><li>EIIN: 139150</li></ul>
            <p>The course follows the National University curriculum, and the National University awards the certificate.</p>
            H)],
        'partners' => ['MOU and Partners', $soon],
        'principal' => ["Principal's Message", null],
        'admission' => ['Admission and Fees', $tidy(<<<'H'
            <p>The B.Ed. course takes one year, divided into two semesters. Tuition can be paid in instalments if needed.</p>
            <p>To learn how to apply, contact the college by phone or WhatsApp.</p>
            H)],
        'e-prospectus' => ['E-Prospectus', '<p>The prospectus has the details of the course, rules and fees.</p>'],
        'curriculum' => ['B.Ed. Curriculum', $tidy(<<<'H'
            <p>A one-year course in two semesters, taught to the National University curriculum.</p>
            <h2>Compulsory subjects</h2>
            <ul><li>Secondary Education</li><li>Learning and Assessment</li><li>Teaching-Learning Skills and Strategies</li><li>ICT in Education</li><li>Research in Education</li><li>Inclusive Education</li><li>Comprehensive</li></ul>
            <h2>Teaching subjects</h2>
            <ul><li>Science: Mathematics, Physics, Chemistry, Biology</li><li>Humanities: Teaching English, Bangla, Bangladesh and Global Studies</li><li>Business: Accounting, Business Entrepreneurship, Finance and Banking</li></ul>
            <h2>Optional subjects</h2>
            <ul><li>Islam and Moral Education</li><li>Teaching Advanced ICT</li><li>Primary Education</li></ul>
            H)],
        'research-centre' => ['Research Centre', $soon],
    ],

    // What the import from the old website names in Bangla.
    'titles' => [
        'ই-প্রসপেক্টাস হালনাগাদ' => 'E-prospectus updated',
        'পুরোনো ওয়েবসাইটের ছবি' => 'Photos from the old website',
        'এক নজরে আইডিয়াল টিচার্স ট্রেনিং কলেজ' => "Ideal Teachers' Training College at a glance",
        'গণিত শিক্ষণ' => 'Teaching Mathematics',
        'পদার্থবিজ্ঞান শিক্ষণ' => 'Teaching Physics',
        'রসায়ন শিক্ষণ' => 'Teaching Chemistry',
        'জীববিজ্ঞান শিক্ষণ' => 'Teaching Biology',
        'বাংলা শিক্ষণ' => 'Teaching Bangla',
        'বাংলাদেশ ও বিশ্বপরিচয় শিক্ষণ' => 'Teaching Bangladesh and Global Studies',
        'ফিন্যান্স ও ব্যাংকিং শিক্ষণ' => 'Teaching Finance and Banking',
        'ব্যবসায় উদ্যোগ শিক্ষণ' => 'Teaching Business Entrepreneurship',
        'হিসাববিজ্ঞান শিক্ষণ' => 'Teaching Accounting',
        'একীভূত শিক্ষা' => 'Inclusive Education',
        'কম্প্রিহেনসিভ' => 'Comprehensive',
        'মাধ্যমিক শিক্ষা' => 'Secondary Education',
        'শিক্ষায় গবেষণা' => 'Research in Education',
        'শিক্ষায় তথ্য ও যোগাযোগ প্রযুক্তি' => 'ICT in Education',
        'শিখন ও শিখন যাচাই' => 'Learning and Assessment',
        'শিখন-শেখানো দক্ষতা ও কৌশল' => 'Teaching-Learning Skills and Strategies',
        'ইসলাম ও নৈতিক শিক্ষা' => 'Islam and Moral Education',
        'এডভান্স আইসিটি শিক্ষণ' => 'Teaching Advanced ICT',
        'প্রাথমিক শিক্ষা' => 'Primary Education',
    ],
    'categories' => ['বিজ্ঞান' => 'Science', 'মানবিক' => 'Humanities', 'ব্যবসায়' => 'Business', 'আবশ্যিক' => 'Compulsory', 'ঐচ্ছিক' => 'Optional'],
];
