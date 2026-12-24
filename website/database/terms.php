<?php

// The terms as they are first put on the site, switched off, for the owner to read.
$english = <<<'H'
<p>These terms are for everyone who uses the website of Ideal Teachers' Training College (ITTC), its LMS (ITTC Learn) and the MY ITTC app, and for those who pay a fee online.</p>
<h2>The website</h2>
<p>We try to keep what is written here correct and up to date. Dates, fees and rules of the National University can change; the notice of the college or the university is what counts.</p>
<h2>Your account</h2>
<ul><li>Accounts are for trainees, teachers and staff of the college. The account is yours alone: do not give your password or code to anyone.</li>
<li>Tell the office soon if your phone is lost or someone else has used your account.</li>
<li>The college may close an account that is misused, or whose owner has left the college.</li></ul>
<h2>Lessons and files</h2>
<p>Lessons, slides, recordings and other files are for the studies of our own trainees. Please do not sell them or put them elsewhere without the college's leave.</p>
<h2>Fees and online payment</h2>
<ul><li>All fees are in Bangladeshi Taka (BDT). What you owe is shown before you pay.</li>
<li>Online payment goes through a payment gateway. Its own terms also apply, and a charge it adds is shown before you pay.</li>
<li>A payment counts once the gateway has confirmed it; then a receipt is made. If money was taken but there is no receipt, tell the office with the transaction number.</li>
<li>For money paid back, see the Refund Policy.</li></ul>
<h2>What is not allowed</h2>
<p>Trying to enter another person's account, disturbing the site, copying others' papers, or writing what insults or harms someone.</p>
<h2>Law</h2>
<p>These terms follow the laws of Bangladesh. When they change, the new ones are put on this page.</p>
<h2>Questions</h2>
<p>Write or call us through the contact page.</p>
H;
$bangla = <<<'H'
<p>আইডিয়াল টিচার্স ট্রেনিং কলেজের (ITTC) ওয়েবসাইট, LMS (ITTC Learn) ও MY ITTC অ্যাপ যাঁরা ব্যবহার করেন, আর যাঁরা অনলাইনে ফি দেন, এই শর্তাবলি তাঁদের জন্য।</p>
<h2>ওয়েবসাইট</h2>
<p>এখানকার তথ্য ঠিক ও হালনাগাদ রাখার চেষ্টা করা হয়। তারিখ, ফি ও জাতীয় বিশ্ববিদ্যালয়ের নিয়ম বদলাতে পারে; কলেজ বা বিশ্ববিদ্যালয়ের নোটিশই চূড়ান্ত।</p>
<h2>আপনার অ্যাকাউন্ট</h2>
<ul><li>অ্যাকাউন্ট কলেজের প্রশিক্ষণার্থী, শিক্ষক ও স্টাফদের জন্য। এটি শুধু আপনার: পাসওয়ার্ড বা কোড কাউকে দেবেন না।</li>
<li>ফোন হারালে বা অন্য কেউ আপনার অ্যাকাউন্ট ব্যবহার করলে দ্রুত অফিসে জানান।</li>
<li>অপব্যবহার হলে, বা কেউ কলেজ ছেড়ে গেলে, কলেজ অ্যাকাউন্ট বন্ধ করতে পারে।</li></ul>
<h2>পাঠ ও ফাইল</h2>
<p>পাঠ, স্লাইড, রেকর্ডিং ও অন্য ফাইল আমাদের প্রশিক্ষণার্থীদের পড়াশোনার জন্য। কলেজের অনুমতি ছাড়া এগুলো বিক্রি করবেন না বা অন্য কোথাও দেবেন না।</p>
<h2>ফি ও অনলাইন পেমেন্ট</h2>
<ul><li>সব ফি বাংলাদেশি টাকায় (BDT)। কত দিতে হবে, তা পেমেন্টের আগে দেখানো হয়।</li>
<li>অনলাইন পেমেন্ট একটি পেমেন্ট গেটওয়ের মাধ্যমে হয়। তাদের নিজস্ব শর্তও প্রযোজ্য, আর তারা বাড়তি চার্জ নিলে তা পেমেন্টের আগে দেখানো হয়।</li>
<li>গেটওয়ে নিশ্চিত করলে পেমেন্ট গণ্য হয়, তখন রসিদ তৈরি হয়। টাকা কেটেছে কিন্তু রসিদ আসেনি, এমন হলে লেনদেনের নম্বরসহ অফিসে জানান।</li>
<li>টাকা ফেরতের নিয়ম "টাকা ফেরতের নীতি" পাতায়।</li></ul>
<h2>যা করা যাবে না</h2>
<p>অন্যের অ্যাকাউন্টে ঢোকার চেষ্টা, সাইটের কাজে বাধা দেওয়া, অন্যের খাতা নকল করা, বা কাউকে অপমান বা ক্ষতি করে এমন কিছু লেখা।</p>
<h2>আইন</h2>
<p>এই শর্তাবলি বাংলাদেশের আইন অনুযায়ী চলে। বদলালে নতুনটি এই পাতায় দেওয়া হবে।</p>
<h2>প্রশ্ন থাকলে</h2>
<p>যোগাযোগ পাতা থেকে লিখুন বা ফোন করুন।</p>
H;

return ['body' => preg_replace('/>\s+</', '><', $bangla), 'body_en' => preg_replace('/>\s+</', '><', $english)];
