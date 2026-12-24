<?php

namespace Tests\Feature;

use App\Support\Age;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use RuntimeException;
use Tests\TestCase;

class BackUpTest extends TestCase
{
    use RefreshDatabase;

    protected $seed = true;

    // A key made only for this test, both halves of it.
    private const OPEN = 'age1zvkyg2lqzraa2lnjvqej32nkuu0ues2s82hzrye869xeexvn73equnujwj';

    private const SECRET = 'AGE-SECRET-KEY-'.'1GFPYYSJZGFPYYSJZGFPYYSJZGFPYYSJZGFPYYSJZGFPYYSJZGFPQ4EGAEX';

    /** @var array<string, string> what the storage has */
    private array $kept = [];

    private string $storage;

    private string $path;

    protected function setUp(): void
    {
        parent::setUp();
        $this->path = getenv('PATH');
        $this->storage = sys_get_temp_dir().'/backup-test-'.bin2hex(random_bytes(6)).'/storage';
        mkdir("$this->storage/app/private/papers", 0700, true);
        mkdir("$this->storage/framework/views", 0700, true);
        file_put_contents("$this->storage/app/private/papers/খাতা ১.pdf", 'a paper');
        $this->app->useStoragePath($this->storage);
        config(['backup' => ['endpoint' => 'https://store.test', 'bucket' => 'bk', 'key' => 'k', 'secret' => 's', 'public_key' => self::OPEN, 'alert' => 'office@example.com']]);
        Http::preventStrayRequests();
        Http::fake(function ($request) {
            $name = rawurldecode(substr(parse_url($request->url(), PHP_URL_PATH), strlen('/bk/')));
            if ($request->method() === 'PUT') {
                $this->kept[$name] = $request->body();
            } elseif ($request->method() === 'DELETE') {
                unset($this->kept[$name]);
            } else {
                parse_str(parse_url($request->url(), PHP_URL_QUERY), $q);
                $keys = array_filter(array_keys($this->kept), fn ($k) => str_starts_with($k, $q['prefix']));

                return Http::response('<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><IsTruncated>false</IsTruncated>'.implode('', array_map(fn ($k) => "<Contents><Key>$k</Key></Contents>", $keys)).'</ListBucketResult>');
            }

            return Http::response('');
        });
        $this->dump("-- a dump\n-- Dump completed on 2026-12-24\n");
    }

    protected function tearDown(): void
    {
        putenv("PATH=$this->path");
        exec('rm -r '.escapeshellarg(dirname($this->storage)));
        parent::tearDown();
    }

    /** A mysqldump of our own, first on the path. */
    private function dump(string $text): void
    {
        $dir = dirname($this->storage);
        file_put_contents("$dir/said", $text);
        file_put_contents("$dir/mysqldump", "#!/bin/sh\ncat ".escapeshellarg("$dir/said")."\n");
        chmod("$dir/mysqldump", 0700);
        putenv("PATH=$dir:$this->path");
    }

    /** Opened with the real tool where it is installed. */
    private function open(string $closed): string
    {
        exec('command -v age', $out, $none);
        if ($none) {
            $this->markTestSkipped('age is not installed');
        }
        $dir = dirname($this->storage);
        file_put_contents("$dir/key.txt", self::SECRET);
        file_put_contents("$dir/closed", $closed);
        exec("age -d -i $dir/key.txt $dir/closed 2>&1 > $dir/opened", $said, $bad);
        $this->assertSame(0, $bad, implode("\n", $said));

        return file_get_contents("$dir/opened");
    }

    public function test_the_age_tool_opens_what_we_close(): void
    {
        foreach ([0, 1, 65535, 65536, 65537, 131072, 200000] as $size) {
            $text = $size ? random_bytes($size) : '';
            $out = fopen('php://memory', 'w+');
            $age = new Age($out, self::OPEN);
            foreach (str_split($text, 50000) as $piece) {
                $age->write($piece);
            }
            $age->finish();
            rewind($out);
            $this->assertSame(md5($text), md5($this->open(stream_get_contents($out))), (string) $size);
        }
    }

    public function test_a_mistyped_key_is_refused(): void
    {
        foreach ([substr(self::OPEN, 0, -1).'q', self::SECRET, ''] as $key) {
            try {
                Age::recipient($key);
                $this->fail("Taken: $key");
            } catch (RuntimeException $e) {
                $this->assertStringContainsString('BACKUP_PUBLIC_KEY', $e->getMessage());
            }
        }
    }

