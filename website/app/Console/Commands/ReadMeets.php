<?php

namespace App\Console\Commands;

use App\Support\MeetFilm;
use App\Support\MeetRoll;
use Illuminate\Console\Command;

/** Every five minutes, from deploy/update.sh. */
class ReadMeets extends Command
{
    protected $signature = 'learn:read-meets';

    protected $description = 'Fill in the attendance of the classes on Google Meet that are over, and bring their recordings';

    public function handle(): int
    {
        $n = MeetRoll::due();
        $n && $this->info("Attendance from Google Meet: $n");

        $films = MeetFilm::due();
        $films && $this->info("Recordings from Google Meet: $films");

        return self::SUCCESS;
    }
}
