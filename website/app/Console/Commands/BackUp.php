<?php

namespace App\Console\Commands;

use App\Support\Age;
use App\Support\Bucket;
use App\Support\Site;
use Closure;
use Illuminate\Console\Command;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Process;
use RuntimeException;
use Symfony\Component\Finder\Finder;
use Symfony\Component\Process\ExecutableFinder;
use Throwable;

/**
 * Once a day, from deploy/update.sh: the database, .env and every uploaded file, encrypted, to the
 * office's own storage (docs/backup.md). An uploaded file never changes, so each goes only once; the
 * night's list says which path each of them had.
 *
 * Ends with 0 when all of it is there, 2 when files are left for the next run, 1 when it failed.
 */
class BackUp extends Command
{
    protected $signature = 'site:backup {--minutes=10 : How long files may take in one run}';

    protected $description = 'Send an encrypted copy of the database and the uploads to the backup storage';

    private const LEFT = 2;

    /** Where one encrypted file waits to be sent; the next takes its place. */
    private string $temp;

    private Bucket $bucket;

    public function handle(Site $site): int
    {
        $c = config('backup');
        $need = ['BACKUP_S3_ENDPOINT' => $c['endpoint'], 'BACKUP_S3_BUCKET' => $c['bucket'], 'BACKUP_S3_KEY' => $c['key'], 'BACKUP_S3_SECRET' => $c['secret'], 'BACKUP_PUBLIC_KEY' => $c['public_key']];
        if (! array_filter($need)) {
            $this->info('Backup is not set up.');

            return self::SUCCESS;
        }
        $dir = storage_path('app/backup');
        @mkdir($dir, 0700, true);
        $this->temp = "$dir/sending.age";
        try {
            if ($gone = array_keys($need, null) ?: array_keys($need, '')) {
                throw new RuntimeException('.env-এ নেই: '.implode(', ', $gone));
            }
            $this->bucket = new Bucket($c['endpoint'], $c['bucket'], $c['key'], $c['secret']);
            $left = $this->all();
            $this->look();
        } catch (Throwable $e) {
            // Ours are written in Bangla for the owner; another's message may hold a value.
            $why = match (true) {
                (bool) preg_match('/[^\x00-\x7F]/', $e->getMessage()) => $e->getMessage(),
                $e instanceof ConnectionException => 'backup-এর storage-এ সংযোগ হয়নি: BACKUP_S3_ENDPOINT দেখুন',
                default => class_basename($e),
            };
            $this->error($why);
            $this->note("❌ $why");
            $this->tell($site, $why);

            return self::FAILURE;
        } finally {
            is_file($this->temp) && unlink($this->temp);
        }
        $this->note($left ? "⏳ ডাটাবেস গেছে। আরও {$left}টি ফাইল বাকি, ৫ মিনিট পরে আবার যাবে।" : '✅ ডাটাবেস ও সব ফাইলের backup হয়েছে');
        $this->info($left ? "Files left: $left" : 'Done.');

        return $left ? self::LEFT : self::SUCCESS;
    }

    /** How many files are left for the next run. */
    private function all(): int
    {
        $until = now()->addMinutes((int) $this->option('minutes'));
        $night = 'website/'.now('UTC')->toDateString();
        $names = $this->bucket->names('website/');
        $there = array_flip($names);

        // Nothing is written twice: the bucket may be locked against that. The list goes last, so with it the night is complete.
        if (isset($there["$night/files.jsonl.age"])) {
            return 0;
        }
        if (! isset($there["$night/db.sql.gz.age"])) {
            $this->send("$night/db.sql.gz.age", $this->database(...));
        }
        if (! isset($there["$night/env.age"])) {
            // APP_KEY is in it: without that, what the database keeps encrypted cannot be read.
            $env = @file_get_contents(base_path('.env')) ?: throw new RuntimeException('.env পড়া যায়নি');
            $this->send("$night/env.age", fn (Closure $out) => $out($env));
        }

        $list = '';
        $left = 0;
        foreach (Finder::create()->files()->in(array_filter([storage_path('app/private'), storage_path('app/public')], is_dir(...))) as $file) {
            // Staff may have deleted it since the list was made.
            if (! is_file($file->getPathname())) {
                continue;
            }
            $path = substr($file->getPathname(), strlen(storage_path('app/')));
            // Its name in the storage says nothing about it.
            $id = hash('sha256', "$path|{$file->getSize()}|{$file->getMTime()}");
            $list .= json_encode(['id' => $id, 'path' => $path, 'time' => $file->getMTime()], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)."\n";
            if (isset($there["website/files/$id.age"])) {
                continue;
            }
            if (now()->greaterThanOrEqualTo($until)) {
                $left++;

                continue;
            }
            $this->send("website/files/$id.age", function (Closure $out) use ($file) {
                $in = @fopen($file->getPathname(), 'r') ?: throw new RuntimeException('একটা ফাইল পড়া যায়নি');
                while (! feof($in)) {
                    $out((string) fread($in, 1 << 20));
                }
                fclose($in);
            });
        }
        if ($left) {
            return $left;
        }
        $this->send("$night/files.jsonl.age", fn (Closure $out) => $out($list));

        // Every night of the last 35 days stays, and the first of each month for 13 months.
        $day = now('UTC')->subDays(35)->toDateString();
        $month = now('UTC')->subDays(400)->toDateString();
        foreach ($names as $name) {
            if (preg_match('~^website/(\d{4}-\d\d-(\d\d))/~', $name, $m) && ($m[1] < $month || ($m[1] < $day && $m[2] !== '01'))) {
                $this->bucket->delete($name);
            }
        }

        return 0;
    }

