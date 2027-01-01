<?php

namespace App\Support;

use App\Models\Learn\ClassTime;
use App\Models\Learn\Meet;
use App\Models\Learn\Notice;
use App\Models\Learn\Recording;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/** The recordings Google Meet made of classes: found in the teacher's Google Drive and given to the trainees. */
class MeetFilm
{
    private const DAYS = 3; // for so long a recording is looked for

    private const WAIT = 6; // hours for a part that Google is still making

    /** The classes of the last days that are over and whose recording is not here yet. With MeetRoll::due(). */
    public static function due(): int
    {
        if (! Google::ready()) {
            return 0;
        }
        $n = 0;
        foreach (ClassTime::days(ClassTime::query(), today()->subDays(self::DAYS - 1), self::DAYS) as $date => $classes) {
            $rooms = Meet::among($classes);
            foreach ($classes as $class) {
                $meet = $rooms[$class->link] ?? null;
                $end = CarbonImmutable::parse("$date $class->ends_at");
                // Google takes from minutes to hours to make it.
                if (! $meet?->is_recorded || $class->off || $end->isFuture() || Recording::for($class, CarbonImmutable::parse($date))->exists
                    || ! Cache::add("learn-film-$class->id-$date", 1, $end->lt(now()->subHours(3)) ? 3500 : 590)) {
                    continue;
                }
                $n += rescue(fn () => self::find($class, $meet, $date) ? 1 : 0, 0, fn ($e) => ! $e instanceof GoogleEnded);
            }
        }

        return $n;
    }

    /** Whether the recording of the class of this day is there and was given. */
    private static function find(ClassTime $class, Meet $meet, string $date): bool
    {
        $day = CarbonImmutable::parse($date)->startOfDay();
        [$start, $end] = [CarbonImmutable::parse("$date $class->starts_at"), CarbonImmutable::parse("$date $class->ends_at")];
        $films = collect(Google::films($meet->account() ?? throw new GoogleEnded, $meet->space, $day, $day->addDay()));
        $long = fn ($f, $from, $till) => max(0, min($f['till'], $till) - max($f['from'], $from));
        // What was held in the class's hour; at another hour only in the room made for this class.
        $of = $films->filter(fn ($f) => $long($f, $start->getTimestamp(), $end->getTimestamp()) > 0);
        if ($of->isEmpty() && $meet->class_id === $class->id) {
            $of = $films;
        }
        // Of a class in parts the longest is given, so all of them are waited for.
        if ($of->contains('file', null) && $end->gt(now()->subHours(self::WAIT))) {
            return false;
        }
        $film = $of->whereNotNull('file')->sortByDesc(fn ($f) => $f['till'] - $f['from'])->first();
        if (! $film) {
            return false;
        }
        $link = "https://drive.google.com/file/d/$film[file]/view";
        if (! self::isOpen($link)) {
            Notice::nudge('teacher', [$meet->teacher_id], 'shut', ['name' => $class->subject->names(), 'day' => $date, 'go' => ['online']], "shut-$class->id-$date");

            return false;
        }
        $one = Recording::for($class, $day);
        if ($one->exists) {
            return false;
        }
        $one->fill(['link' => $link, 'who' => MeetRoll::WHO])->save();
        $one->tell();

        return true;
    }

    /** Anyone with the link may see it: to others Google answers with its sign-in. */
    private static function isOpen(string $link): bool
    {
        return Http::withoutRedirecting()->timeout(20)->connectTimeout(8)->get($link)->status() === 200;
    }
}
