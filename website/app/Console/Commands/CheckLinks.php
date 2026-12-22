<?php

namespace App\Console\Commands;

use App\Support\LinkCheck;
use Illuminate\Console\Command;

/** Once a day, from deploy/update.sh. */
class CheckLinks extends Command
{
    protected $signature = 'site:check-links';

    protected $description = 'See which links and files on the site no longer open';

    public function handle(LinkCheck $check): int
    {
        app()->setLocale('bn');
        $result = $check->run(90);
        $this->info("Links: {$result['count']}, broken: ".count($result['broken']));

        return self::SUCCESS;
    }
}