    /** @param Closure(Closure(string): void): void $fill */
    private function send(string $name, Closure $fill): void
    {
        $out = @fopen($this->temp, 'w') ?: throw new RuntimeException('সার্ভারে জায়গা শেষ, ফাইল লেখা যায়নি');
        try {
            $age = new Age($out, config('backup.public_key'));
            $fill($age->write(...));
            $age->finish();
        } finally {
            fclose($out);
        }
        $this->bucket->put($name, $this->temp);
    }

    /** It is never on the disk unencrypted. */
    private function database(Closure $out): void
    {
        $db = config('database.connections.'.config('database.default'));
        $find = new ExecutableFinder;
        $tool = $find->find('mysqldump') ?? $find->find('mariadb-dump') ?? 'mysqldump';
        $gz = deflate_init(ZLIB_ENCODING_GZIP);
        $end = '';
        $run = Process::quietly()->timeout(1200)->env(['MYSQL_PWD' => (string) ($db['password'] ?? '')])->run([
            $tool, '--single-transaction', '--quick', '--skip-lock-tables', '--no-tablespaces', '--hex-blob', '--default-character-set=utf8mb4',
            '--host='.($db['host'] ?? ''), '--port='.($db['port'] ?? ''), '--user='.($db['username'] ?? ''), (string) $db['database'],
        ], function (string $type, string $data) use ($out, $gz, &$end) {
            if ($type === 'out') {
                $end = substr($end.$data, -200);
                $out(deflate_add($gz, $data, ZLIB_NO_FLUSH));
            }
        });
        // A dump that stopped half way ends without this line.
        if (! $run->successful() || ! str_contains($end, '-- Dump completed')) {
            throw new RuntimeException('ডাটাবেসের কপি নেওয়া যায়নি (mysqldump '.$run->exitCode().')');
        }
        $out(deflate_add($gz, '', ZLIB_FINISH));
    }

    /** GitHub makes the panel's backup. If that stops, this is who notices. */
    private function look(): void
    {
        preg_match_all('~^supabase/(\d{4}-\d\d-\d\d)/\d+-db~m', implode("\n", $this->bucket->names('supabase/')), $m);
        $last = $m[1] ? max($m[1]) : null;
        if ($last && $last < now('UTC')->subDays(2)->toDateString()) {
            throw new RuntimeException("ওয়েবসাইটের backup হয়েছে, কিন্তু প্যানেলের ডাটাবেসের শেষ backup $last তারিখের: GitHub → Actions → Backup দেখুন");
        }
    }

    /** Beside update.sh's status.txt. */
    private function note(string $text): void
    {
        @file_put_contents(dirname((string) realpath(storage_path())).'/backup.txt', now('Asia/Dhaka')->format('Y-m-d H:i')." $text\n");
    }

    /** By email, once a day at most. */
    private function tell(Site $site, string $why): void
    {
        $mark = storage_path('app/backup/told');
        $to = config('backup.alert') ?: $site->get('email');
        if (! $to || (is_file($mark) && Carbon::createFromTimestamp(filemtime($mark))->greaterThan(now()->subHours(20)))) {
            return;
        }
        rescue(function () use ($to, $why, $mark) {
            Mail::raw("রাতের backup-এ সমস্যা হয়েছে:\n\n$why\n\nআগের backup-গুলো আছে। ঠিক করার পর এটা নিজে থেকেই আবার চলবে।", fn ($mail) => $mail->to($to)->subject('ITTC backup: সমস্যা'));
            touch($mark);
        });
    }
}
