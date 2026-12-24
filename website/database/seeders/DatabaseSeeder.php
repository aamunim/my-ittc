<?php

namespace Database\Seeders;

use App\Models\Page;
use Illuminate\Database\Seeder;

/** The site's own pages, once. After that their text belongs to the staff. */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        if (Page::whereNotIn('slug', ['privacy-policy', 'terms', 'refund-policy'])->exists()) {
            return;
        }
        $soon = '<p>এই পাতার তথ্য শিগগিরই যোগ হবে।</p>';
        $pages = [
            ['history', 'college', 'কলেজের ইতিহাস', <<<'H'
                <p>আইডিয়াল টিচার্স ট্রেনিং কলেজ ২০০২ সালে প্রতিষ্ঠিত। শুরু থেকেই কলেজটি জাতীয় বিশ্ববিদ্যালয়ের অধিভুক্ত।</p>
                <p>দেশে প্রশিক্ষিত শিক্ষকের ঘাটতি পূরণের লক্ষ্য নিয়ে কলেজের যাত্রা শুরু হয়। উত্তরায় কলেজের নিজস্ব ক্যাম্পাস আছে।</p>
                H],
            ['features', 'college', 'কলেজের বৈশিষ্ট্য', <<<'H'
                <h2>ক্যাম্পাস</h2>
                <ul><li>নিজস্ব বড় ক্যাম্পাস</li><li>নিরিবিলি ও মনোরম পরিবেশ</li><li>সহজ যোগাযোগব্যবস্থা</li><li>ধূমপানমুক্ত ক্যাম্পাস</li></ul>
                <h2>পড়াশোনা</h2>
                <ul><li>জাতীয় বিশ্ববিদ্যালয়ের পাঠ্যক্রম</li><li>প্রাণবন্ত শেখা ও শেখানোর চর্চা</li><li>সমৃদ্ধ গ্রন্থাগার ও কম্পিউটার ব্যবহারের সুযোগ</li><li>শিক্ষকের দক্ষতা বাড়াতে বিশেষ ক্লাস</li><li>অভ্যন্তরীণ মূল্যায়ন ও ফিডব্যাক</li><li>পাঠদান অনুশীলনের জন্য নিজস্ব ল্যাবরেটরি স্কুল</li><li>সহশিক্ষা কার্যক্রম</li></ul>
                <h2>প্রশিক্ষণার্থীর সুবিধা</h2>
                <ul><li>মাসিক কিস্তিতে কোর্স ফি দেওয়ার সুযোগ</li><li>বিকেলে ও শুক্রবারে ক্লাস করার সুযোগ</li><li>ওয়েবসাইটে ক্লাসের ভিডিও</li><li>বেসরকারি কলেজ হয়েও সরকারি সনদ</li><li>উচ্চ বিদ্যালয়ে উচ্চতর স্কেল পাওয়ার সুযোগ</li></ul>
                H],
            ['goals', 'college', 'লক্ষ্য ও উদ্দেশ্য', <<<'H'
                <ul><li>প্রশিক্ষিত আদর্শ শিক্ষকের চাহিদা পূরণ করে শিক্ষাব্যবস্থার উন্নতি করা।</li><li>মাধ্যমিক স্তরের শিক্ষকদের পেশাগত জ্ঞান ও দক্ষতা অর্জনে সাহায্য করা।</li><li>দক্ষ শিক্ষক গড়তে শ্রেণিকক্ষে হাতে-কলমে পাঠদানের ওপর জোর দেওয়া।</li><li>গবেষণা ও আধুনিক প্রশিক্ষণের সুযোগ তৈরি করা।</li><li>সমাজ ও সংস্কৃতির সাথে মানানসই শেখার পরিবেশ গড়ে নৈতিক, মানবিক, সামাজিক ও অর্থনৈতিক উন্নয়নে অবদান রাখা।</li><li>শিক্ষার সার্বিক উন্নয়নে নিজেদের গুরুত্বপূর্ণ ভূমিকা সম্পর্কে শিক্ষকদের সচেতন ও উদ্বুদ্ধ করা।</li><li>শিক্ষার মান বাড়াতে নিবেদিত ও অভিজ্ঞ শিক্ষকের চাহিদা পূরণ করা।</li></ul>
                H],
            ['nu-affiliation', 'college', 'জাতীয় বিশ্ববিদ্যালয়ের অধিভুক্তি', <<<'H'
                <p>কলেজটি ২০০২ সাল থেকে জাতীয় বিশ্ববিদ্যালয়ের অধিভুক্ত।</p>
                <ul><li>জাতীয় বিশ্ববিদ্যালয় কোড: ৬৫৩৪</li><li>EIIN: 139150</li></ul>
                <p>কোর্স চলে জাতীয় বিশ্ববিদ্যালয়ের পাঠ্যক্রমে, সনদও দেয় জাতীয় বিশ্ববিদ্যালয়।</p>
                H],
            ['partners', 'college', 'সমঝোতা স্মারক ও পার্টনার', $soon],
            ['principal', 'college', 'অধ্যক্ষের বাণী', <<<'H'
                <p>It gives me great pleasure to welcome you to Ideal Teachers’ Training College. The importance of human life is immense. The structure of the whole nation entity is based on this.</p>
                <p>It is impossible through the education system to fulfil the national aspirations, build character based on national ideals, and build a personality suitable for leadership in all spheres of life &amp; departments. Education is the main instrument of national unity and solidarity. The role of the ideal teacher in nation-building is undeniable.</p>
                <p>An ideal is developed through thematic skills of students, mastery of class organizations, professional skills development, implementation and evaluation of educational activities, connections and modern age education, and development of moral values &amp; essential human qualities in student teachers.</p>
                <p>Appropriate skills of an ideal teacher are acquired through proper training, intensive practice, and supervision. Our country’s number of trained standard teachers is less than required. Ideal Teachers’ Training College was established in 2002 to meet the shortage of qualified teachers. The college has already completed many years.</p>
                <p>On a personal level, I would like to make myself available to assist in any capacity. My goal is to work with all factions of our community and ensure the best possible outcome. I look forward to hearing from you soon.</p>
                <p>Thanking you</p>
                <p><strong>Dr. Tareq M Zayed</strong><br>Principal, ITTC</p>
                H],
            // The fees come from the settings, above this text.
            ['admission', 'admission', 'ভর্তি ও ফি', <<<'H'
                <p>বি.এড কোর্সের মেয়াদ এক বছর, দুই সেমিস্টারে ভাগ করা। প্রয়োজনে টিউশন ফি কিস্তিতে দেওয়া যায়।</p>
                <p>ভর্তির নিয়ম জানতে কলেজের ফোন বা WhatsApp নম্বরে যোগাযোগ করুন।</p>
                H],
            ['e-prospectus', 'admission', 'ই-প্রসপেক্টাস', '<p>কোর্স, নিয়ম আর ফি-র বিস্তারিত প্রসপেক্টাসে আছে।</p>'],
            ['curriculum', 'academic', 'বি.এড কারিকুলাম', <<<'H'
                <p>এক বছরের কোর্স, দুই সেমিস্টার। পড়ানো হয় জাতীয় বিশ্ববিদ্যালয়ের পাঠ্যক্রমে।</p>
                <h2>আবশ্যিক বিষয়</h2>
                <ul><li>মাধ্যমিক শিক্ষা</li><li>শিখন ও শিখন যাচাই</li><li>শিখন-শেখানো দক্ষতা ও কৌশল</li><li>শিক্ষায় তথ্য ও যোগাযোগ প্রযুক্তি</li><li>শিক্ষায় গবেষণা</li><li>একীভূত শিক্ষা</li><li>কম্প্রিহেনসিভ</li></ul>
                <h2>শিক্ষণ বিষয়</h2>
                <ul><li>বিজ্ঞান: গণিত, পদার্থবিজ্ঞান, রসায়ন, জীববিজ্ঞান</li><li>মানবিক: Teaching English, বাংলা, বাংলাদেশ ও বিশ্বপরিচয়</li><li>ব্যবসায়: হিসাববিজ্ঞান, ব্যবসায় উদ্যোগ, ফিন্যান্স ও ব্যাংকিং</li></ul>
                <h2>ঐচ্ছিক বিষয়</h2>
                <ul><li>ইসলাম ও নৈতিক শিক্ষা</li><li>এডভান্স আইসিটি শিক্ষণ</li><li>প্রাথমিক শিক্ষা</li></ul>
                H],
            ['research-centre', 'media', 'গবেষণা কেন্দ্র', $soon],
        ];
        $english = (require database_path('english.php'))['pages'];
        foreach ($pages as $i => [$slug, $menu, $title, $body]) {
            Page::create([
                'slug' => $slug, 'menu' => $menu, 'title' => $title, 'body' => preg_replace('/>\s+</', '><', trim($body)),
                'title_en' => $english[$slug][0], 'body_en' => $english[$slug][1], 'is_system' => true, 'position' => $i,
            ]);
        }
    }
}