    public function test_nothing_happens_until_it_is_set_up(): void
    {
        config(['backup' => array_fill_keys(array_keys(config('backup')), null)]);
        $this->artisan('site:backup')->assertExitCode(0);
        Http::assertNothingSent();
    }

    public function test_the_database_and_each_file_once(): void
    {
        $today = now('UTC')->toDateString();
        $this->artisan('site:backup')->assertExitCode(0);
        $files = preg_grep('~^website/files/[0-9a-f]{64}\.age$~', array_keys($this->kept));
        $this->assertCount(1, $files);
        $this->assertSame('a paper', $this->open($this->kept[reset($files)]));
        $this->assertStringContainsString('Dump completed', gzdecode($this->open($this->kept["website/$today/db.sql.gz.age"])));
        $list = json_decode($this->open($this->kept["website/$today/files.jsonl.age"]));
        $this->assertSame('private/papers/খাতা ১.pdf', $list->path);
        $this->assertSame(reset($files), "website/files/$list->id.age");
        $this->assertArrayHasKey("website/$today/env.age", $this->kept);
        $this->assertFileDoesNotExist("$this->storage/app/backup/sending.age");

        $before = $this->kept[reset($files)];
        $this->travel(1)->days();
        $this->artisan('site:backup')->assertExitCode(0);
        $this->assertSame($before, $this->kept[reset($files)]);
    }

    public function test_files_that_take_too_long_go_in_the_next_run(): void
    {
        $this->artisan('site:backup', ['--minutes' => 0])->assertExitCode(2);
        $today = now('UTC')->toDateString();
        $db = $this->kept["website/$today/db.sql.gz.age"];
        $this->artisan('site:backup')->assertExitCode(0);
        $this->assertSame($db, $this->kept["website/$today/db.sql.gz.age"]);
        $this->assertCount(4, $this->kept);
    }

    public function test_old_nights_go_but_never_files_or_the_first_of_a_month(): void
    {
        $this->travelTo('2026-12-24 21:00:00');
        $stay = ['website/2026-12-01/db.sql.gz.age', 'website/2026-11-19/db.sql.gz.age', 'website/2026-03-01/db.sql.gz.age', 'website/files/old.age', 'supabase/2026-12-24/201700-db.dump.age'];
        $go = ['website/2026-11-18/db.sql.gz.age', 'website/2025-11-01/env.age'];
        $this->kept = array_fill_keys([...$stay, ...$go], 'x');
        $this->artisan('site:backup')->assertExitCode(0);
        foreach ($stay as $name) {
            $this->assertArrayHasKey($name, $this->kept);
        }
        foreach ($go as $name) {
            $this->assertArrayNotHasKey($name, $this->kept);
        }
    }

    public function test_a_half_dump_is_not_sent_and_the_office_hears_of_it_once(): void
    {
        config(['mail.default' => 'array']);
        $this->dump('-- half');
        $this->artisan('site:backup')->assertExitCode(1);
        $this->artisan('site:backup')->assertExitCode(1);
        $this->assertSame([], preg_grep('/db/', array_keys($this->kept)));
        $mails = Mail::mailer('array')->getSymfonyTransport()->messages();
        $this->assertCount(1, $mails);
        $this->assertStringContainsString('mysqldump', $mails[0]->getOriginalMessage()->getTextBody());
        $this->assertStringContainsString('❌', file_get_contents(dirname($this->storage).'/backup.txt'));
    }

    public function test_it_says_when_the_panels_backup_stopped(): void
    {
        config(['mail.default' => 'array']);
        $this->travelTo('2026-12-24 21:00:00');
        $this->kept = ['supabase/2026-12-20/201700-db.dump.age' => 'x'];
        $this->artisan('site:backup')->expectsOutputToContain('2026-12-20')->assertExitCode(1);
        $this->assertArrayHasKey('website/2026-12-24/db.sql.gz.age', $this->kept);
    }

    public function test_a_missing_setting_is_named_without_its_value(): void
    {
        config(['backup.secret' => null]);
        $this->artisan('site:backup')->expectsOutputToContain('BACKUP_S3_SECRET')->assertExitCode(1);
        Http::assertNothingSent();
    }
}
