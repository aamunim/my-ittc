<?php

// The old website's addresses, by the page that has the same here ("" is the home page). Looked up only
// when nothing here has the address. "*" is any text.
return [
    '' => ['home', 'index.php'],
    'about' => ['about-us*', 'instructor', 'instructors', 'guest-professors-*'],
    'admission' => ['admissionandfees', 'fees', 'session'],
    'curriculum' => ['b-ed-training', 'b-ed-c*curriculum*', 'training-program', 'courses'],
    'question-bank' => ['b-ed-question-bank'],
    'teaching-aids' => ['ideal-teaching-aid*', 'category/ideal-teaching-aids'],
    'practice-demos' => ['ideal-teaching-practice-demo*', 'category/ideal-teaching-practice-demo'],
    'lesson-plans' => ['ideal-lesson*', 'category/ideal-lesson-plan', '*/[0-9][0-9]/[0-9][0-9]'],
    'publications' => ['ittc-research-publications'],
    'research-centre' => ['ittc-reasearch-centre'],
    'history' => ['brief-history'],
    'goals' => ['goals-and-objectives'],
    'features' => ['our-features', 'specialized-library'],
    'nu-affiliation' => ['nu-afiiliation'],
    'partners' => ['mou-partners'],
    'principal' => ['principals-message'],
    'notices' => ['notice-board*', 'category/notice*', 'category/internal-notice'],
    'trainees' => ['trainees-profile*', '*-trainee-teachers-profile', '2021-trainees-and-trainers', 'category/trainees-profile'],
    'gallery' => ['gallary', 'newgallery', 'gallery/*', 'portfolio-masonry*', 'event-1', '*workshop*', 'celebration-of-*'],
    'blog' => ['blog-articles', 'feed', 'category/uncategorized'],
    'faq' => ['faqs'],
];
