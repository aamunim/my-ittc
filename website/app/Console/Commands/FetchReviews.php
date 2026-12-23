<?php

namespace App\Console\Commands;

use App\Models\Activity;
use App\Support\ReviewPlaylist;
use Illuminate\Console\Command;
use Illuminate\Support\Str;
use RuntimeException;

/** Once a day, from deploy/update.sh. */
class FetchReviews extends Command
{
    protected $signature = 'site:fetch-reviews';

    protected $description = "Add the new videos of the reviews' YouTube playlist, hidden until staff turn them on";

    public function handle(ReviewPlaylist $playlist): int
    {
        try {
            $new = $playlist->fetch();
        } catch (RuntimeException $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }
        if ($new) {
            Activity::create(['staff_id' => '', 'staff_name' => 'YouTube', 'action' => 'added', 'subject' => $new.' new '.Str::plural('review', $new).', waiting to be switched on']);
        }
        $this->info("New reviews: $new");

        return self::SUCCESS;
    }
}
