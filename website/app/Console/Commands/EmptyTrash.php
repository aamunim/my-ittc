<?php

namespace App\Console\Commands;

use App\Support\Trash;
use Illuminate\Console\Command;

/** Once a day, from deploy/update.sh. */
class EmptyTrash extends Command
{
    protected $signature = 'site:empty-trash';

    protected $description = 'Delete for good what staff deleted more than thirty days ago';

    public function handle(): int
    {
        $this->info('Deleted for good: '.Trash::wipeOld());

        return self::SUCCESS;
    }
}
