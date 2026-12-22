<?php

namespace App\Console\Commands;

use App\Models\Album;
use App\Models\Item;
use App\Models\Page;
use App\Models\Person;
use App\Support\Media;
use App\Support\Site;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Brings the old website's pictures, question papers, prospectus, videos and reviews here. Runs at
 * every deploy, but each thing comes only once: what staff change or delete afterwards stays so.
 */
class ImportOldSite extends Command
{
    protected $signature = 'site:import-old {--from=https://ittc.edu.bd}';

    protected $description = "Copy the old website's files and reviews, each once";

    private const QUESTIONS = [
        'বিজ্ঞান' => ['গণিত শিক্ষণ' => 'গণিত-শিক্ষণ', 'পদার্থবিজ্ঞান শিক্ষণ' => 'পদার্থবিজ্ঞান', 'রসায়ন শিক্ষণ' => 'রসায়ন-শিক্ষণ', 'জীববিজ্ঞান শিক্ষণ' => 'জীব-বিজ্ঞান-শিক্ষণ'],
        'মানবিক' => ['Teaching English' => 'teaching-English', 'বাংলা শিক্ষণ' => 'বাংলা-শিক্ষণ', 'বাংলাদেশ ও বিশ্বপরিচয় শিক্ষণ' => 'বাংলাদেশ-ও-বিশ্বপরিচয়-শিক্ষণ'],
        'ব্যবসায়' => ['ফিন্যান্স ও ব্যাংকিং শিক্ষণ' => 'ফিন্যান্স_ও_ব্যাংকিং_শিক্ষণ', 'ব্যবসায় উদ্যোগ শিক্ষণ' => 'ব্যবসায়_উদ্যোগ_শিক্ষণ', 'হিসাববিজ্ঞান শিক্ষণ' => 'হিসাব-বিজ্ঞান-শিক্ষণ'],
        'আবশ্যিক' => ['একীভূত শিক্ষা' => 'একীভূত-শিক্ষা', 'কম্প্রিহেনসিভ' => 'কম্প্রিহেনসিভ', 'মাধ্যমিক শিক্ষা' => 'মাধ্যমিক-শিক্ষা', 'শিক্ষায় গবেষণা' => 'শিক্ষায়-গবেষণা', 'শিক্ষায় তথ্য ও যোগাযোগ প্রযুক্তি' => 'শিক্ষায়-তথ্য-ও-যোগাযোগ-প্রযুক্তি', 'শিখন ও শিখন যাচাই' => 'শিখন-ও-শিখন-যাচাই', 'শিখন-শেখানো দক্ষতা ও কৌশল' => 'শিখন-শেখানো-দক্ষতা-ও-কৌশল'],
        'ঐচ্ছিক' => ['ইসলাম ও নৈতিক শিক্ষা' => 'ইসলাম-ও-নৈতিক-শিক্ষা', 'এডভান্স আইসিটি শিক্ষণ' => 'এডভান্স-আইসিটি-শিক্ষণ', 'প্রাথমিক শিক্ষা' => 'প্রাথমিক-শিক্ষা'],
    ];

    private array $done = [];

