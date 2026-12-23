<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** The site at the domain's root: its folder of before, and the old website's addresses, still lead somewhere. */
class OldAddressTest extends TestCase
{
    use RefreshDatabase;

    protected $seed = true;

    private function atRoot(): void
    {
        config(['app.url' => 'https://ittc.edu.bd', 'site.indexable' => true]);
        url()->forceRootUrl('https://ittc.edu.bd');
    }

    /** As the server hands a page over: index.php is in the folder either way. */
    private function ask(string $path, array $server = [], string $method = 'GET')
    {
        return $this->call($method, "https://ittc.edu.bd$path", server: ['SCRIPT_NAME' => '/ittc-web/index.php', 'SCRIPT_FILENAME' => 'index.php', ...$server]);
    }

    public function test_the_root_shows_the_site_with_links_to_the_root(): void
    {
        $this->atRoot();
        $page = $this->ask('/')->assertOk()->assertHeaderMissing('X-Robots-Tag');
        $this->assertStringContainsString('href="https://ittc.edu.bd/about"', $page->getContent());
        $this->assertStringNotContainsString('ittc-web', $page->getContent());
        $this->ask('/bn/about')->assertOk();
        $this->ask('/robots.txt')->assertSee('Sitemap: https://ittc.edu.bd/sitemap.xml');
        $this->ask('/staff/login')->assertOk()->assertHeader('X-Robots-Tag', 'noindex, nofollow');
    }

    public function test_the_folder_leads_to_the_root(): void
    {
        $this->atRoot();
        foreach (['/about', '/bn/about', '/question-bank?category=a%20b&page=2', '//evil.example'] as $path) {
            $this->ask("/ittc-web$path")->assertStatus(301)->assertHeader('Location', "https://ittc.edu.bd$path");
        }
    }

    public function test_the_installed_app_stays_in_the_folder(): void
    {
        $this->atRoot();
        $this->ask('/ittc-web/learn/app', ['HTTP_ACCEPT' => 'application/json'])->assertOk()->assertJsonStructure(['open']);
        $page = $this->ask('/ittc-web/learn/login', ['HTTP_USER_AGENT' => 'Mozilla/5.0 (Linux; Android 14) MyIttcApp/1.4'])->assertOk();
        $this->assertStringContainsString('https://ittc.edu.bd/ittc-web/', $page->getContent());
        $this->assertSame('/ittc-web', $page->headers->getCookies()[0]->getPath());
    }

    public function test_a_form_opened_before_the_move_is_still_taken(): void
    {
        $this->atRoot();
        $this->assertNotSame(301, $this->ask('/ittc-web/contact', method: 'POST')->getStatusCode());
    }

    public static function olds(): array
    {
        return [
            ['about-us-2', 'about'], ['admissionandfees', 'admission'], ['b-ed-question-bank', 'question-bank'],
            ['b-ed-curriculum-2024-new-curriculum', 'curriculum'], ['b-ed-course-curriculum', 'curriculum'],
            ['category/ideal-lesson-plan', 'lesson-plans'], ['ideal-lesson-plan-by-someone/11/08', 'lesson-plans'],
            ['%e0%a6%aa%e0%a6%be%e0%a6%a0/11/09', 'lesson-plans'], ['ideal-teaching-aid-someone/11/09', 'teaching-aids'],
            ['gallery/ittc-photo-gallery', 'gallery'], ['someone-trainee-teachers-profile', 'trainees'],
            ['brief-history', 'history'], ['goals-and-objectives', 'goals'], ['our-features', 'features'],
            ['nu-afiiliation', 'nu-affiliation'], ['mou-partners', 'partners'], ['principals-message', 'principal'],
            ['ittc-reasearch-centre', 'research-centre'], ['ittc-research-publications', 'publications'],
            ['notice-board-2', 'notices'], ['blog-articles', 'blog'], ['ideal-teaching-practice-demo', 'practice-demos'], ['faqs', 'faq'], ['home', ''],
        ];
    }

    #[DataProvider('olds')]
    public function test_an_old_page_leads_to_the_new_one(string $old, string $new): void
    {
        $this->ask("/$old")->assertNotFound();
        $this->atRoot();
        $this->ask("/$old")->assertStatus(301)->assertHeader('Location', "https://ittc.edu.bd/$new");
        $this->ask("/$new")->assertOk();
    }

    public function test_what_never_was_is_not_found(): void
    {
        $this->atRoot();
        foreach (['wp-login.php', 'checkout', 'nothing-here'] as $path) {
            $this->ask("/$path")->assertNotFound();
        }
        $this->ask('/brief-history', method: 'POST')->assertStatus(405);
    }
}
