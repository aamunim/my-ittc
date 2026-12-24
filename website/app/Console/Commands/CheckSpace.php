<?php

namespace App\Console\Commands;

use App\Support\Alert;
use App\Support\Hosting;
use Illuminate\Console\Command;

/** Once a day, from deploy/update.sh, which has just asked cPanel. */
class CheckSpace extends Command
{
    protected $signature = 'site:check-space';

    protected $description = 'Tell the office by email when the hosting is nearly full';

    public function handle(): int
    {
        if (! $room = Hosting::room()) {
            $this->info('cPanel did not say.');

            return self::SUCCESS;
        }
        $this->info("$room->percent%");
        if ($room->percent >= Hosting::FULL) {
            app()->setLocale('bn');
            Alert::send('space', 24 * 7, 'ওয়েবসাইট: হোস্টিংয়ের জায়গা প্রায় শেষ', 'হোস্টিংয়ের '.Hosting::words($room).' ব্যবহার হয়ে গেছে। পুরো ভরে গেলে ওয়েবসাইট ও LMS-এ কিছু সেভ হবে না।'
                ."\n\nStaff only → Files আর LMS → Space-এ অব্যবহৃত ও বড় ফাইল দেখুন, বা হোস্টিংয়ের জায়গা বাড়ান।");
        }

        return self::SUCCESS;
    }
}