    public function handle(Site $site): int
    {
        $this->done = json_decode($site->raw('imported') ?? '[]', true) ?: [];
        ['titles' => $titles, 'categories' => $categories, 'pages' => $pages] = require database_path('english.php');
        $keep = fn () => $site->save('imported', json_encode($this->done));

        $this->once('hero', fn () => $site->get('hero_image') ?? $site->save('hero_image', $this->image('2024/10/Screenshot_2.webp')));
        $this->once('principal', fn () => $site->get('principal_image') ?? $site->save('principal_image', $this->image('2026/02/e93239dd-c200-4e0a-86b2-e8e501ed11a8.jpg')));
        foreach (['2024/10/3.jpg', '2023/05/IMG_20230513_173239.jpg', '2023/05/IMG_20220311_181010-1-1-rotated.jpg', '2024/10/1685188910683.webp', '2024/10/1685188910683-1.webp'] as $photo) {
            $this->once("photo $photo", function () use ($photo, $titles) {
                $path = $this->image($photo);
                Album::firstOrCreate(['title' => $old = 'পুরোনো ওয়েবসাইটের ছবি'], ['title_en' => $titles[$old]])->photos()->create(['path' => $path]);
            });
        }
        $this->once('prospectus', function () use ($titles, $pages) {
            $file = $this->pdf('2026/11/ITTC_Prospectus_BEd_2027_V1.pdf');
            Item::create(['type' => 'notice', 'title' => $title = 'ই-প্রসপেক্টাস হালনাগাদ', 'title_en' => $titles[$title], 'file' => $file, 'published_on' => '2026-11-22', 'is_urgent' => true, 'is_pinned' => true]);
            // Only the text it came with, not one staff have written since.
            Page::where('slug', 'e-prospectus')->whereColumn('updated_at', 'created_at')->first()?->update([
                'body' => '<p>কোর্স, নিয়ম আর ফি-র বিস্তারিত প্রসপেক্টাসে আছে।</p><p><a href="site:/storage/'.$file.'">২০২৭ সালের প্রসপেক্টাস (PDF)</a></p>',
                'body_en' => $pages['e-prospectus'][1].'<p><a href="site:/storage/'.$file.'">Prospectus 2027 (PDF)</a></p>',
            ]);
        });
        foreach (self::QUESTIONS as $category => $papers) {
            foreach ($papers as $title => $name) {
                $this->once("question $name", fn () => Item::create([
                    'type' => 'question', 'title' => $title, 'title_en' => $titles[$title] ?? null,
                    'category' => $category, 'category_en' => $categories[$category],
                    'file' => $this->pdf('2023/06/'.rawurlencode($name).'.pdf'), 'published_on' => '2023-06-01',
                ]));
            }
        }
        $keep();
        $this->videos($titles);
        $keep();
        $this->info('Imported: '.count($this->done));

        return self::SUCCESS;
    }

    /** The videos on the old home page: trainees' reviews, and the college's own. */
    private function videos(array $titles): void
    {
        try {
            $html = Http::timeout(30)->get($this->option('from'))->throw()->body();
        } catch (Throwable) {
            $this->warn('Not reached: home page');

            return;
        }
        preg_match_all('/<button[^>]*\bdata-ittc-vid="([\w-]{11})"[^>]*>/', $html, $found, PREG_SET_ORDER);
        foreach ($found as [$tag, $video]) {
            $of = fn (string $name) => preg_match("/\\b$name=\"([^\"]*)\"/", $tag, $m) ? trim(html_entity_decode($m[1], ENT_QUOTES | ENT_HTML5)) : '';
            $label = $of('aria-label');
            $link = "https://www.youtube.com/watch?v=$video";
            if (str_starts_with($label, 'Play video review by ')) {
                $this->once("video $video", fn () => Person::create([
                    'kind' => 'review', 'name' => mb_substr($label, 21), 'rating' => ((int) $of('data-ittc-rating')) ?: 5, 'link' => $link,
                ]));
            } elseif (str_starts_with($label, 'Play video: ')) {
                $this->once("video $video", fn () => Item::create([
                    'type' => 'video', 'title' => $title = mb_substr($label, 12), 'title_en' => $titles[$title] ?? null, 'link' => $link, 'published_on' => '2026-11-22',
                ]));
            }
        }
    }

    private function once(string $key, callable $import): void
    {
        if (in_array($key, $this->done, true)) {
            return;
        }
        try {
            $import();
            $this->done[] = $key;
        } catch (Throwable) {
            // Tried again at the next deploy.
            $this->warn("Not imported: $key");
        }
    }

    private function image(string $path): string
    {
        return $this->download($path, fn ($file) => Media::image($file));
    }

    private function pdf(string $path): string
    {
        return $this->download($path, fn ($file) => Media::pdf($file));
    }

    private function download(string $path, callable $save): string
    {
        $file = tempnam(sys_get_temp_dir(), 'old');
        try {
            Http::timeout(60)->sink($file)->get($this->option('from').'/storage/'.$path)->throw();

            return $save($file);
        } finally {
            @unlink($file);
        }
    }
}
