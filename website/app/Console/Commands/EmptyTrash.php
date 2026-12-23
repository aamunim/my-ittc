<?php

namespace App\Console\Commands;

use App\Support\Bin;
use App\Support\Trash;
use App\Support\Usage;
use App\Support\Visits;
use Illuminate\Console\Command;

/** Once a day, from deploy/update.sh. */
class EmptyTrash extends Command
{
    protected $signature = 'site:empty-trash';

    protected $description = 'Delete for good what staff deleted more than thirty days ago, and old counts of visits';

    public function handle(): int
    {
        Visits::forget();
        Usage::forget();
        $this->info('Deleted for good: '.(Trash::wipeOld() + Bin::wipeOld()));

        return self::SUCCESS;
    }
}
