<?php

namespace App\Console\Commands;

use App\Support\Site;
use Illuminate\Console\Command;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;

/** Opens the pages visitors see first, without a web server: the deploy runs it before the switch. */
class CheckSite extends Command
{
    protected $signature = 'site:check';

    protected $description = 'See that the home page, in both languages, and the login page open';

    public function handle(Kernel $kernel): int
    {
        foreach (['/', '/bn', '/staff/login'] as $path) {
            app()->forgetInstance(Site::class);
            $status = $kernel->handle(Request::create(rtrim(config('app.url'), '/').$path, server: ['SCRIPT_NAME' => parse_url(config('app.url'), PHP_URL_PATH).'/index.php', 'SCRIPT_FILENAME' => 'index.php']))->getStatusCode();
            $this->line("$path: $status");
            if ($status !== 200) {
                return self::FAILURE;
            }
        }

        return self::SUCCESS;
    }
}
